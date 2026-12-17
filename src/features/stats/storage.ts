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
