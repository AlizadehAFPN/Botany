import { describe, expect, it } from '@jest/globals';

import { scheduler, type CardSchedule } from '@/features/flashcards/scheduler';

import { MIN_WEAKNESS, UNSEEN_WEAKNESS, weakness } from '../weakness';

const DAY = 86_400_000;
const start = new Date(2026, 11, 1, 9, 0).getTime();

function learned(): CardSchedule {
  let state = scheduler.review(null, 3, start);
  while (scheduler.isLearning(state)) state = scheduler.review(state, 3, state.due);
  return state;
}

describe('weakness', () => {
  it('gives a question never seen anywhere a small weight, above a well-known one', () => {
    expect(weakness({ now: start })).toBe(UNSEEN_WEAKNESS);
    expect(UNSEEN_WEAKNESS).toBeGreaterThan(MIN_WEAKNESS);
  });

  it('follows how likely a reviewed card is to be forgotten', () => {
    const card = learned();
    const soon = weakness({ schedule: card, now: start + DAY });
    const late = weakness({ schedule: card, now: start + 90 * DAY });
    expect(late).toBeGreaterThan(soon);
    expect(late).toBeCloseTo(1 - scheduler.retrievability(card, start + 90 * DAY)!, 10);
  });

  it('never drops below the minimum, so known questions still come up', () => {
    const card = learned();
    expect(weakness({ schedule: card, now: start })).toBe(MIN_WEAKNESS);
    expect(weakness({ history: { attempts: 50, misses: 0 }, now: start })).toBe(MIN_WEAKNESS);
  });

  it('judges other questions by their past answers', () => {
    const wrongOnce = weakness({ history: { attempts: 1, misses: 1 }, now: start });
    const rightOnce = weakness({ history: { attempts: 1, misses: 0 }, now: start });
    expect(wrongOnce).toBeCloseTo(0.65, 10);
    expect(rightOnce).toBeCloseTo(0.15, 10);
  });

  it('lets an exam mistake raise a well-known card, but a right answer never does', () => {
    const card = learned();
    const now = start + DAY;
    const base = weakness({ schedule: card, now });
    expect(weakness({ schedule: card, history: { attempts: 1, misses: 1 }, now })).toBeCloseTo(0.65, 10);
    expect(weakness({ schedule: card, history: { attempts: 1, misses: 0 }, now })).toBe(base);
  });
});
