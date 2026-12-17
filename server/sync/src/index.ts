/**
 * Sync server for the Botany app: keeps one user's study progress in step
 * across their phones. Runs on Cloudflare Workers with a D1 database.
 *
 *   POST /v1/account        make a new sync code                  → { code }
 *   GET  /v1/account        check a sync code                     → { ok }
 *   POST /v1/push           send local changes                    → server state of what was sent
 *   GET  /v1/pull?after=N   changes since cursor N (paged)        → { cards, logs, chapters, cursor, more }
 *
 * The sync code is the only credential. It is sent as `Authorization: Bearer <code>`
 * and stored only as its SHA-256. See migrations/0001_init.sql for the merge rules.
 */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: no I, L, O, U
const CODE_LENGTH = 24; // 120 random bits
const MAX_ROWS_PER_PUSH = 500;
const MAX_BODY_BYTES = 2_000_000;
/** Push groups returned per pull page: at most 3 × 500 rows. */
const PULL_GROUPS = 3;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};

interface CardRow {
  card_id: string;
  due: number;
  scheduler: string;
  data: string;
  reps: number;
  lapses: number;
  last_review: number;
}

interface LogRow {
  uid: string;
  card_id: string;
  rating: number;
  was_new: number;
  reviewed_at: number;
  duration_ms: number | null;
}

interface ChapterRow {
  chapter_id: string;
  opened_at: number | null;
  completed_at: number | null;
  completed_updated_at: number | null;
}

