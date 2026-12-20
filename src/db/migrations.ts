/**
 * Database schema, as an ordered list of migrations.
 *
 * The database stores the user's *progress* (reviews, reading, exams), which courses they
 * study, and course versions downloaded by sync. Content itself is never a schema: a course
 * version is stored whole, as the server published it (see src/features/content).
 *
 * To change the schema: append a new migration with the next version number.
 * Never edit or reorder a migration that has already shipped — users' databases
 * have already run it.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import { localDayAt } from '@/lib/format';

export interface Migration {
  version: number;
  name: string;
  up: (db: SQLiteDatabase) => Promise<void>;
}

export const migrations: Migration[] = [
  {
    version: 1,
    name: 'initial schema',
    up: (db) =>
      db.execAsync(`
        -- Spaced-repetition state of each flashcard that has been reviewed at least once.
        CREATE TABLE card_state (
          card_id     TEXT PRIMARY KEY NOT NULL,
          due         INTEGER NOT NULL,          -- epoch ms
          scheduler   TEXT NOT NULL,             -- which algorithm produced data, e.g. 'fsrs'
          data        TEXT NOT NULL,             -- JSON, algorithm-specific state
          reps        INTEGER NOT NULL DEFAULT 0,
          lapses      INTEGER NOT NULL DEFAULT 0,
          last_review INTEGER
        );
        CREATE INDEX card_state_due ON card_state (due);

        -- Every flashcard answer, kept for statistics and future algorithm tuning.
        CREATE TABLE review_log (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          card_id     TEXT NOT NULL,
          rating      INTEGER NOT NULL,          -- 1 again · 2 hard · 3 good · 4 easy
          was_new     INTEGER NOT NULL,          -- 1 if this was the card's first review
          reviewed_at INTEGER NOT NULL,
          duration_ms INTEGER
        );
        CREATE INDEX review_log_time ON review_log (reviewed_at);
        CREATE INDEX review_log_card ON review_log (card_id);

        -- Reading progress per chapter.
        CREATE TABLE chapter_progress (
          chapter_id   TEXT PRIMARY KEY NOT NULL,
          opened_at    INTEGER,
          completed_at INTEGER
        );

        -- An exam, with a frozen snapshot of its questions so history stays readable after content changes.
        CREATE TABLE exam_attempt (
          id            TEXT PRIMARY KEY NOT NULL,
          title         TEXT NOT NULL,
          config        TEXT NOT NULL,           -- JSON ExamConfig
          items         TEXT NOT NULL,           -- JSON QuizItem[]
          started_at    INTEGER NOT NULL,
          finished_at   INTEGER,
          score         REAL,                    -- 0..1
          correct_count INTEGER,
          total         INTEGER NOT NULL
        );
        CREATE INDEX exam_attempt_started ON exam_attempt (started_at);

        CREATE TABLE exam_answer (
          attempt_id  TEXT NOT NULL REFERENCES exam_attempt (id) ON DELETE CASCADE,
          position    INTEGER NOT NULL,
          source_id   TEXT NOT NULL,             -- question id, or card id for generated questions
          response    TEXT,                      -- JSON QuizResponse
          outcome     TEXT NOT NULL,             -- correct · partial · wrong · skipped
          answered_at INTEGER NOT NULL,
          PRIMARY KEY (attempt_id, position)
        );
        CREATE INDEX exam_answer_source ON exam_answer (source_id);
      `),
  },
  {
    version: 2,
    name: 'scheduled days start at 8:00 device time',
    up: async (db) => {
      // Before this, a card graduated to "in N days" was due at the exact time of day it was
      // reviewed. Move each one to 8:00 on its scheduled calendar day. Cards still being
      // learned (due in minutes) keep their time.
      const rows = await db.getAllAsync<{ card_id: string; due: number; data: string; last_review: number | null }>(
        "SELECT card_id, due, data, last_review FROM card_state WHERE scheduler = 'fsrs'",
      );
      for (const row of rows) {
        const data = readJson(row.data);
        if (data.state !== FSRS_REVIEW_STATE) continue;
        const due =
          row.last_review != null && data.scheduled_days
            ? localDayAt(row.last_review, Math.max(1, data.scheduled_days))
            : localDayAt(row.due, 0);
        await db.runAsync('UPDATE card_state SET due = ? WHERE card_id = ?', due, row.card_id);
      }
    },
  },
  {
    version: 3,
    name: 'sync between phones',
    up: (db) =>
      db.execAsync(`
        -- Reviews need an id that is unique across phones. SQLite cannot add a column with
        -- a random default, so the table is rebuilt; existing rows get a random uid too.
        CREATE TABLE review_log_new (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          uid         TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
          card_id     TEXT NOT NULL,
          rating      INTEGER NOT NULL,
          was_new     INTEGER NOT NULL,
          reviewed_at INTEGER NOT NULL,
          duration_ms INTEGER,
          synced      INTEGER NOT NULL DEFAULT 0   -- 1 once the sync server has this review
        );
        INSERT INTO review_log_new (id, card_id, rating, was_new, reviewed_at, duration_ms)
          SELECT id, card_id, rating, was_new, reviewed_at, duration_ms FROM review_log;
        DROP TABLE review_log;
        ALTER TABLE review_log_new RENAME TO review_log;
        CREATE INDEX review_log_time ON review_log (reviewed_at);
        CREATE INDEX review_log_card ON review_log (card_id);
        CREATE INDEX review_log_unsynced ON review_log (id) WHERE synced = 0;

        -- What the server last confirmed. A row whose value differs from it has a change to send.
        ALTER TABLE card_state ADD COLUMN synced_last_review INTEGER;

        -- When "read" was last marked or unmarked, so the latest change wins between phones.
        ALTER TABLE chapter_progress ADD COLUMN completed_updated_at INTEGER;
        UPDATE chapter_progress SET completed_updated_at = completed_at WHERE completed_at IS NOT NULL;
        ALTER TABLE chapter_progress ADD COLUMN synced_opened_at INTEGER;
        ALTER TABLE chapter_progress ADD COLUMN synced_completed_updated_at INTEGER;

        -- Sync bookkeeping (the pull cursor). Not user progress.
        CREATE TABLE sync_state (
          key   TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `),
  },
  {
    version: 4,
    name: 'courses from the server, exams synced',
    up: async (db) => {
      await db.execAsync(`
        -- The courses this phone studies. pending = 1: the server has not heard of the latest change yet.
        CREATE TABLE enrollment (
          course_id  TEXT PRIMARY KEY NOT NULL,
          enrolled   INTEGER NOT NULL,           -- 1 studying · 0 left
          changed_at INTEGER NOT NULL,
          pending    INTEGER NOT NULL DEFAULT 0
        );

        -- Course versions downloaded by sync, whole (a CourseSnapshot). Bundled courses are not stored here.
        CREATE TABLE course_content (
          course_id    TEXT PRIMARY KEY NOT NULL,
          version      INTEGER NOT NULL,
          content_hash TEXT NOT NULL,
          snapshot     TEXT NOT NULL,
          installed_at INTEGER NOT NULL
        );

        -- The server's list of courses as of the last sync, for choosing courses.
        CREATE TABLE course_listing (
          course_id TEXT PRIMARY KEY NOT NULL,
          position  INTEGER NOT NULL,
          entry     TEXT NOT NULL                -- JSON: CatalogEntry with contentHash and archived
        );

        -- Finished exams are synced too: synced = 1 once the server has one.
        ALTER TABLE exam_attempt ADD COLUMN synced INTEGER NOT NULL DEFAULT 0;
        -- Exams deleted on this phone, so the other phones delete them too.
        CREATE TABLE exam_deleted (
          id     TEXT PRIMARY KEY NOT NULL,
          synced INTEGER NOT NULL DEFAULT 0
        );
      `);
      // The courses the app had before they came from the server stay in the library. On a phone
      // with progress the server is told at the next sync; on a new phone the server's list decides.
      const used = await db.getFirstAsync<{ used: number }>(
        `SELECT EXISTS (SELECT 1 FROM card_state) OR EXISTS (SELECT 1 FROM review_log)
           OR EXISTS (SELECT 1 FROM chapter_progress) OR EXISTS (SELECT 1 FROM exam_attempt) AS used`,
      );
      for (const courseId of COURSES_BEFORE_SERVER) {
        await db.runAsync(
          'INSERT INTO enrollment (course_id, enrolled, changed_at, pending) VALUES (?, 1, ?, ?)',
          courseId,
          Date.now(),
          used?.used ? 1 : 0,
        );
      }
    },
  },
];

/** The courses bundled with the app before courses came from the server (migration 4). */
const COURSES_BEFORE_SERVER = ['plant-anatomy-physiology', 'chemistry'];

/** ts-fsrs State.Review, written out so the schema does not depend on the library. */
const FSRS_REVIEW_STATE = 2;

function readJson(value: string): { state?: number; scheduled_days?: number } {
  try {
    return JSON.parse(value) as { state?: number; scheduled_days?: number };
  } catch {
    return {};
  }
}

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  const latest = migrations[migrations.length - 1]?.version ?? 0;
  if (current > latest) {
    throw new Error(`Database is version ${current} but this app only knows up to ${latest}.`);
  }
  for (const migration of migrations) {
    if (migration.version <= current) continue;
    await db.withTransactionAsync(async () => {
      await migration.up(db);
      await db.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
  }
}

/** Tables holding user progress, cleared by "reset progress". */
export const PROGRESS_TABLES = ['card_state', 'review_log', 'chapter_progress', 'exam_answer', 'exam_attempt', 'exam_deleted'] as const;
