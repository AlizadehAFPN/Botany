/** Persistence for flashcard progress (tables card_state and review_log). */
import type { SQLiteDatabase } from 'expo-sqlite';

import { parseJson } from '@/db/database';
import { withWriteLock } from '@/db/writeLock';

import type { CardSchedule, Rating } from './scheduler';

interface CardStateRow {
  card_id: string;
  due: number;
  scheduler: string;
  data: string;
  reps: number;
  lapses: number;
  last_review: number | null;
}

export async function loadCardStates(db: SQLiteDatabase): Promise<Map<string, CardSchedule>> {
  const rows = await db.getAllAsync<CardStateRow>('SELECT * FROM card_state');
  return new Map(
    rows.map((r) => [
      r.card_id,
      {
        due: r.due,
        reps: r.reps,
        lapses: r.lapses,
        lastReview: r.last_review,
        scheduler: r.scheduler,
        data: parseJson<unknown>(r.data, {}),
      },
    ]),
  );
}

export interface ReviewRecord {
  cardId: string;
  schedule: CardSchedule;
  rating: Rating;
  wasNew: boolean;
  reviewedAt: number;
  durationMs: number | null;
}

export async function recordReview(db: SQLiteDatabase, r: ReviewRecord): Promise<void> {
  await withWriteLock(() => saveReview(db, r));
}

function saveReview(db: SQLiteDatabase, r: ReviewRecord): Promise<void> {
  return db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO card_state (card_id, due, scheduler, data, reps, lapses, last_review)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (card_id) DO UPDATE SET
         due = excluded.due, scheduler = excluded.scheduler, data = excluded.data,
         reps = excluded.reps, lapses = excluded.lapses, last_review = excluded.last_review`,
      r.cardId,
      r.schedule.due,
      r.schedule.scheduler,
      JSON.stringify(r.schedule.data),
      r.schedule.reps,
      r.schedule.lapses,
      r.schedule.lastReview,
    );
    await db.runAsync(
      'INSERT INTO review_log (card_id, rating, was_new, reviewed_at, duration_ms) VALUES (?, ?, ?, ?, ?)',
      r.cardId,
      r.rating,
      r.wasNew ? 1 : 0,
      r.reviewedAt,
      r.durationMs,
    );
  });
}

/** Ids of the cards seen for the first time since `since` (one per first review), from any phone. */
export async function newCardIdsSince(db: SQLiteDatabase, since: number): Promise<string[]> {
  const rows = await db.getAllAsync<{ card_id: string }>(
    'SELECT card_id FROM review_log WHERE reviewed_at >= ? AND was_new = 1',
    since,
  );
  return rows.map((r) => r.card_id);
}

export interface ReviewStats {
  reviews: number;
  newCards: number;
  /** Answers rated good or easy. */
  remembered: number;
}

export async function reviewStatsSince(db: SQLiteDatabase, since: number): Promise<ReviewStats> {
  const row = await db.getFirstAsync<{ reviews: number; new_cards: number | null; remembered: number | null }>(
    `SELECT COUNT(*) AS reviews, SUM(was_new) AS new_cards, SUM(CASE WHEN rating >= 3 THEN 1 ELSE 0 END) AS remembered
     FROM review_log WHERE reviewed_at >= ?`,
    since,
  );
  return { reviews: row?.reviews ?? 0, newCards: row?.new_cards ?? 0, remembered: row?.remembered ?? 0 };
}
