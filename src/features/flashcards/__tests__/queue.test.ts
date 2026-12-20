import { describe, expect, it } from '@jest/globals';

import { createRng } from '@/lib/random';

import { buildQueue, comesBackInSession, countCards, isDue, newCardBudgets, newCardsForToday, nextDueTime, peekNewer, peekOlder, requeue } from '../queue';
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

describe('a new-card allowance per course', () => {
  // 'x…' cards belong to a course added later; the rest to the existing course.
  const courseOf = (id: string) => (id.startsWith('x') ? 'new-course' : 'old-course');

  it('gives each course its own allowance, so a new course never takes the old one\'s new cards', () => {
    const cardIds = ['x1', 'x2', 'x3', 'e', 'f']; // the new course even sorts first
    const newLimit = new Map([
      ['old-course', 2],
      ['new-course', 1],
    ]);
    expect(buildQueue({ cardIds, states, now, mode: 'due', newLimit, courseOf })).toEqual(['x1', 'e', 'f']);
  });

  it('behaves exactly like the single limit when there is one course', () => {
    for (const n of [0, 1, 2, 10]) {
      const perCourse = buildQueue({ cardIds: ids, states, now, mode: 'due', newLimit: new Map([['old-course', n]]), courseOf });
      expect(perCourse).toEqual(buildQueue({ cardIds: ids, states, now, mode: 'due', newLimit: n }));
    }
  });

  it('introduces no card of a course without an allowance, or of an unknown course', () => {
    const newLimit = new Map([['old-course', 5]]);
    expect(newCardsForToday({ cardIds: ['x1', 'e'], states, newLimit, courseOf })).toEqual(['e']);
    expect(newCardsForToday({ cardIds: ['e'], states, newLimit, courseOf: () => undefined })).toEqual([]);
  });

  it('subtracts only the cards each course introduced today', () => {
    const budgets = newCardBudgets(['old-course', 'new-course'], ['x1', 'x2', 'e', 'unknown-card'], 3, (id) =>
      id === 'unknown-card' ? undefined : courseOf(id),
    );
    expect(budgets).toEqual(
      new Map([
        ['old-course', 2],
        ['new-course', 1],
      ]),
    );
    expect(newCardBudgets(['old-course'], ['a', 'b', 'c', 'd'], 3, courseOf).get('old-course')).toBe(0);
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

describe('new cards wait for their chapter to be read', () => {
  const read = new Set(['f']);
  const allowNew = (id: string) => read.has(id);

  it('introduces only cards whose chapter is marked read', () => {
    expect(newCardsForToday({ cardIds: ids, states, newLimit: 10, allowNew })).toEqual(['f']);
  });

  it('keeps due cards of unread chapters in the review', () => {
    expect(buildQueue({ cardIds: ids, states, now, mode: 'due', newLimit: 10, allowNew })).toEqual(['d', 'b', 'f']);
  });

  it('leaves free practice alone', () => {
    expect(buildQueue({ cardIds: ids, states, now, mode: 'all', newLimit: 0, allowNew, rng: createRng(1) })).toHaveLength(ids.length);
  });
});

describe('a daily quota per course', () => {
  it('can differ by course and see how many came today', () => {
    const courseOf = (id: string) => (id.startsWith('p') ? 'plant' : 'chem');
    const quota = (course: string, used: number) => (course === 'plant' ? 30 + used : 100);
    const budgets = newCardBudgets(['plant', 'chem'], ['p1', 'p2', 'c1'], quota, courseOf);
    expect(budgets.get('plant')).toBe(30);
    expect(budgets.get('chem')).toBe(99);
  });
});

describe('looking back at answered cards', () => {
  it('steps from the present to the last answer, then towards the first', () => {
    expect(peekOlder(null, 3)).toBe(2);
    expect(peekOlder(2, 3)).toBe(1);
    expect(peekOlder(1, 3)).toBe(0);
    expect(peekOlder(0, 3)).toBe(0);
  });

  it('has nothing to look back at before the first answer', () => {
    expect(peekOlder(null, 0)).toBeNull();
    expect(peekNewer(null, 0)).toBeNull();
  });

  it('steps forward again, and from the last answer back to the present', () => {
    expect(peekNewer(0, 3)).toBe(1);
    expect(peekNewer(1, 3)).toBe(2);
    expect(peekNewer(2, 3)).toBeNull();
    expect(peekNewer(null, 3)).toBeNull();
  });
});