interface Changes {
  cards: CardRow[];
  logs: LogRow[];
  chapters: ChapterRow[];
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    try {
      const url = new URL(request.url);
      switch (`${request.method} ${url.pathname}`) {
        case 'POST /v1/account':
          return json(await createAccount(env.DB), 201);
        case 'GET /v1/account':
          await authenticate(request, env.DB);
          return json({ ok: true });
        case 'POST /v1/push': {
          const account = await authenticate(request, env.DB);
          return json(await push(env.DB, account, await readChanges(request)));
        }
        case 'GET /v1/pull': {
          const account = await authenticate(request, env.DB);
          return json(await pull(env.DB, account, readCursor(url)));
        }
        default:
          return json({ error: 'not_found' }, 404);
      }
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code }, e.status);
      console.error('sync request failed', e instanceof Error ? e.message : e);
      return json({ error: 'server_error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

// ── Accounts ────────────────────────────────────────────────────────────────

async function createAccount(db: D1Database): Promise<{ code: string }> {
  const code = randomCode();
  await db
    .prepare('INSERT INTO account (id, seq, created_at) VALUES (?1, 0, ?2)')
    .bind(await hashCode(code), Date.now())
    .run();
  return { code };
}

/** Resolves the request's sync code to its account id, or throws 401. */
async function authenticate(request: Request, db: D1Database): Promise<string> {
  const header = request.headers.get('Authorization') ?? '';
  const code = normalizeCode(header.replace(/^Bearer\s+/i, ''));
  if (!code) throw new HttpError(401, 'invalid_code');
  const id = await hashCode(code);
  const row = await db.prepare('SELECT 1 AS found FROM account WHERE id = ?1').bind(id).first();
  if (!row) throw new HttpError(401, 'invalid_code');
  return id;
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  // 256 is a multiple of 32, so masking keeps every character equally likely.
  return Array.from(bytes, (b) => ALPHABET[b & 31]).join('');
}

/** Same rules as the app: case and dashes ignored, O→0 and I/L→1 forgiven. */
function normalizeCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{24}$/.test(code) ? code : null;
}

async function hashCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ── Push ────────────────────────────────────────────────────────────────────

const CURRENT_SEQ = '(SELECT seq FROM account WHERE id = ?1)';
const later = (a: string, b: string) => `COALESCE(${a}, -1) > COALESCE(${b}, -1)`;

const UPSERT_CARDS = `
  INSERT INTO card_state (account_id, card_id, due, scheduler, data, reps, lapses, last_review, seq)
  SELECT ?1, json_extract(j.value, '$.card_id'), json_extract(j.value, '$.due'), json_extract(j.value, '$.scheduler'),
         json_extract(j.value, '$.data'), json_extract(j.value, '$.reps'), json_extract(j.value, '$.lapses'),
         json_extract(j.value, '$.last_review'), ${CURRENT_SEQ}
  FROM json_each(?2) AS j WHERE true
  ON CONFLICT (account_id, card_id) DO UPDATE SET
    due = excluded.due, scheduler = excluded.scheduler, data = excluded.data, reps = excluded.reps,
    lapses = excluded.lapses, last_review = excluded.last_review, seq = excluded.seq
  WHERE excluded.last_review > card_state.last_review`;

const INSERT_LOGS = `
  INSERT INTO review_log (account_id, uid, card_id, rating, was_new, reviewed_at, duration_ms, seq)
  SELECT ?1, json_extract(j.value, '$.uid'), json_extract(j.value, '$.card_id'), json_extract(j.value, '$.rating'),
         json_extract(j.value, '$.was_new'), json_extract(j.value, '$.reviewed_at'),
         json_extract(j.value, '$.duration_ms'), ${CURRENT_SEQ}
  FROM json_each(?2) AS j WHERE true
  ON CONFLICT (account_id, uid) DO NOTHING`;

const UPSERT_CHAPTERS = `
  INSERT INTO chapter_progress (account_id, chapter_id, opened_at, completed_at, completed_updated_at, seq)
  SELECT ?1, json_extract(j.value, '$.chapter_id'), json_extract(j.value, '$.opened_at'),
         json_extract(j.value, '$.completed_at'), json_extract(j.value, '$.completed_updated_at'), ${CURRENT_SEQ}
  FROM json_each(?2) AS j WHERE true
  ON CONFLICT (account_id, chapter_id) DO UPDATE SET
    opened_at = CASE WHEN ${later('excluded.opened_at', 'chapter_progress.opened_at')}
                THEN excluded.opened_at ELSE chapter_progress.opened_at END,
    completed_at = CASE WHEN ${later('excluded.completed_updated_at', 'chapter_progress.completed_updated_at')}
                   THEN excluded.completed_at ELSE chapter_progress.completed_at END,
    completed_updated_at = CASE WHEN ${later('excluded.completed_updated_at', 'chapter_progress.completed_updated_at')}
                           THEN excluded.completed_updated_at ELSE chapter_progress.completed_updated_at END,
    seq = excluded.seq
  WHERE ${later('excluded.opened_at', 'chapter_progress.opened_at')}
     OR ${later('excluded.completed_updated_at', 'chapter_progress.completed_updated_at')}`;

const CARD_COLUMNS = 'card_id, due, scheduler, data, reps, lapses, last_review';
const LOG_COLUMNS = 'uid, card_id, rating, was_new, reviewed_at, duration_ms';
const CHAPTER_COLUMNS = 'chapter_id, opened_at, completed_at, completed_updated_at';

/**
 * Merges the phone's changes and returns the server's resulting state of every card and
 * chapter it sent, so the phone also learns when the server already had something newer.
 */
async function push(db: D1Database, account: string, changes: Changes): Promise<Omit<Changes, 'logs'>> {
  const { cards, logs, chapters } = changes;
  if (cards.length + logs.length + chapters.length === 0) return { cards: [], chapters: [] };

  const statements = [db.prepare('UPDATE account SET seq = seq + 1 WHERE id = ?1').bind(account)];
  const cardsJson = JSON.stringify(cards);
  const chaptersJson = JSON.stringify(chapters);
  if (cards.length) statements.push(db.prepare(UPSERT_CARDS).bind(account, cardsJson));
  if (logs.length) statements.push(db.prepare(INSERT_LOGS).bind(account, JSON.stringify(logs)));
  if (chapters.length) statements.push(db.prepare(UPSERT_CHAPTERS).bind(account, chaptersJson));
  const cardsAt = statements.length;
  statements.push(
    db
      .prepare(
        `SELECT ${CARD_COLUMNS} FROM card_state WHERE account_id = ?1
         AND card_id IN (SELECT json_extract(value, '$.card_id') FROM json_each(?2))`,
      )
      .bind(account, cardsJson),
    db
      .prepare(
        `SELECT ${CHAPTER_COLUMNS} FROM chapter_progress WHERE account_id = ?1
         AND chapter_id IN (SELECT json_extract(value, '$.chapter_id') FROM json_each(?2))`,
      )
      .bind(account, chaptersJson),
  );

  // A batch runs as one transaction.
  const results = await db.batch(statements);
  return {
    cards: results[cardsAt].results as unknown as CardRow[],
    chapters: results[cardsAt + 1].results as unknown as ChapterRow[],
  };
}

// ── Pull ────────────────────────────────────────────────────────────────────

async function pull(db: D1Database, account: string, after: number): Promise<Changes & { cursor: number; more: boolean }> {
  const { results: groups } = await db
    .prepare(
      `SELECT seq FROM card_state WHERE account_id = ?1 AND seq > ?2
       UNION SELECT seq FROM review_log WHERE account_id = ?1 AND seq > ?2
       UNION SELECT seq FROM chapter_progress WHERE account_id = ?1 AND seq > ?2
       ORDER BY seq LIMIT ?3`,
    )
    .bind(account, after, PULL_GROUPS + 1)
    .all<{ seq: number }>();
  if (groups.length === 0) return { cards: [], logs: [], chapters: [], cursor: after, more: false };

  const upTo = groups[Math.min(PULL_GROUPS, groups.length) - 1].seq;
  const range = 'account_id = ?1 AND seq > ?2 AND seq <= ?3';
  const [cards, logs, chapters] = await db.batch([
    db.prepare(`SELECT ${CARD_COLUMNS} FROM card_state WHERE ${range}`).bind(account, after, upTo),
    db.prepare(`SELECT ${LOG_COLUMNS} FROM review_log WHERE ${range}`).bind(account, after, upTo),
    db.prepare(`SELECT ${CHAPTER_COLUMNS} FROM chapter_progress WHERE ${range}`).bind(account, after, upTo),
  ]);
  return {
    cards: cards.results as unknown as CardRow[],
    logs: logs.results as unknown as LogRow[],
    chapters: chapters.results as unknown as ChapterRow[],
    cursor: upTo,
    more: groups.length > PULL_GROUPS,
  };
}

function readCursor(url: URL): number {
  const after = Number(url.searchParams.get('after') ?? '0');
  if (!Number.isSafeInteger(after) || after < 0) throw new HttpError(400, 'bad_cursor');
  return after;
}

// ── Input validation ────────────────────────────────────────────────────────

async function readChanges(request: Request): Promise<Changes> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, 'too_large');
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'bad_json');
  }
  if (!isObject(body)) throw new HttpError(400, 'bad_body');
  const cards = list(body.cards).map(readCard);
  const logs = list(body.logs).map(readLog);
  const chapters = list(body.chapters).map(readChapter);
  if (cards.length + logs.length + chapters.length > MAX_ROWS_PER_PUSH) throw new HttpError(413, 'too_many_rows');
  return { cards, logs, chapters };
}

