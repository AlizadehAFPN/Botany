/** Pure functions that decide which cards a study session shows, and in what order. */
import { shuffle, type Rng } from '@/lib/random';

import { scheduler, type CardSchedule } from './scheduler';

/** `due`: the scheduled review. `all`: free practice of every card, which leaves the schedule alone. */
export type SessionMode = 'due' | 'all';

/** A card still being learned (due in minutes) may be shown this much early. */
const LEARN_AHEAD_MS = 20 * 60_000;

/** A card still being learned comes back in the same session if it is due within this window. */
const SAME_SESSION_MS = 60 * 60_000;

export interface CardCounts {
  /** Reviewed before and due now. */
  due: number;
  /** Never reviewed. */
  new: number;
  total: number;
}

/**
 * Due when its time has come by the device clock. A card scheduled in days is due
 * from 8:00 on its day, never earlier; only cards still being learned may come a little early.
 */
export function isDue(schedule: CardSchedule | undefined, now: number): boolean {
  if (!schedule) return false;
  if (schedule.due <= now) return true;
  return scheduler.isLearning(schedule) && schedule.due <= now + LEARN_AHEAD_MS;
}

/** True when an answered card should be shown again later in the same session. */
export function comesBackInSession(next: CardSchedule, answeredAt: number): boolean {
  return scheduler.isLearning(next) && next.due - answeredAt < SAME_SESSION_MS;
}

/** When the next card in `states` becomes due, or null if none has been reviewed. */
export function nextDueTime(cardIds: readonly string[], states: ReadonlyMap<string, CardSchedule>): number | null {
  let next: number | null = null;
  for (const id of cardIds) {
    const due = states.get(id)?.due;
    if (due !== undefined && (next === null || due < next)) next = due;
  }
  return next;
}

export function countCards(cardIds: readonly string[], states: ReadonlyMap<string, CardSchedule>, now: number): CardCounts {
  let due = 0;
  let fresh = 0;
  for (const id of cardIds) {
    const state = states.get(id);
    if (!state) fresh++;
    else if (isDue(state, now)) due++;
  }
  return { due, new: fresh, total: cardIds.length };
}

/**
 * How many never-seen cards may still be introduced today: one number for every card in
 * scope, or one per course (each course has its own daily allowance, so studying one
 * course never uses up another's).
 */
export type NewLimit = number | ReadonlyMap<string, number>;

export interface NewCardsInput {
  /** Card ids in scope, in content order. */
  cardIds: readonly string[];
  states: ReadonlyMap<string, CardSchedule>;
  newLimit: NewLimit;
  /** The course of a card, for a per-course `newLimit`. */
  courseOf?: (cardId: string) => string | undefined;
  /**
   * Whether a never-seen card may be introduced at all: its chapter has been marked read.
   * Cards already reviewed are not affected. Omitted: every card may.
   */
  allowNew?: (cardId: string) => boolean;
}

/** The never-seen cards a session may introduce now, in content order, within the limit(s). */
export function newCardsForToday({ cardIds, states, newLimit, courseOf, allowNew }: NewCardsInput): string[] {
  const unseen = cardIds.filter((id) => !states.has(id) && (allowNew?.(id) ?? true));
  if (typeof newLimit === 'number') return unseen.slice(0, Math.max(0, newLimit));
  const left = new Map(newLimit);
  return unseen.filter((id) => {
    const course = courseOf?.(id);
    const n = course === undefined ? 0 : (left.get(course) ?? 0);
    if (n <= 0) return false;
    left.set(course!, n - 1);
    return true;
  });
}

/**
 * Each course's allowance of new cards left for today: its daily quota minus the cards of that
 * course introduced since the day started (`introducedToday`, one id per first review).
 * `perDay` is one quota for every course, or a function giving each course its own from how
 * many it introduced today. Cards this build does not know (synced from a newer one) count
 * against no course here.
 */
export function newCardBudgets(
  courseIds: readonly string[],
  introducedToday: readonly string[],
  perDay: number | ((courseId: string, usedToday: number) => number),
  courseOf: (cardId: string) => string | undefined,
): Map<string, number> {
  const used = new Map<string, number>();
  for (const id of introducedToday) {
    const course = courseOf(id);
    if (course !== undefined) used.set(course, (used.get(course) ?? 0) + 1);
  }
  return new Map(
    courseIds.map((id) => {
      const usedToday = used.get(id) ?? 0;
      const quota = typeof perDay === 'number' ? perDay : perDay(id, usedToday);
      return [id, Math.max(0, quota - usedToday)];
    }),
  );
}

export interface QueueInput extends NewCardsInput {
  now: number;
  mode: SessionMode;
  rng?: Rng;
}

/**
 * `due`: cards due now (earliest first), then new cards in content order, up to `newLimit`.
 * `all`: every card in scope, shuffled — free practice whenever the user asks for it.
 */
export function buildQueue({ cardIds, states, now, mode, newLimit, courseOf, allowNew, rng }: QueueInput): string[] {
  if (mode === 'all') return shuffle(cardIds, rng);
  const due = cardIds
    .filter((id) => isDue(states.get(id), now))
    .sort((a, b) => states.get(a)!.due - states.get(b)!.due);
  return [...due, ...newCardsForToday({ cardIds, states, newLimit, courseOf, allowNew })];
}

/**
 * Re-inserts a card that is still being learned a few positions later in the queue,
 * so it comes back in the same session. Returns a new array.
 */
export function requeue(queue: readonly string[], fromIndex: number, cardId: string, gap: number): string[] {
  const next = queue.slice();
  const at = Math.min(fromIndex + 1 + gap, next.length);
  next.splice(at, 0, cardId);
  return next;
}

/**
 * Looking back over the cards already answered in a session, without leaving it. `peek` is
 * which answer is on screen (0 is the first of the session), or null for the present: the
 * card waiting to be answered. One step back from the present is the last answer; a step
 * forward from the last answer is the present again. Nothing answered: nothing to look back at.
 */
export function peekOlder(peek: number | null, answered: number): number | null {
  if (answered <= 0) return null;
  if (peek === null) return answered - 1;
  return Math.max(0, Math.min(peek, answered) - 1);
}

export function peekNewer(peek: number | null, answered: number): number | null {
  if (peek === null || peek + 1 >= answered) return null;
  return Math.max(0, peek) + 1;
}
