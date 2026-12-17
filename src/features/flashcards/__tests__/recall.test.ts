import { describe, expect, it } from '@jest/globals';

import { recallEstimate } from '../recall';
import { scheduler, type CardSchedule } from '../scheduler';

const DAY = 86_400_000;
const start = new Date(2026, 11, 1, 9, 0).getTime();

/** A card answered "good" until it is scheduled in days. */
function learned(): CardSchedule {
  let state = scheduler.review(null, 3, start);
  let at = start;
  while (scheduler.isLearning(state)) {
    at = state.due;
    state = scheduler.review(state, 3, at);
  }
  return state;
}

describe('recallEstimate', () => {
  it('knows nothing before any review', () => {
    const estimate = recallEstimate(['a', 'b'], new Map(), start);
    expect(estimate).toEqual({ seen: 0, total: 2, seenAverage: null, overall: 0 });
  });

  it('averages seen cards and counts unseen ones as not known overall', () => {
    const card = learned();
    const states = new Map([['a', card]]);
    const later = start + 10 * DAY;
    const r = scheduler.retrievability(card, later)!;
    const estimate = recallEstimate(['a', 'b', 'c', 'd'], states, later);
    expect(estimate.seen).toBe(1);
    expect(estimate.seenAverage).toBeCloseTo(r, 10);
    expect(estimate.overall).toBeCloseTo(r / 4, 10);
  });

  it('falls as time passes without reviews', () => {
    const states = new Map([['a', learned()]]);
    const soon = recallEstimate(['a'], states, start + 2 * DAY).seenAverage!;
    const late = recallEstimate(['a'], states, start + 60 * DAY).seenAverage!;
    expect(late).toBeLessThan(soon);
  });

  it('leaves out schedules written by another algorithm', () => {
    const foreign: CardSchedule = { due: start, reps: 2, lapses: 0, lastReview: start, scheduler: 'sm2', data: {} };
    expect(recallEstimate(['a'], new Map([['a', foreign]]), start).seen).toBe(0);
  });
});
