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

export interface QueueInput {
  /** Card ids in scope, in content order. */
  cardIds: readonly string[];
  states: ReadonlyMap<string, CardSchedule>;
  now: number;
  mode: SessionMode;
  /** How many never-seen cards may still be introduced today. */
  newLimit: number;
  rng?: Rng;
}

/**
 * `due`: cards due now (earliest first), then up to `newLimit` new cards in content order.
 * `all`: every card in scope, shuffled — free practice whenever the user asks for it.
 */
export function buildQueue({ cardIds, states, now, mode, newLimit, rng }: QueueInput): string[] {
  if (mode === 'all') return shuffle(cardIds, rng);
  const due = cardIds
    .filter((id) => isDue(states.get(id), now))
    .sort((a, b) => states.get(a)!.due - states.get(b)!.due);
  const fresh = cardIds.filter((id) => !states.has(id)).slice(0, Math.max(0, newLimit));
  return [...due, ...fresh];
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
