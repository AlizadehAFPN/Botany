import { describe, expect, it } from '@jest/globals';

import { localDayAt } from '@/lib/format';

import {
  dueBeforeExam,
  examStartOf,
  finalReviewDays,
  MIN_NEW_PER_DAY,
  newCardsQuota,
  scheduleBeforeExam,
  statesBeforeExams,
} from '../deadline';
import type { CardSchedule } from '../scheduler';

// The plant course's exam: Monday 18 January 2027 (28 Dey 1405).
const exam = new Date(2027, 0, 18).getTime();
const now = new Date(2026, 11, 21, 10, 0).getTime();
const at8 = (y: number, m: number, d: number) => new Date(y, m - 1, d, 8, 0).getTime();

/** A card scheduled in days (FSRS review state). */
function review(due: number, lastReview: number = now): CardSchedule {
  return { due, reps: 3, lapses: 0, lastReview, scheduler: 'fsrs', data: { state: 2 } };
}

describe('examStartOf', () => {
  it('reads a local calendar day', () => {
    expect(examStartOf('2027-01-18')).toBe(exam);
  });

  it('is null without a valid date', () => {
    expect(examStartOf(undefined)).toBeNull();
    expect(examStartOf('')).toBeNull();
    expect(examStartOf('18/01/2027')).toBeNull();
  });
});

describe('finalReviewDays', () => {
  it('are the four mornings that end two days before the exam', () => {
    expect(finalReviewDays(exam)).toEqual([at8(2027, 1, 13), at8(2027, 1, 14), at8(2027, 1, 15), at8(2027, 1, 16)]);
  });
});

describe('dueBeforeExam', () => {
  const days = finalReviewDays(exam);

  it('keeps a date before the final review days', () => {
    expect(dueBeforeExam('a', review(at8(2027, 1, 5)), exam, now)).toBe(at8(2027, 1, 5));
  });

  it('keeps a date inside the final review days', () => {
    expect(dueBeforeExam('a', review(days[2]), exam, now)).toBe(days[2]);
  });

  it('moves a date after them onto one of them', () => {
    const due = dueBeforeExam('a', review(at8(2027, 2, 1)), exam, now);
    expect(days).toContain(due);
  });

  it('moves the exam day itself and the day before it too', () => {
    expect(days).toContain(dueBeforeExam('a', review(at8(2027, 1, 17)), exam, now));
    expect(days).toContain(dueBeforeExam('a', review(at8(2027, 1, 18)), exam, now));
  });

  it('spreads cards over the final review days', () => {
    const picked = new Set(Array.from({ length: 200 }, (_, i) => dueBeforeExam(`card-${i}`, review(at8(2027, 3, 1)), exam, now)));
    expect(picked.size).toBe(4);
  });

  it('gives the same card the same day', () => {
    const a = dueBeforeExam('c-27jyrw', review(at8(2027, 2, 1)), exam, now);
    expect(dueBeforeExam('c-27jyrw', review(at8(2027, 3, 9)), exam, now)).toBe(a);
  });

  it('leaves a card alone once its final review is done', () => {
    const late = at8(2027, 2, 20);
    expect(dueBeforeExam('a', review(late, days[0] + 3_600_000), exam, days[0] + 3_600_000)).toBe(late);
  });

  it('changes nothing without an exam, or once the exam has started', () => {
    const late = at8(2027, 2, 20);
    expect(dueBeforeExam('a', review(late), null, now)).toBe(late);
    expect(dueBeforeExam('a', review(late), exam, exam + 3_600_000)).toBe(late);
  });

  it('never moves a card still being learned', () => {
    const learning: CardSchedule = { ...review(at8(2027, 2, 1)), data: { state: 1 } };
    expect(dueBeforeExam('a', learning, exam, now)).toBe(learning.due);
  });

  it('uses only days from `earliest` on', () => {
    const answered = days[0] - 3_600_000; // 7:00 on the first final review day
    const due = dueBeforeExam('a', review(at8(2027, 2, 1), answered), exam, answered, localDayAt(answered, 1));
    expect(days.slice(1)).toContain(due);
  });

  it('keeps a card due when its final review day has passed unanswered', () => {
    const dayBeforeExam = at8(2027, 1, 17) + 3_600_000;
    const due = dueBeforeExam('a', review(at8(2027, 2, 1), now), exam, dayBeforeExam);
    expect(due).toBeLessThanOrEqual(dayBeforeExam);
  });
});

describe('scheduleBeforeExam', () => {
  it('schedules a just-answered card no earlier than tomorrow', () => {
    const answered = finalReviewDays(exam)[0] - 3_600_000;
    const next = scheduleBeforeExam('x', review(at8(2027, 3, 1), answered), exam, answered);
    expect(next.due).toBeGreaterThanOrEqual(localDayAt(answered, 1));
  });

  it('returns the same schedule when nothing moves', () => {
    const s = review(at8(2027, 1, 2));
    expect(scheduleBeforeExam('x', s, exam, now)).toBe(s);
  });
});

describe('statesBeforeExams', () => {
  it('moves only the cards of a course with an exam', () => {
    const late = at8(2027, 3, 1);
    const states = new Map([
      ['plant', review(late)],
      ['chem', review(late)],
    ]);
    const out = statesBeforeExams(states, (id) => (id === 'plant' ? exam : null), now);
    expect(finalReviewDays(exam)).toContain(out.get('plant')!.due);
    expect(out.get('chem')).toBe(states.get('chem'));
  });
});

describe('newCardsQuota', () => {
  it('spreads the waiting cards over the days until a week before the exam', () => {
    // 21 Dec → 11 Jan: 21 days to introduce in.
    expect(newCardsQuota(21 * 40, exam, now, 100)).toBe(40);
  });

  it('lets in at least the minimum, so a chapter just read starts at once', () => {
    expect(newCardsQuota(10, exam, now, 100)).toBe(MIN_NEW_PER_DAY);
  });

  it('never goes over the daily setting', () => {
    expect(newCardsQuota(5000, exam, now, 60)).toBe(60);
    expect(newCardsQuota(10, exam, now, 20)).toBe(20);
  });

  it('falls back to the daily setting in the last week and after the exam', () => {
    expect(newCardsQuota(500, exam, new Date(2027, 0, 14, 10).getTime(), 100)).toBe(100);
    expect(newCardsQuota(500, exam, new Date(2027, 0, 20, 10).getTime(), 100)).toBe(100);
  });
});
