import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase, PROGRESS_TABLES } from './migrations';
import { withWriteLock } from './writeLock';

export const DATABASE_NAME = 'progress.db';

/** Passed to <SQLiteProvider onInit>. Runs before any screen can query the database. */
export async function initDatabase(db: SQLiteDatabase): Promise<void> {
  await migrateDatabase(db);
}

/** Deletes this phone's progress, and its sync bookkeeping with it. */
export async function resetProgress(db: SQLiteDatabase): Promise<void> {
  await withWriteLock(() =>
    db.withTransactionAsync(async () => {
      for (const table of PROGRESS_TABLES) {
        await db.execAsync(`DELETE FROM ${table}`);
      }
      await db.execAsync('DELETE FROM sync_state');
    }),
  );
}

/** Parses a JSON column, returning `fallback` for null or malformed values. */
export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (value == null) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
