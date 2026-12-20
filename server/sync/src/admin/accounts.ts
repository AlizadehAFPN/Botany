/**
 * People: making sync codes (the only way to get one), naming and turning them off,
 * choosing their courses, and seeing what each one studies.
 */
import { hashCode, randomCode, type Ctx } from '../auth';
import { bad, bool, HttpError, int, json, optStr, readJson, slug, str } from '../http';

const DAY_MS = 86_400_000;

const accountId = (v: unknown) => {
  if (typeof v !== 'string' || !/^[0-9a-f]{64}$/.test(v)) throw new HttpError(404, 'account_not_found');
  return v;
};

interface AccountDb {
  id: string;
  label: string | null;
  disabled: number;
  editor: number;
  created_at: number;
  last_seen_at: number | null;
}

const toAccount = (r: AccountDb) => ({
  id: r.id,
  label: r.label,
  disabled: !!r.disabled,
  editor: !!r.editor,
  createdAt: r.created_at,
  lastSeenAt: r.last_seen_at,
});

/** GET /admin/v1/accounts → every account with a short summary of its study. */
export async function listAccountsRoute(ctx: Ctx): Promise<Response> {
  const weekAgo = Date.now() - 7 * DAY_MS;
  const { results } = await ctx.env.DB.prepare(
    `SELECT a.id, a.label, a.disabled, a.editor, a.created_at, a.last_seen_at,
       (SELECT COUNT(*) FROM card_state WHERE account_id = a.id) AS cards,
       (SELECT COUNT(*) FROM review_log WHERE account_id = a.id) AS reviews,
       (SELECT COUNT(*) FROM review_log WHERE account_id = a.id AND reviewed_at >= ?1) AS reviews_week,
       (SELECT MAX(reviewed_at) FROM review_log WHERE account_id = a.id) AS last_review,
       (SELECT COUNT(*) FROM exam_attempt WHERE account_id = a.id AND deleted = 0) AS exams,
       (SELECT json_group_array(course_id) FROM enrollment WHERE account_id = a.id) AS courses
     FROM account a ORDER BY a.created_at`,
  )
    .bind(weekAgo)
    .all<AccountDb & { cards: number; reviews: number; reviews_week: number; last_review: number | null; exams: number; courses: string }>();
  return json({
    accounts: results.map((r) => ({
      ...toAccount(r),
      courses: JSON.parse(r.courses) as string[],
      stats: { cards: r.cards, reviews: r.reviews, reviewsThisWeek: r.reviews_week, lastReviewAt: r.last_review, exams: r.exams },
    })),
  });
}

/** POST /admin/v1/accounts { label, courses?: [course id] } → { code, account }. The code is shown only this once. */
export async function createAccountRoute(ctx: Ctx): Promise<Response> {
  const b = await readJson(ctx.request, 10_000);
  const label = str(b.label, 'label', 100);
  const courses = b.courses === undefined ? [] : (Array.isArray(b.courses) ? b.courses : []).map((c) => slug(c, 'courses'));
  const code = randomCode();
  const id = await hashCode(code);
  const now = Date.now();
  const db = ctx.env.DB;
  await db.batch([
    db.prepare('INSERT INTO account (id, seq, created_at, label) VALUES (?1, 0, ?2, ?3)').bind(id, now, label),
    ...(courses.length ? [enrollStatement(db, id, courses, now)] : []),
  ]);
  const account = await db.prepare('SELECT id, label, disabled, editor, created_at, last_seen_at FROM account WHERE id = ?1').bind(id).first<AccountDb>();
  return json({ code, account: toAccount(account!) }, 201);
}

