/**
 * Study progress kept in step between one account's phones: card states, every review,
 * chapter reading and finished exams. Merge rules: migrations/0001_init.sql and 0003_exams.sql.
 *
 * `seq` orders changes for pulling: every push bumps the account's counter once and stamps
 * every row it changes with the new value.
 */
import type { Ctx } from './auth';
import { bad, HttpError, int, isObject, json, list, oneOf, optInt, optNum, readJson, str } from './http';

const MAX_ROWS_PER_PUSH = 500;
const MAX_EXAMS_PER_PUSH = 100;
const MAX_BODY_BYTES = 2_000_000;
/** Push groups returned per pull page: at most 3 pushes' worth of rows… */
const PULL_GROUPS = 3;
/** …and, when exams are in it, about this much exam data (a page always holds at least one push). */
const PULL_EXAM_BYTES = 1_500_000;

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

/** A finished exam, whole. config, items and answers are JSON text, stored and returned as is. */
interface ExamRow {
  id: string;
  title: string;
  config: string;
  items: string;
  /** JSON [{ position, source_id, response, outcome, answered_at }]; response is the stored JSON text or null. */
  answers: string;
  started_at: number;
  finished_at: number;
  score: number | null;
  correct_count: number | null;
  total: number;
}

/** An exam as pulled: whole with deleted 0, or only its id (every other field null) with deleted 1. */
type PulledExam = ExamRow & { deleted: 0 | 1 };

interface Changes {
  cards: CardRow[];
  logs: LogRow[];
  chapters: ChapterRow[];
  exams: ExamRow[];
  /** Ids of exams deleted on the phone. */
  exam_deletes: string[];
}

export async function pushRoute(ctx: Ctx, account: string): Promise<Response> {
  return json(await push(ctx.env.DB, account, readChanges(await readJson(ctx.request, MAX_BODY_BYTES))));
}

