/** Cross-feature statistics read straight from the progress tables. */
import type { SQLiteDatabase } from 'expo-sqlite';

/** Local calendar days (YYYY-MM-DD) on which anything was studied, newest first. */
export async function loadActivityDays(db: SQLiteDatabase, limit = 400): Promise<string[]> {
  const rows = await db.getAllAsync<{ day: string }>(
    `SELECT day FROM (
       SELECT date(reviewed_at / 1000, 'unixepoch', 'localtime') AS day FROM review_log
       UNION
       SELECT date(answered_at / 1000, 'unixepoch', 'localtime') FROM exam_answer
       UNION
       SELECT date(completed_at / 1000, 'unixepoch', 'localtime') FROM chapter_progress WHERE completed_at IS NOT NULL
     ) ORDER BY day DESC LIMIT ?`,
    limit,
  );
  return rows.map((r) => r.day);
}

/** How many cards were reviewed on each local calendar day (YYYY-MM-DD) since `since`. */
export async function loadDailyReviewCounts(db: SQLiteDatabase, since: number): Promise<Map<string, number>> {
  const rows = await db.getAllAsync<{ day: string; reviews: number }>(
    `SELECT date(reviewed_at / 1000, 'unixepoch', 'localtime') AS day, COUNT(*) AS reviews
       FROM review_log WHERE reviewed_at >= ? GROUP BY day`,
    since,
  );
  return new Map(rows.map((r) => [r.day, r.reviews]));
}

/** Average score (0..1) of the most recent finished exams, or null if there are none. */
export async function recentExamAverage(db: SQLiteDatabase, count = 5): Promise<number | null> {
  const row = await db.getFirstAsync<{ avg: number | null }>(
    `SELECT AVG(score) AS avg FROM (
       SELECT score FROM exam_attempt WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT ?
     )`,
    count,
  );
  return row?.avg ?? null;
}
