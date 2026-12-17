import { describe, expect, it } from '@jest/globals';

import { nextDueText, nextReviewLabel } from '../labels';
import type { CardSchedule } from '../scheduler';

const now = new Date(2026, 11, 11, 15, 24).getTime();

function at(due: number, state: number): CardSchedule {
  return { due, reps: 1, lapses: 0, lastReview: now, scheduler: 'fsrs', data: { state } };
}

describe('nextReviewLabel', () => {
  it('says the card comes back in this session while it is still being learned', () => {
    expect(nextReviewLabel(at(now + 10 * 60_000, 1), now)).toBe('همین جلسه');
  });

  it('says "tomorrow" for 8:00 the next day, and whole days after that', () => {
    expect(nextReviewLabel(at(new Date(2026, 11, 12, 8, 0).getTime(), 2), now)).toBe('فردا');
    expect(nextReviewLabel(at(new Date(2026, 11, 14, 8, 0).getTime(), 2), now)).toBe('۳ روز');
  });
});

describe('nextDueText', () => {
  it('names the day and the hour the next review opens', () => {
    expect(nextDueText(new Date(2026, 11, 12, 8, 0).getTime(), now)).toBe('فردا، ساعت ۸:۰۰');
    expect(nextDueText(new Date(2026, 11, 14, 8, 0).getTime(), now)).toBe('۳ روز دیگر، ساعت ۸:۰۰');
  });
});
