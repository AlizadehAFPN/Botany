import { describe, expect, it } from '@jest/globals';

import { calendarDaysBetween } from '@/lib/format';

import { createFsrsScheduler, RATINGS, scheduler, type CardSchedule } from '../scheduler';

const now = new Date(2026, 2, 21, 10, 0).getTime();
const DAY = 86_400_000;

describe('scheduler (FSRS)', () => {
  it('schedules a new card into the future for every rating', () => {
    for (const rating of RATINGS) {
      const next = scheduler.review(null, rating, now);
      expect(next.due).toBeGreaterThan(now);
      expect(next.reps).toBe(1);
      expect(next.lastReview).toBe(now);
      expect(next.scheduler).toBe(scheduler.id);
    }
  });

  it('keeps a failed new card in short-term learning', () => {
    const again = scheduler.review(null, 1, now);
    expect(scheduler.isLearning(again)).toBe(true);
    expect(again.due - now).toBeLessThan(DAY);
  });

  it('previews later due dates for easier ratings', () => {
    const preview = scheduler.preview(null, now);
    expect(preview[1].due).toBeLessThanOrEqual(preview[2].due);
    expect(preview[2].due).toBeLessThanOrEqual(preview[3].due);
    expect(preview[3].due).toBeLessThan(preview[4].due);
  });

  it('grows the interval when a card keeps being remembered', () => {
    let state = scheduler.review(null, 3, now);
    let at = now;
    const intervals: number[] = [];
    for (let i = 0; i < 4; i++) {
      at = state.due;
      const next = scheduler.review(state, 3, at);
      intervals.push(next.due - at);
      state = next;
    }
    expect(intervals[3]).toBeGreaterThan(intervals[1]);
    expect(state.reps).toBe(5);
  });

  it('counts a lapse when a learned card is forgotten', () => {
    let state = scheduler.review(null, 4, now);
    state = scheduler.review(state, 3, state.due);
    const lapsed = scheduler.review(state, 1, state.due);
    expect(lapsed.lapses).toBe(1);
    expect(scheduler.isLearning(lapsed)).toBe(true);
  });

  it('starts fresh from a schedule written by another algorithm', () => {
    const foreign = { due: now, reps: 9, lapses: 2, lastReview: now - DAY, scheduler: 'sm2', data: {} };
    expect(scheduler.review(foreign, 3, now).reps).toBe(1);
  });
});

/** Rates a card "good" until it leaves short-term learning (a 1+ day interval). */
function graduate(at: number): { state: CardSchedule; at: number } {
  let state = scheduler.review(null, 3, at);
  while (scheduler.isLearning(state)) {
    at = state.due;
    state = scheduler.review(state, 3, at);
  }
  return { state, at };
}

describe('scheduled days follow the device clock', () => {
  it('makes a card scheduled for tomorrow due at 8:00 tomorrow, not 24 hours later', () => {
    const { state, at } = graduate(new Date(2026, 11, 11, 15, 24).getTime());
    const due = new Date(state.due);
    expect(calendarDaysBetween(at, state.due)).toBeGreaterThanOrEqual(1);
    expect(due.getHours()).toBe(8);
    expect(due.getMinutes()).toBe(0);
  });

  it('counts a late-night review as that calendar day', () => {
    const lateNight = new Date(2026, 11, 11, 23, 50).getTime();
    const { state } = graduate(lateNight);
    // Graduated within minutes, so the card belongs to Dec 12 or later, at 8:00 — never before.
    expect(state.due).toBeGreaterThanOrEqual(new Date(2026, 11, 12, 8, 0).getTime());
    expect(new Date(state.due).getHours()).toBe(8);
  });

  it('keeps the interval in whole days when reviewed on time', () => {
    let { state } = graduate(new Date(2026, 11, 11, 9, 0).getTime());
    for (let i = 0; i < 4; i++) {
      // The user opens the app at 20:00 on the due day.
      const at = new Date(state.due).setHours(20, 0, 0, 0);
      const next = scheduler.review(state, 3, at);
      const days = calendarDaysBetween(at, next.due);
      expect(days).toBeGreaterThanOrEqual(1);
      expect(next.due).toBe(new Date(new Date(at).setHours(8, 0, 0, 0)).setDate(new Date(at).getDate() + days));
      state = next;
    }
  });

  it('keeps short learning steps in minutes', () => {
    const at = new Date(2026, 11, 11, 15, 24).getTime();
    const again = scheduler.review(null, 1, at);
    expect(again.due - at).toBeLessThan(15 * 60_000);
  });

  it('previews the same schedule that rating then gives', () => {
    const at = new Date(2026, 11, 11, 15, 24).getTime();
    const preview = scheduler.preview(null, at);
    for (const rating of RATINGS) {
      expect(preview[rating].due).toBe(scheduler.review(null, rating, at).due);
    }
  });
});

describe('retrievability', () => {
  it('is unknown for a schedule written by another algorithm', () => {
    const foreign = { due: now, reps: 3, lapses: 0, lastReview: now - DAY, scheduler: 'sm2', data: {} };
    expect(scheduler.retrievability(foreign, now)).toBeNull();
  });

  it('is full on the day of the review and falls day by day', () => {
    const { state, at } = graduate(new Date(2026, 11, 11, 9, 0).getTime());
    const sameDay = scheduler.retrievability(state, new Date(at).setHours(22, 0, 0, 0))!;
    expect(sameDay).toBeCloseTo(1, 5);
    let previous = sameDay;
    for (let days = 1; days <= 30; days += 5) {
      const r = scheduler.retrievability(state, at + days * DAY)!;
      expect(r).toBeLessThan(previous);
      expect(r).toBeGreaterThan(0);
      previous = r;
    }
  });

  it('is near the recall target on the day a card falls due', () => {
    let { state } = graduate(new Date(2026, 11, 11, 9, 0).getTime());
    for (let i = 0; i < 5; i++) {
      const r = scheduler.retrievability(state, state.due)!;
      // Intervals are whole days with a little random spread, so only about 90%.
      expect(r).toBeGreaterThan(0.8);
      expect(r).toBeLessThan(0.97);
      state = scheduler.review(state, 3, state.due);
    }
  });
});

describe('recall target', () => {
  it('schedules sooner for a higher target', () => {
    const relaxed = createFsrsScheduler({ retention: 0.8 });
    const strict = createFsrsScheduler({ retention: 0.95 });
    const { state, at } = graduate(new Date(2026, 11, 11, 9, 0).getTime());
    const reviewAt = state.due;
    expect(at).toBeLessThan(reviewAt);
    expect(strict.review(state, 3, reviewAt).due).toBeLessThan(relaxed.review(state, 3, reviewAt).due);
  });

  it('falls back to the default for a target that is not a number', () => {
    const broken = createFsrsScheduler({ retention: Number.NaN });
    const next = broken.review(null, 3, now);
    expect(next.due).toBeGreaterThan(now);
  });
});
