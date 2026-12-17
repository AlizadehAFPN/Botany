import { describe, expect, it } from '@jest/globals';

import { dayKey } from '@/lib/format';

import { buildField, plotLevel, weekdayIndex } from '../field';

// Thursday 17 December 2026, 15:30 local time.
const NOW = new Date(2026, 11, 17, 15, 30).getTime();

describe('plotLevel', () => {
  it('shades a day by its reviews', () => {
    expect(plotLevel(0, false)).toBe(0);
    expect(plotLevel(1, false)).toBe(1);
    expect(plotLevel(9, true)).toBe(1);
    expect(plotLevel(10, true)).toBe(2);
    expect(plotLevel(30, true)).toBe(3);
    expect(plotLevel(200, true)).toBe(4);
  });

  it('counts a day of reading or an exam as the lightest shade', () => {
    expect(plotLevel(0, true)).toBe(1);
  });
});

describe('weekdayIndex', () => {
  it('starts the week on Saturday', () => {
    expect(weekdayIndex(new Date(2026, 11, 12).getTime())).toBe(0); // Saturday
    expect(weekdayIndex(NOW)).toBe(5); // Thursday
    expect(weekdayIndex(new Date(2026, 11, 18).getTime())).toBe(6); // Friday
  });
});

describe('buildField', () => {
  const reviews = new Map([
    [dayKey(NOW), 12],
    ['2026-12-12', 3],
    ['2026-11-30', 70],
  ]);
  const active = new Set([...reviews.keys(), '2026-12-13']);
  const field = buildField(NOW, 4, reviews, active);

  it('lays out whole weeks, oldest first, Saturday to Friday', () => {
    expect(field).toHaveLength(4);
    expect(field.every((week) => week.length === 7)).toBe(true);
    expect(field[0][0].key).toBe('2026-11-21');
    expect(field[3][0].key).toBe('2026-12-12');
    expect(field[3][6].key).toBe('2026-12-18');
  });

  it('marks today and the days still to come', () => {
    const week = field[3];
    expect(week.filter((p) => p.today).map((p) => p.key)).toEqual(['2026-12-17']);
    expect(week.filter((p) => p.future).map((p) => p.key)).toEqual(['2026-12-18']);
    expect(field.slice(0, 3).flat().some((p) => p.future || p.today)).toBe(false);
  });

  it('shades each day', () => {
    const at = (key: string) => field.flat().find((p) => p.key === key);
    expect(at('2026-12-17')).toMatchObject({ reviews: 12, level: 2 });
    expect(at('2026-12-12')).toMatchObject({ reviews: 3, level: 1 });
    expect(at('2026-12-13')).toMatchObject({ reviews: 0, level: 1 });
    expect(at('2026-11-30')).toMatchObject({ reviews: 70, level: 4 });
    expect(at('2026-12-01')).toMatchObject({ reviews: 0, level: 0 });
  });
});
