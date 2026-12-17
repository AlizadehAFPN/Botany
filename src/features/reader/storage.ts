/** Persistence for reading progress (table chapter_progress). */
import type { SQLiteDatabase } from 'expo-sqlite';

export interface ChapterProgress {
  chapterId: string;
  openedAt: number | null;
  completedAt: number | null;
}

interface Row {
  chapter_id: string;
  opened_at: number | null;
  completed_at: number | null;
}

export async function loadChapterProgress(db: SQLiteDatabase): Promise<Map<string, ChapterProgress>> {
  const rows = await db.getAllAsync<Row>('SELECT * FROM chapter_progress');
  return new Map(
    rows.map((r) => [r.chapter_id, { chapterId: r.chapter_id, openedAt: r.opened_at, completedAt: r.completed_at }]),
  );
}

export async function markChapterOpened(db: SQLiteDatabase, chapterId: string, at: number): Promise<void> {
  await db.runAsync(
    `INSERT INTO chapter_progress (chapter_id, opened_at) VALUES (?, ?)
     ON CONFLICT (chapter_id) DO UPDATE SET opened_at = excluded.opened_at`,
    chapterId,
    at,
  );
}

/** Marks (completed) or unmarks (null) a chapter as read. `changedAt` lets the latest change win across phones. */
export async function setChapterCompleted(
  db: SQLiteDatabase,
  chapterId: string,
  completedAt: number | null,
  changedAt: number,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO chapter_progress (chapter_id, completed_at, completed_updated_at) VALUES (?, ?, ?)
     ON CONFLICT (chapter_id) DO UPDATE SET
       completed_at = excluded.completed_at, completed_updated_at = excluded.completed_updated_at`,
    chapterId,
    completedAt,
    changedAt,
  );
}