export async function pullRoute(ctx: Ctx, account: string): Promise<Response> {
  const after = Number(ctx.url.searchParams.get('after') ?? '0');
  if (!Number.isSafeInteger(after) || after < 0) throw new HttpError(400, 'bad_cursor');
  return json(await pull(ctx.env.DB, account, after));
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

/** A finished exam never changes, and a deleted one stays deleted: an id already stored is left alone. */
const INSERT_EXAMS = `
  INSERT INTO exam_attempt (account_id, id, title, config, items, answers, started_at, finished_at, score,
                            correct_count, total, deleted, seq)
  SELECT ?1, json_extract(j.value, '$.id'), json_extract(j.value, '$.title'), json_extract(j.value, '$.config'),
         json_extract(j.value, '$.items'), json_extract(j.value, '$.answers'), json_extract(j.value, '$.started_at'),
         json_extract(j.value, '$.finished_at'), json_extract(j.value, '$.score'),
         json_extract(j.value, '$.correct_count'), json_extract(j.value, '$.total'), 0, ${CURRENT_SEQ}
  FROM json_each(?2) AS j WHERE true
  ON CONFLICT (account_id, id) DO NOTHING`;

/** Deleting keeps the id (so other phones learn of it) and clears everything else. */
const DELETE_EXAMS = `
  INSERT INTO exam_attempt (account_id, id, deleted, seq)
  SELECT ?1, j.value, 1, ${CURRENT_SEQ} FROM json_each(?2) AS j WHERE true
  ON CONFLICT (account_id, id) DO UPDATE SET
    title = NULL, config = NULL, items = NULL, answers = NULL, started_at = NULL, finished_at = NULL,
    score = NULL, correct_count = NULL, total = NULL, deleted = 1, seq = excluded.seq
  WHERE exam_attempt.deleted = 0`;

const CARD_COLUMNS = 'card_id, due, scheduler, data, reps, lapses, last_review';
const LOG_COLUMNS = 'uid, card_id, rating, was_new, reviewed_at, duration_ms';
const CHAPTER_COLUMNS = 'chapter_id, opened_at, completed_at, completed_updated_at';
const EXAM_COLUMNS = 'id, title, config, items, answers, started_at, finished_at, score, correct_count, total, deleted';

/**
 * Merges the phone's changes and returns the server's resulting state of every card and
 * chapter it sent, so the phone also learns when the server already had something newer.
 */
async function push(db: D1Database, account: string, changes: Changes): Promise<Pick<Changes, 'cards' | 'chapters'>> {
  const { cards, logs, chapters, exams, exam_deletes } = changes;
  if (cards.length + logs.length + chapters.length + exams.length + exam_deletes.length === 0) {
    return { cards: [], chapters: [] };
  }

  const statements = [db.prepare('UPDATE account SET seq = seq + 1 WHERE id = ?1').bind(account)];
  const cardsJson = JSON.stringify(cards);
  const chaptersJson = JSON.stringify(chapters);
  if (cards.length) statements.push(db.prepare(UPSERT_CARDS).bind(account, cardsJson));
  if (logs.length) statements.push(db.prepare(INSERT_LOGS).bind(account, JSON.stringify(logs)));
  if (chapters.length) statements.push(db.prepare(UPSERT_CHAPTERS).bind(account, chaptersJson));
  if (exams.length) statements.push(db.prepare(INSERT_EXAMS).bind(account, JSON.stringify(exams)));
  if (exam_deletes.length) statements.push(db.prepare(DELETE_EXAMS).bind(account, JSON.stringify(exam_deletes)));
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

interface PullPage {
  cards: CardRow[];
  logs: LogRow[];
  chapters: ChapterRow[];
  exams: PulledExam[];
  cursor: number;
  more: boolean;
}

async function pull(db: D1Database, account: string, after: number): Promise<PullPage> {
  const { results: groups } = await db
    .prepare(
      `SELECT seq FROM card_state WHERE account_id = ?1 AND seq > ?2
       UNION SELECT seq FROM review_log WHERE account_id = ?1 AND seq > ?2
       UNION SELECT seq FROM chapter_progress WHERE account_id = ?1 AND seq > ?2
       UNION SELECT seq FROM exam_attempt WHERE account_id = ?1 AND seq > ?2
       ORDER BY seq LIMIT ?3`,
    )
    .bind(account, after, PULL_GROUPS + 1)
    .all<{ seq: number }>();
  if (groups.length === 0) return { cards: [], logs: [], chapters: [], exams: [], cursor: after, more: false };

  let take = Math.min(PULL_GROUPS, groups.length);
  // Exams can be large: stop early if the page would carry too much of them.
  const { results: examSizes } = await db
    .prepare(
      `SELECT seq, SUM(COALESCE(length(config), 0) + COALESCE(length(items), 0) + COALESCE(length(answers), 0)) AS bytes
       FROM exam_attempt WHERE account_id = ?1 AND seq > ?2 AND seq <= ?3 GROUP BY seq`,
    )
    .bind(account, after, groups[take - 1].seq)
    .all<{ seq: number; bytes: number }>();
  if (examSizes.length) {
    const bytesAt = new Map(examSizes.map((r) => [r.seq, r.bytes]));
    let total = 0;
    for (let i = 0; i < take; i++) {
      total += bytesAt.get(groups[i].seq) ?? 0;
      if (total > PULL_EXAM_BYTES && i > 0) {
        take = i;
        break;
      }
    }
  }

  const upTo = groups[take - 1].seq;
  const range = 'account_id = ?1 AND seq > ?2 AND seq <= ?3';
  const [cards, logs, chapters, exams] = await db.batch([
    db.prepare(`SELECT ${CARD_COLUMNS} FROM card_state WHERE ${range}`).bind(account, after, upTo),
    db.prepare(`SELECT ${LOG_COLUMNS} FROM review_log WHERE ${range}`).bind(account, after, upTo),
    db.prepare(`SELECT ${CHAPTER_COLUMNS} FROM chapter_progress WHERE ${range}`).bind(account, after, upTo),
    db.prepare(`SELECT ${EXAM_COLUMNS} FROM exam_attempt WHERE ${range}`).bind(account, after, upTo),
  ]);
  return {
    cards: cards.results as unknown as CardRow[],
    logs: logs.results as unknown as LogRow[],
    chapters: chapters.results as unknown as ChapterRow[],
    exams: exams.results as unknown as PulledExam[],
    cursor: upTo,
    more: groups.length > take,
  };
}

// ── Input ───────────────────────────────────────────────────────────────────

function readChanges(body: Record<string, unknown>): Changes {
  const cards = list(body.cards, 'cards').map(readCard);
  const logs = list(body.logs, 'logs').map(readLog);
  const chapters = list(body.chapters, 'chapters').map(readChapter);
  const exams = list(body.exams, 'exams', MAX_EXAMS_PER_PUSH).map(readExam);
  const exam_deletes = list(body.exam_deletes, 'exam_deletes').map((id) => str(id, 'exam_deletes', 64));
  if (cards.length + logs.length + chapters.length + exams.length + exam_deletes.length > MAX_ROWS_PER_PUSH) {
    throw new HttpError(413, 'too_many_rows');
  }
  return { cards, logs, chapters, exams, exam_deletes };
}

function readCard(v: unknown): CardRow {
  if (!isObject(v)) throw bad('cards');
  return {
    card_id: str(v.card_id, 'card_id', 200),
    due: int(v.due, 'due'),
    scheduler: str(v.scheduler, 'scheduler', 40),
    data: str(v.data, 'data', 20_000, 0),
    reps: int(v.reps, 'reps'),
    lapses: int(v.lapses, 'lapses'),
    last_review: int(v.last_review, 'last_review'),
  };
}

function readLog(v: unknown): LogRow {
  if (!isObject(v)) throw bad('logs');
  const rating = int(v.rating, 'rating');
  const wasNew = int(v.was_new, 'was_new');
  if (rating < 1 || rating > 4) throw bad('rating');
  if (wasNew !== 0 && wasNew !== 1) throw bad('was_new');
  return {
    uid: str(v.uid, 'uid', 64),
    card_id: str(v.card_id, 'card_id', 200),
    rating,
    was_new: wasNew,
    reviewed_at: int(v.reviewed_at, 'reviewed_at'),
    duration_ms: optInt(v.duration_ms, 'duration_ms'),
  };
}

function readChapter(v: unknown): ChapterRow {
  if (!isObject(v)) throw bad('chapters');
  return {
    chapter_id: str(v.chapter_id, 'chapter_id', 200),
    opened_at: optInt(v.opened_at, 'opened_at'),
    completed_at: optInt(v.completed_at, 'completed_at'),
    completed_updated_at: optInt(v.completed_updated_at, 'completed_updated_at'),
  };
}

const OUTCOMES = ['correct', 'partial', 'wrong', 'skipped'] as const;

function readExam(v: unknown): ExamRow {
  if (!isObject(v)) throw bad('exams');
  const exam: ExamRow = {
    id: str(v.id, 'exam.id', 64),
    title: str(v.title, 'exam.title', 500, 0),
    config: jsonText(v.config, 'exam.config', 20_000, false),
    items: jsonText(v.items, 'exam.items', 1_000_000, true),
    answers: jsonText(v.answers, 'exam.answers', 1_000_000, true),
    started_at: int(v.started_at, 'exam.started_at'),
    finished_at: int(v.finished_at, 'exam.finished_at'),
    score: optNum(v.score, 'exam.score'),
    correct_count: optInt(v.correct_count, 'exam.correct_count'),
    total: int(v.total, 'exam.total'),
  };
  if (exam.score !== null && exam.score > 1) throw bad('exam.score');
  for (const a of JSON.parse(exam.answers) as unknown[]) {
    if (!isObject(a)) throw bad('exam.answers');
    int(a.position, 'answer.position');
    str(a.source_id, 'answer.source_id', 200);
    oneOf(a.outcome, 'answer.outcome', OUTCOMES);
    int(a.answered_at, 'answer.answered_at');
    if (a.response !== null && typeof a.response !== 'string') throw bad('answer.response');
  }
  return exam;
}

/** JSON text the server stores without reading further: it must parse, as an array or an object. */
function jsonText(v: unknown, field: string, max: number, array: boolean): string {
  const text = str(v, field, max);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw bad(field);
  }
  if (array ? !Array.isArray(parsed) : !isObject(parsed)) throw bad(field);
  return text;
}