function readCard(v: unknown): CardRow {
  if (!isObject(v)) throw bad();
  return {
    card_id: str(v.card_id, 200),
    due: int(v.due),
    scheduler: str(v.scheduler, 40),
    data: str(v.data, 20_000, 0),
    reps: int(v.reps),
    lapses: int(v.lapses),
    last_review: int(v.last_review),
  };
}

function readLog(v: unknown): LogRow {
  if (!isObject(v)) throw bad();
  const rating = int(v.rating);
  const wasNew = int(v.was_new);
  if (rating < 1 || rating > 4 || (wasNew !== 0 && wasNew !== 1)) throw bad();
  return {
    uid: str(v.uid, 64),
    card_id: str(v.card_id, 200),
    rating,
    was_new: wasNew,
    reviewed_at: int(v.reviewed_at),
    duration_ms: optInt(v.duration_ms),
  };
}

function readChapter(v: unknown): ChapterRow {
  if (!isObject(v)) throw bad();
  return {
    chapter_id: str(v.chapter_id, 200),
    opened_at: optInt(v.opened_at),
    completed_at: optInt(v.completed_at),
    completed_updated_at: optInt(v.completed_updated_at),
  };
}

const bad = () => new HttpError(400, 'bad_row');
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function list(v: unknown): unknown[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw bad();
  return v;
}

function str(v: unknown, max: number, min = 1): string {
  if (typeof v !== 'string' || v.length < min || v.length > max) throw bad();
  return v;
}

function int(v: unknown): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) throw bad();
  return v;
}

function optInt(v: unknown): number | null {
  return v === null || v === undefined ? null : int(v);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}
