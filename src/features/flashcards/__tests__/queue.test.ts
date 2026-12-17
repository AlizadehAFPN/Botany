import { describe, expect, it } from '@jest/globals';

import { createRng } from '@/lib/random';

import { buildQueue, comesBackInSession, countCards, isDue, nextDueTime, requeue } from '../queue';
import type { CardSchedule } from '../scheduler';

const DAY = 86_400_000;
const now = new Date(2026, 2, 21, 10, 0).getTime();

/** A card in FSRS review state (scheduled in days). */
function schedule(due: number): CardSchedule {
  return { due, reps: 1, lapses: 0, lastReview: now - DAY, scheduler: 'fsrs', data: { state: 2 } };
}

/** A card still being learned (scheduled in minutes). */
function learning(due: number): CardSchedule {
  return { due, reps: 1, lapses: 0, lastReview: now, scheduler: 'fsrs', data: { state: 1 } };
}

const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
const states = new Map<string, CardSchedule>([
  ['a', schedule(now + 5 * DAY)], // not due
  ['b', schedule(now - DAY)], // overdue
  ['c', schedule(now + 60_000)], // due in a minute: not yet
  ['d', schedule(now - 2 * DAY)], // most overdue
]);

describe('countCards', () => {
  it('splits cards into due, new and the rest', () => {
    expect(countCards(ids, states, now)).toEqual({ due: 2, new: 2, total: 6 });
  });
});

describe('buildQueue', () => {
  it('shows due cards earliest first, then new cards in content order', () => {
    expect(buildQueue({ cardIds: ids, states, now, mode: 'due', newLimit: 10 })).toEqual(['d', 'b', 'e', 'f']);
  });

  it('respects the daily new-card limit', () => {
    expect(buildQueue({ cardIds: ids, states, now, mode: 'due', newLimit: 1 })).toEqual(['d', 'b', 'e']);
    expect(buildQueue({ cardIds: ids, states, now, mode: 'due', newLimit: 0 })).toEqual(['d', 'b']);
  });

  it('keeps scheduled reviews intact when new content is added between existing cards', () => {
    // New units are slotted in by book order, so new cards can land before and between old ones.
    const withNewContent = ['x1', 'a', 'x2', 'b', 'c', 'x3', 'd', 'e', 'f'];
    const queue = buildQueue({ cardIds: withNewContent, states, now, mode: 'due', newLimit: 3 });
    // Due cards still come first, earliest first; new cards follow in book order, up to the limit.
    expect(queue).toEqual(['d', 'b', 'x1', 'x2', 'x3']);
    expect(countCards(withNewContent, states, now)).toEqual({ due: 2, new: 5, total: 9 });
    // Cards scheduled for later stay out of the session.
    expect(queue).not.toContain('a');
    expect(queue).not.toContain('c');
  });

  it('includes every card, shuffled, in "all" mode', () => {
    const queue = buildQueue({ cardIds: ids, states, now, mode: 'all', newLimit: 0, rng: createRng(1) });
    expect([...queue].sort()).toEqual(ids);
  });
});

describe('requeue', () => {
  it('re-inserts a card a few positions later without mutating the input', () => {
    const queue = ['a', 'b', 'c', 'd'];
    expect(requeue(queue, 0, 'a', 2)).toEqual(['a', 'b', 'c', 'a', 'd']);
    expect(queue).toEqual(['a', 'b', 'c', 'd']);
  });

  it('appends when the gap runs past the end', () => {
    expect(requeue(['a', 'b'], 1, 'b', 5)).toEqual(['a', 'b', 'b']);
  });
});

describe('isDue', () => {
  const tomorrow8 = new Date(2026, 11, 12, 8, 0).getTime();

  it('holds a card scheduled for tomorrow until 8:00 tomorrow, by the device clock', () => {
    const card = schedule(tomorrow8);
    expect(isDue(card, new Date(2026, 11, 11, 23, 59).getTime())).toBe(false);
    expect(isDue(card, new Date(2026, 11, 12, 0, 1).getTime())).toBe(false);
    expect(isDue(card, new Date(2026, 11, 12, 7, 59).getTime())).toBe(false);
    expect(isDue(card, tomorrow8)).toBe(true);
    expect(isDue(card, new Date(2026, 11, 14, 21, 0).getTime())).toBe(true);
  });

  it('lets a card still being learned come a few minutes early', () => {
    expect(isDue(learning(now + 10 * 60_000), now)).toBe(true);
    expect(isDue(learning(now + 3 * 60 * 60_000), now)).toBe(false);
    expect(isDue(schedule(now + 10 * 60_000), now)).toBe(false);
  });

  it('never treats an unseen card as due', () => {
    expect(isDue(undefined, now)).toBe(false);
  });
});

describe('comesBackInSession', () => {
  it('brings back only cards still being learned within the hour', () => {
    expect(comesBackInSession(learning(now + 60_000), now)).toBe(true);
    expect(comesBackInSession(learning(now + 2 * 60 * 60_000), now)).toBe(false);
    expect(comesBackInSession(schedule(now + DAY), now)).toBe(false);
  });
});

describe('nextDueTime', () => {
  it('finds the earliest scheduled card, ignoring new ones', () => {
    expect(nextDueTime(ids, states)).toBe(now - 2 * DAY);
    expect(nextDueTime(['e', 'f'], states)).toBeNull();
  });
});
