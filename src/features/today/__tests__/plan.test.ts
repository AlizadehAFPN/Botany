import { describe, expect, it } from '@jest/globals';

import { byExam, dayPlan, nearestExam, reviewMinutes } from '../plan';

const DAY = 86_400_000;
const now = new Date(2026, 11, 21, 10, 0).getTime();
const at = (days: number) => new Date(2026, 11, 21 + days, 8, 0).getTime();

describe('dayPlan', () => {
  it('starts with the reviews and keeps reading for after', () => {
    const plan = dayPlan({ waiting: 30, reviewed: 0, hasReading: true, readToday: 0 });
    expect(plan.steps).toEqual([
      { kind: 'review', state: 'now' },
      { kind: 'read', state: 'later' },
    ]);
    expect(plan).toMatchObject({ current: 'review', position: 1, total: 2, progress: 0, finished: false });
  });

  it('counts reviewed cards one by one towards the day', () => {
    const plan = dayPlan({ waiting: 10, reviewed: 30, hasReading: true, readToday: 0 });
    expect(plan.progress).toBeCloseTo(0.375);
    expect(plan.current).toBe('review');
  });

  it('moves on to reading once the reviews are done', () => {
    const plan = dayPlan({ waiting: 0, reviewed: 40, hasReading: true, readToday: 0 });
    expect(plan.steps).toEqual([
      { kind: 'review', state: 'done' },
      { kind: 'read', state: 'now' },
    ]);
    expect(plan).toMatchObject({ current: 'read', position: 2, total: 2, progress: 0.5, finished: false });
  });

  it('makes reading the only step while no card waits and none was reviewed', () => {
    const plan = dayPlan({ waiting: 0, reviewed: 0, hasReading: true, readToday: 0 });
    expect(plan.steps[0]).toEqual({ kind: 'review', state: 'idle' });
    expect(plan).toMatchObject({ current: 'read', position: 1, total: 1, finished: false });
  });

  it('is finished after the reviews and one chapter, and still offers another chapter', () => {
    const plan = dayPlan({ waiting: 0, reviewed: 40, hasReading: true, readToday: 1 });
    expect(plan.steps[1]).toEqual({ kind: 'read', state: 'extra' });
    expect(plan).toMatchObject({ current: null, position: 2, total: 2, progress: 1, finished: true });
  });

  it('goes back to the reviews when a read chapter brings new cards', () => {
    const plan = dayPlan({ waiting: 12, reviewed: 40, hasReading: true, readToday: 1 });
    expect(plan.steps).toEqual([
      { kind: 'review', state: 'now' },
      { kind: 'read', state: 'extra' },
    ]);
    expect(plan.finished).toBe(false);
    expect(plan.position).toBe(2);
  });

  it('is finished with the reviews alone when every chapter is read', () => {
    const plan = dayPlan({ waiting: 0, reviewed: 5, hasReading: false, readToday: 0 });
    expect(plan).toMatchObject({ current: null, total: 1, progress: 1, finished: true });
  });

  it('is neither finished nor waiting when there is nothing at all', () => {
    const plan = dayPlan({ waiting: 0, reviewed: 0, hasReading: false, readToday: 0 });
    expect(plan).toMatchObject({ current: null, total: 0, progress: 0, finished: false });
  });
});

describe('nearestExam', () => {
  const starts = new Map([
    ['a', at(28)],
    ['b', at(9)],
    ['gone', at(-3)],
    ['elsewhere', at(1)],
  ]);

  it('picks the exam that comes first among the courses here', () => {
    expect(nearestExam(['a', 'b', 'gone'], starts, now)).toEqual({ courseId: 'b', days: 9 });
  });

  it('counts the exam day itself as zero days and skips past exams', () => {
    expect(nearestExam(['gone'], starts, now)).toBeNull();
    expect(nearestExam(['a'], new Map([['a', now + 3_600_000]]), now)).toEqual({ courseId: 'a', days: 0 });
  });

  it('is null without any date', () => {
    expect(nearestExam(['a'], new Map(), now)).toBeNull();
  });
});

describe('byExam', () => {
  it('puts the soonest exam first and leaves the rest in their order', () => {
    const courses = [{ id: 'x' }, { id: 'a' }, { id: 'gone' }, { id: 'b' }];
    const starts = new Map([
      ['a', now + 28 * DAY],
      ['b', now + 9 * DAY],
      ['gone', now - 3 * DAY],
    ]);
    expect(byExam(courses, starts, now).map((c) => c.id)).toEqual(['b', 'a', 'x', 'gone']);
  });
});

describe('reviewMinutes', () => {
  it('never says zero minutes for some cards', () => {
    expect(reviewMinutes(0)).toBe(0);
    expect(reviewMinutes(1)).toBe(1);
    expect(reviewMinutes(42)).toBe(11);
  });
});
