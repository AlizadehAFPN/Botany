/**
 * The progress database as sync sees it.
 *
 * Each synced row remembers what the server last confirmed (`synced_last_review`,
 * `synced_opened_at`, `synced_completed_updated_at`, `review_log.synced`). A row whose
 * value differs has a change to send. The app's own writes never touch these columns,
 * so they need no changes for sync.
 *
 * Merge rules (the same on the server): a card takes its most recent review; reviews are
 * all kept; a chapter takes its latest opening and its latest read/unread change.
 * Callers hold the write lock and a transaction around the writes.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import type { Changes, SyncCard, SyncChapter, SyncLog } from './types';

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
  return { cards, logs, chapters };
}

export async function markLogsSynced(db: SQLiteDatabase, uids: readonly string[]): Promise<void> {
  if (uids.length === 0) return;
  await db.runAsync(
    'UPDATE review_log SET synced = 1 WHERE uid IN (SELECT value FROM json_each(?))',
    JSON.stringify(uids),
  );
}

/** Merges rows the server sent and records them as confirmed. */
export async function applyRemote(db: SQLiteDatabase, changes: Changes): Promise<void> {
  for (const c of changes.cards) await applyCard(db, c);
  for (const l of changes.logs) await applyLog(db, l);
  for (const ch of changes.chapters) await applyChapter(db, ch);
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
    DELETE FROM sync_state;
  `);
}
