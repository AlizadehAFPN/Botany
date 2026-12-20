/**
 * The progress database as sync sees it.
 *
 * Each synced row remembers what the server last confirmed (`synced_last_review`,
 * `synced_opened_at`, `synced_completed_updated_at`, `review_log.synced`). A row whose
 * value differs has a change to send. The app's own writes never touch these columns,
 * so they need no changes for sync.
 *
 * Finished exams are sent whole, once (`exam_attempt.synced`); exams deleted on this phone
 * are listed in exam_deleted until the server has heard of it.
 *
 * Merge rules (the same on the server): a card takes its most recent review; reviews are
 * all kept; a chapter takes its latest opening and its latest read/unread change; a
 * finished exam never changes, and a deleted one stays deleted.
 * Callers hold the write lock and a transaction around the writes.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import { parseJson } from '@/db/database';

import type { Changes, Confirmed, PulledExam, SyncCard, SyncChapter, SyncExam, SyncExamAnswer, SyncLog } from './types';

/** The server takes at most 100 exams and a 2 MB body per push; exams can be large, so fewer go. */
const EXAMS_PER_PUSH = 50;
const EXAM_BYTES_PER_PUSH = 1_000_000;

const later = (a: string, b: string) => `COALESCE(${a}, -1) > COALESCE(${b}, -1)`;

/** Up to `limit` rows with changes the server has not confirmed, cards and chapters first. */
export async function collectLocalChanges(db: SQLiteDatabase, limit: number): Promise<Changes> {
  const cards = await db.getAllAsync<SyncCard>(
    `SELECT card_id, due, scheduler, data, reps, lapses, last_review FROM card_state
     WHERE last_review IS NOT NULL AND last_review IS NOT synced_last_review
     ORDER BY last_review LIMIT ?`,
    limit,
  );
  const chapters = await db.getAllAsync<SyncChapter>(
    `SELECT chapter_id, opened_at, completed_at, completed_updated_at FROM chapter_progress
     WHERE opened_at IS NOT synced_opened_at OR completed_updated_at IS NOT synced_completed_updated_at
     LIMIT ?`,
    limit - cards.length,
  );
  const logs = await db.getAllAsync<SyncLog>(
    `SELECT uid, card_id, rating, was_new, reviewed_at, duration_ms FROM review_log
     WHERE synced = 0 ORDER BY id LIMIT ?`,
    limit - cards.length - chapters.length,
  );
  const deletes = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM exam_deleted WHERE synced = 0 LIMIT ?',
    limit - cards.length - chapters.length - logs.length,
  );
  const exams = await collectExams(db, Math.min(EXAMS_PER_PUSH, limit - cards.length - chapters.length - logs.length - deletes.length));
  return { cards, logs, chapters, exams, exam_deletes: deletes.map((d) => d.id) };
}

/** Finished exams the server does not have yet, oldest first, about EXAM_BYTES_PER_PUSH of them (at least one). */
async function collectExams(db: SQLiteDatabase, limit: number): Promise<SyncExam[]> {
  if (limit <= 0) return [];
  const sizes = await db.getAllAsync<{ id: string; size: number }>(
    `SELECT a.id, length(a.config) + length(a.items)
       + COALESCE((SELECT SUM(length(COALESCE(e.response, '')) + 100) FROM exam_answer e WHERE e.attempt_id = a.id), 0) AS size
     FROM exam_attempt a WHERE a.finished_at IS NOT NULL AND a.synced = 0 ORDER BY a.finished_at LIMIT ?`,
    limit,
  );
  const ids: string[] = [];
  let bytes = 0;
  for (const { id, size } of sizes) {
    if (ids.length > 0 && bytes + size > EXAM_BYTES_PER_PUSH) break;
    ids.push(id);
    bytes += size;
  }
  if (ids.length === 0) return [];
  return db.getAllAsync<SyncExam>(
    `SELECT a.id, a.title, a.config, a.items, a.started_at, a.finished_at, a.score, a.correct_count, a.total,
       (SELECT json_group_array(json_object('position', position, 'source_id', source_id, 'response', response,
                                            'outcome', outcome, 'answered_at', answered_at))
        FROM (SELECT * FROM exam_answer WHERE attempt_id = a.id ORDER BY position)) AS answers
     FROM exam_attempt a WHERE a.id IN (SELECT value FROM json_each(?)) ORDER BY a.finished_at`,
    JSON.stringify(ids),
  );
}

/** Records that the server now has these exams, and these deletions. */
export async function markExamsSynced(db: SQLiteDatabase, changes: Pick<Changes, 'exams' | 'exam_deletes'>): Promise<void> {
  if (changes.exams.length > 0) {
    await db.runAsync(
      'UPDATE exam_attempt SET synced = 1 WHERE id IN (SELECT value FROM json_each(?))',
      JSON.stringify(changes.exams.map((e) => e.id)),
    );
  }
  if (changes.exam_deletes.length > 0) {
    await db.runAsync(
      'UPDATE exam_deleted SET synced = 1 WHERE id IN (SELECT value FROM json_each(?))',
      JSON.stringify(changes.exam_deletes),
    );
  }
}

export async function markLogsSynced(db: SQLiteDatabase, uids: readonly string[]): Promise<void> {
  if (uids.length === 0) return;
  await db.runAsync(
    'UPDATE review_log SET synced = 1 WHERE uid IN (SELECT value FROM json_each(?))',
    JSON.stringify(uids),
  );
}