/** Joins published courses that are still offered; anything else is ignored. */
function enrollStatement(db: D1Database, account: string, courses: string[], now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO enrollment (account_id, course_id, enrolled_at)
       SELECT ?1, c.id, ?3 FROM course c
       WHERE c.id IN (SELECT value FROM json_each(?2)) AND c.archived = 0
         AND EXISTS (SELECT 1 FROM course_version v WHERE v.course_id = c.id)
       ON CONFLICT DO NOTHING`,
    )
    .bind(account, JSON.stringify(courses), now);
}

/** PATCH /admin/v1/accounts/:account { label?, disabled?, editor? (may edit content from the app) } */
export async function updateAccountRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const id = accountId(p.account);
  const b = await readJson(ctx.request, 10_000);
  const sets: string[] = [];
  const values: unknown[] = [];
  if ('label' in b) {
    sets.push(`label = ?${values.length + 2}`);
    values.push(optStr(b.label, 'label', 100));
  }
  if ('disabled' in b) {
    sets.push(`disabled = ?${values.length + 2}`);
    values.push(bool(b.disabled, 'disabled') ? 1 : 0);
  }
  if ('editor' in b) {
    sets.push(`editor = ?${values.length + 2}`);
    values.push(bool(b.editor, 'editor') ? 1 : 0);
  }
  if (!sets.length) throw bad('body');
  const result = await ctx.env.DB.prepare(`UPDATE account SET ${sets.join(', ')} WHERE id = ?1`).bind(id, ...values).run();
  if (!result.meta.changes) throw new HttpError(404, 'account_not_found');
  return json({ ok: true });
}

/** PUT /admin/v1/accounts/:account/enrollments/:course */
export async function enrollRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const id = accountId(p.account);
  const courseId = slug(p.course, 'course');
  const result = await enrollStatement(ctx.env.DB, id, [courseId], Date.now()).run();
  if (!result.meta.changes) {
    const already = await ctx.env.DB.prepare('SELECT 1 FROM enrollment WHERE account_id = ?1 AND course_id = ?2').bind(id, courseId).first();
    if (!already) throw new HttpError(409, 'not_enrollable');
  }
  return json({ ok: true });
}

/** DELETE /admin/v1/accounts/:account/enrollments/:course: the course leaves their phones at the next sync; progress stays. */
export async function unenrollRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const id = accountId(p.account);
  const courseId = slug(p.course, 'course');
  await ctx.env.DB.prepare('DELETE FROM enrollment WHERE account_id = ?1 AND course_id = ?2').bind(id, courseId).run();
  return json({ ok: true });
}

/**
 * GET /admin/v1/accounts/:account?tz=<minutes east of UTC> → the account, its courses with
 * progress, reviews per day for the last 30 days (days in that time zone) and its exams.
 */
export async function accountDetailRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const id = accountId(p.account);
  const tz = ctx.url.searchParams.has('tz') ? Number(ctx.url.searchParams.get('tz')) : 210; // Iran: UTC+3:30
  if (!Number.isInteger(tz) || Math.abs(tz) > 14 * 60) throw bad('tz');
  const offset = tz * 60_000;
  const now = Date.now();
  const since = Math.floor((now + offset) / DAY_MS) * DAY_MS - offset - 29 * DAY_MS;
  const db = ctx.env.DB;
  const [account, courses, days, exams] = await db.batch([
    db.prepare('SELECT id, label, disabled, editor, created_at, last_seen_at FROM account WHERE id = ?1').bind(id),
    db
      .prepare(
        `SELECT c.id, c.title, e.enrolled_at,
           (SELECT COUNT(*) FROM card WHERE course_id = c.id AND archived = 0) AS cards_total,
           (SELECT COUNT(*) FROM card_state s JOIN published_item i ON i.kind = 'card' AND i.id = s.card_id
              WHERE s.account_id = ?1 AND i.course_id = c.id) AS cards_studied,
           (SELECT COUNT(*) FROM card_state s JOIN published_item i ON i.kind = 'card' AND i.id = s.card_id
              WHERE s.account_id = ?1 AND i.course_id = c.id AND s.due <= ?2) AS cards_due,
           (SELECT COUNT(*) FROM chapter WHERE course_id = c.id AND archived = 0) AS chapters_total,
           (SELECT COUNT(*) FROM chapter_progress cp
              WHERE cp.account_id = ?1 AND cp.completed_at IS NOT NULL
                AND cp.chapter_id IN (SELECT id FROM published_item WHERE kind = 'chapter' AND course_id = c.id)) AS chapters_done,
           (SELECT MAX(r.reviewed_at) FROM review_log r JOIN published_item i ON i.kind = 'card' AND i.id = r.card_id
              WHERE r.account_id = ?1 AND i.course_id = c.id) AS last_review
         FROM course c LEFT JOIN enrollment e ON e.course_id = c.id AND e.account_id = ?1
         WHERE e.account_id IS NOT NULL
            OR EXISTS (SELECT 1 FROM card_state s JOIN published_item i ON i.kind = 'card' AND i.id = s.card_id
                       WHERE s.account_id = ?1 AND i.course_id = c.id)
         ORDER BY c.position`,
      )
      .bind(id, now),
    db
      .prepare(
        `SELECT CAST(reviewed_at + ?3 AS INTEGER) / ${DAY_MS} AS day, COUNT(*) AS reviews, SUM(was_new) AS new_cards,
           SUM(CASE WHEN rating = 1 THEN 1 ELSE 0 END) AS again, SUM(COALESCE(duration_ms, 0)) AS ms
         FROM review_log WHERE account_id = ?1 AND reviewed_at >= ?2 GROUP BY day ORDER BY day`,
      )
      .bind(id, since, offset),
    db
      .prepare(
        `SELECT id, title, started_at, finished_at, score, correct_count, total FROM exam_attempt
         WHERE account_id = ?1 AND deleted = 0 ORDER BY finished_at DESC LIMIT 100`,
      )
      .bind(id),
  ]);
  const row = account.results[0] as AccountDb | undefined;
  if (!row) throw new HttpError(404, 'account_not_found');
  type CourseStat = {
    id: string;
    title: string;
    enrolled_at: number | null;
    cards_total: number;
    cards_studied: number;
    cards_due: number;
    chapters_total: number;
    chapters_done: number;
    last_review: number | null;
  };
  type DayStat = { day: number; reviews: number; new_cards: number; again: number; ms: number };
  type ExamStat = { id: string; title: string; started_at: number; finished_at: number; score: number | null; correct_count: number | null; total: number };
  return json({
    account: toAccount(row),
    courses: (courses.results as unknown as CourseStat[]).map((c) => ({
      id: c.id,
      title: c.title,
      enrolled: c.enrolled_at !== null,
      enrolledAt: c.enrolled_at,
      cards: { total: c.cards_total, studied: c.cards_studied, due: c.cards_due },
      chapters: { total: c.chapters_total, done: c.chapters_done },
      lastReviewAt: c.last_review,
    })),
    days: (days.results as unknown as DayStat[]).map((d) => ({
      /** Start of the day, as UTC milliseconds of local midnight. */
      date: d.day * DAY_MS - offset,
      reviews: d.reviews,
      newCards: d.new_cards,
      again: d.again,
      minutes: Math.round(d.ms / 60_000),
    })),
    exams: (exams.results as unknown as ExamStat[]).map((e) => ({
      id: e.id,
      title: e.title,
      startedAt: e.started_at,
      finishedAt: e.finished_at,
      score: e.score,
      correctCount: e.correct_count,
      total: e.total,
    })),
  });
}

/** GET /admin/v1/accounts/:account/exams/:exam → one exam with its questions and answers. */
export async function examDetailRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const id = accountId(p.account);
  const examId = str(p.exam, 'exam', 64);
  const row = await ctx.env.DB.prepare(
    `SELECT id, title, config, items, answers, started_at, finished_at, score, correct_count, total
     FROM exam_attempt WHERE account_id = ?1 AND id = ?2 AND deleted = 0`,
  )
    .bind(id, examId)
    .first<{ id: string; title: string; config: string; items: string; answers: string; started_at: number; finished_at: number; score: number | null; correct_count: number | null; total: number }>();
  if (!row) throw new HttpError(404, 'exam_not_found');
  return json({
    exam: {
      id: row.id,
      title: row.title,
      config: JSON.parse(row.config),
      items: JSON.parse(row.items),
      answers: JSON.parse(row.answers),
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      score: row.score,
      correctCount: row.correct_count,
      total: int(row.total, 'total'),
    },
  });
}
