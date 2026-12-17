/**
 * An in-memory SQLite database for Jest, behind the subset of expo-sqlite's
 * SQLiteDatabase that the app's storage code uses. Uses Node's built-in node:sqlite,
 * so the real SQL (migrations, upserts, json_each) runs in tests.
 */
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from '@/db/migrations';

export interface TestDatabase {
  db: SQLiteDatabase;
  close: () => void;
}

export function openTestDatabase(): TestDatabase {
  const raw = new DatabaseSync(':memory:');
  const bind = (params: unknown[]): SQLInputValue[] => {
    const list = params.length === 1 && Array.isArray(params[0]) ? (params[0] as unknown[]) : params;
    return list.map((v) => (v === undefined ? null : (v as SQLInputValue)));
  };
  const db = {
    execAsync: async (sql: string) => {
      raw.exec(sql);
    },
    runAsync: async (sql: string, ...params: unknown[]) => {
      const result = raw.prepare(sql).run(...bind(params));
      return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
    },
    getAllAsync: async (sql: string, ...params: unknown[]) => raw.prepare(sql).all(...bind(params)),
    getFirstAsync: async (sql: string, ...params: unknown[]) => raw.prepare(sql).get(...bind(params)) ?? null,
    withTransactionAsync: async (task: () => Promise<void>) => {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return { db: db as unknown as SQLiteDatabase, close: () => raw.close() };
}

/** A database with every migration applied, like the app's on first launch. */
export async function openMigratedDatabase(): Promise<TestDatabase> {
  const test = openTestDatabase();
  await migrateDatabase(test.db);
  return test;
}