/** Merges rows the server sent and records them as confirmed. */
export async function applyRemote(
  db: SQLiteDatabase,
  changes: Confirmed & { logs?: SyncLog[]; exams?: PulledExam[] },
): Promise<void> {
  for (const c of changes.cards) await applyCard(db, c);
  for (const l of changes.logs ?? []) await applyLog(db, l);
  for (const ch of changes.chapters) await applyChapter(db, ch);
  for (const e of changes.exams ?? []) await applyExam(db, e);
}

async function applyCard(db: SQLiteDatabase, c: SyncCard): Promise<void> {
  await db.runAsync(
    `INSERT INTO card_state (card_id, due, scheduler, data, reps, lapses, last_review, synced_last_review)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (card_id) DO UPDATE SET
       due = excluded.due, scheduler = excluded.scheduler, data = excluded.data, reps = excluded.reps,
       lapses = excluded.lapses, last_review = excluded.last_review
     WHERE ${later('excluded.last_review', 'card_state.last_review')}`,
    c.card_id,
    c.due,
    c.scheduler,
    c.data,
    c.reps,
    c.lapses,
    c.last_review,
    c.last_review,
  );
  // Whichever side won, the server now has this review. If this phone's is newer, it still differs and is sent next.
  await db.runAsync('UPDATE card_state SET synced_last_review = ? WHERE card_id = ?', c.last_review, c.card_id);
}

async function applyLog(db: SQLiteDatabase, l: SyncLog): Promise<void> {
  await db.runAsync(
    `INSERT INTO review_log (uid, card_id, rating, was_new, reviewed_at, duration_ms, synced)
     VALUES (?, ?, ?, ?, ?, ?, 1)
     ON CONFLICT (uid) DO UPDATE SET synced = 1`,
    l.uid,
    l.card_id,
    l.rating,
    l.was_new,
    l.reviewed_at,
    l.duration_ms,
  );
}

async function applyChapter(db: SQLiteDatabase, ch: SyncChapter): Promise<void> {
  const completedLater = later('excluded.completed_updated_at', 'chapter_progress.completed_updated_at');
  await db.runAsync(
    `INSERT INTO chapter_progress
       (chapter_id, opened_at, completed_at, completed_updated_at, synced_opened_at, synced_completed_updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (chapter_id) DO UPDATE SET
       opened_at = CASE WHEN ${later('excluded.opened_at', 'chapter_progress.opened_at')}
                   THEN excluded.opened_at ELSE chapter_progress.opened_at END,
       completed_at = CASE WHEN ${completedLater} THEN excluded.completed_at ELSE chapter_progress.completed_at END,
       completed_updated_at = CASE WHEN ${completedLater}
                              THEN excluded.completed_updated_at ELSE chapter_progress.completed_updated_at END,
       synced_opened_at = excluded.synced_opened_at,
       synced_completed_updated_at = excluded.synced_completed_updated_at`,
    ch.chapter_id,
    ch.opened_at,
    ch.completed_at,
    ch.completed_updated_at,
    ch.opened_at,
    ch.completed_updated_at,
  );
}

async function applyExam(db: SQLiteDatabase, e: PulledExam): Promise<void> {
  if (e.deleted) {
    await db.runAsync('DELETE FROM exam_attempt WHERE id = ?', e.id);
    // Deleted here too and not sent yet: the server already knows.
    await db.runAsync('UPDATE exam_deleted SET synced = 1 WHERE id = ?', e.id);
    return;
  }
  // Deleted on this phone, and the deletion is on its way to the server.
  if (await db.getFirstAsync('SELECT 1 FROM exam_deleted WHERE id = ?', e.id)) return;
  const inserted = await db.runAsync(
    `INSERT INTO exam_attempt (id, title, config, items, started_at, finished_at, score, correct_count, total, synced)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
     ON CONFLICT (id) DO NOTHING`,
    e.id,
    e.title,
    e.config,
    e.items,
    e.started_at,
    e.finished_at,
    e.score,
    e.correct_count,
    e.total,
  );
  if (inserted.changes === 0) {
    // This phone's own exam, back from the server.
    await db.runAsync('UPDATE exam_attempt SET synced = 1 WHERE id = ?', e.id);
    return;
  }
  for (const a of parseJson<SyncExamAnswer[]>(e.answers, [])) {
    await db.runAsync(
      `INSERT INTO exam_answer (attempt_id, position, source_id, response, outcome, answered_at)
       VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (attempt_id, position) DO NOTHING`,
      e.id,
      a.position,
      a.source_id,
      a.response,
      a.outcome,
      a.answered_at,
    );
  }
}

export async function getPullCursor(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM sync_state WHERE key = 'pull_cursor'");
  const cursor = Number(row?.value ?? 0);
  return Number.isSafeInteger(cursor) && cursor > 0 ? cursor : 0;
}

export async function setPullCursor(db: SQLiteDatabase, cursor: number): Promise<void> {
  await db.runAsync(
    "INSERT INTO sync_state (key, value) VALUES ('pull_cursor', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    String(cursor),
  );
}

/**
 * Forgets what any server confirmed, so the next sync sends all of this phone's progress
 * and downloads everything. Used when connecting to a sync code.
 */
export async function resetSyncMarkers(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    UPDATE card_state SET synced_last_review = NULL;
    UPDATE review_log SET synced = 0;
    UPDATE chapter_progress SET synced_opened_at = NULL, synced_completed_updated_at = NULL;
    UPDATE exam_attempt SET synced = 0;
    UPDATE exam_deleted SET synced = 0;
    DELETE FROM sync_state;
  `);
}
