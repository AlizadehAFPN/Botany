/**
 * Spaced-repetition scheduling.
 *
 * The rest of the app only talks to the `Scheduler` interface, so the algorithm
 * can be swapped (or tuned) here without touching screens or storage. The current
 * implementation is FSRS via the `ts-fsrs` library.
 *
 * Days follow the device's clock and calendar: a card scheduled "in N days" becomes
 * due at DAY_START_HOUR (8:00) on the Nth calendar day after the review. Only cards
 * still being learned (forgotten or brand new) are scheduled in minutes, inside the session.
 */
import { createEmptyCard, fsrs, State, type Card as FsrsCard } from 'ts-fsrs';

import { localDayAt } from '@/lib/format';

/** 1 again · 2 hard · 3 good · 4 easy */
export type Rating = 1 | 2 | 3 | 4;
export const RATINGS: readonly Rating[] = [1, 2, 3, 4];

/** What is stored per reviewed card. `data` is private to the scheduler that wrote it. */
export interface CardSchedule {
  due: number;
  reps: number;
  lapses: number;
  lastReview: number | null;
  scheduler: string;
  data: unknown;
}

export interface Scheduler {
  readonly id: string;
  /** The schedule after answering. `current` is null for a card never reviewed before. */
  review(current: CardSchedule | null, rating: Rating, now: number): CardSchedule;
  /** The schedule each possible rating would give (shown on the rating buttons). */
  preview(current: CardSchedule | null, now: number): Record<Rating, CardSchedule>;
  /** True while a card is in short-term (re)learning and should come back in the same session. */
  isLearning(schedule: CardSchedule): boolean;
}

/* ------------------------------------------------------------------ */
/* FSRS                                                                */
/* ------------------------------------------------------------------ */

interface FsrsData {
  stability: number;
  difficulty: number;
  scheduled_days: number;
  learning_steps: number;
  state: State;
}

const engine = fsrs({ request_retention: 0.9, enable_fuzz: true, enable_short_term: true });

const MINUTE = 60_000;

/*
 * ts-fsrs counts elapsed days by *UTC* calendar date. Shifting every time by the
 * device's UTC offset makes those UTC fields equal the local clock, so FSRS counts
 * days on the phone's calendar (in Iran a review at 01:00 would otherwise belong to
 * the previous day).
 */
function toEngineTime(ms: number): Date {
  return new Date(ms - new Date(ms).getTimezoneOffset() * MINUTE);
}

function fromEngineTime(date: Date): number {
  const shifted = date.getTime();
  return shifted + new Date(shifted).getTimezoneOffset() * MINUTE;
}

function isLearningState(state: State): boolean {
  return state === State.Learning || state === State.Relearning;
}

function toFsrsCard(current: CardSchedule | null, now: number): FsrsCard {
  if (!current || current.scheduler !== 'fsrs') return createEmptyCard(toEngineTime(now));
  const data = current.data as FsrsData;
  return {
    due: toEngineTime(current.due),
    stability: data.stability,
    difficulty: data.difficulty,
    elapsed_days: 0,
    scheduled_days: data.scheduled_days,
    learning_steps: data.learning_steps ?? 0,
    reps: current.reps,
    lapses: current.lapses,
    state: data.state,
    last_review: current.lastReview != null ? toEngineTime(current.lastReview) : undefined,
  };
}

function fromFsrsCard(card: FsrsCard, now: number): CardSchedule {
  const data: FsrsData = {
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    state: card.state,
  };
  return {
    // Minutes while learning; otherwise 8:00 on the scheduled calendar day.
    due: isLearningState(card.state) ? fromEngineTime(card.due) : localDayAt(now, Math.max(1, card.scheduled_days)),
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.last_review ? fromEngineTime(card.last_review) : null,
    scheduler: 'fsrs',
    data,
  };
}

export const fsrsScheduler: Scheduler = {
  id: 'fsrs',
  review(current, rating, now) {
    const { card } = engine.next(toFsrsCard(current, now), toEngineTime(now), rating);
    return fromFsrsCard(card, now);
  },
  preview(current, now) {
    const log = engine.repeat(toFsrsCard(current, now), toEngineTime(now));
    return {
      1: fromFsrsCard(log[1].card, now),
      2: fromFsrsCard(log[2].card, now),
      3: fromFsrsCard(log[3].card, now),
      4: fromFsrsCard(log[4].card, now),
    };
  },
  isLearning(schedule) {
    if (schedule.scheduler !== 'fsrs') return false;
    return isLearningState((schedule.data as FsrsData).state);
  },
};

/** The scheduler used by the app. */
export const scheduler: Scheduler = fsrsScheduler;
