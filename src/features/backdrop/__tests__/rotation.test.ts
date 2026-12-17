import { describe, expect, it } from '@jest/globals';

import { dayNumber, nextDayStart, photoForDay } from '../rotation';

const FIRST_DAY = dayNumber(new Date(2026, 0, 1, 12).getTime());

describe('dayNumber', () => {
  it('is the same all day and goes up by one at midnight', () => {
    const morning = new Date(2026, 11, 17, 0, 0, 1).getTime();
    const night = new Date(2026, 11, 17, 23, 59, 59).getTime();
    const tomorrow = new Date(2026, 11, 18, 0, 0, 1).getTime();
    expect(dayNumber(night)).toBe(dayNumber(morning));
    expect(dayNumber(tomorrow)).toBe(dayNumber(morning) + 1);
  });

  it('counts every calendar day once across a year', () => {
    const start = dayNumber(new Date(2026, 0, 1, 12).getTime());
    const end = dayNumber(new Date(2027, 0, 1, 12).getTime());
    expect(end - start).toBe(365);
  });
});

describe('nextDayStart', () => {
  it('is the coming midnight', () => {
    const next = new Date(nextDayStart(new Date(2026, 11, 31, 18, 30).getTime()));
    expect([next.getFullYear(), next.getMonth(), next.getDate(), next.getHours(), next.getMinutes()]).toEqual([2027, 0, 1, 0, 0]);
  });
});

describe('photoForDay', () => {
  it('gives the same photograph for the same day', () => {
    expect(photoForDay(FIRST_DAY + 40, 9)).toBe(photoForDay(FIRST_DAY + 40, 9));
  });

  it('never shows the same photograph two days in a row', () => {
    for (const count of [2, 3, 4, 9, 12]) {
      for (let day = FIRST_DAY; day < FIRST_DAY + 1500; day++) {
        expect(photoForDay(day + 1, count)).not.toBe(photoForDay(day, count));
      }
    }
  });

  it('shows every photograph once in each round', () => {
    const count = 9;
    const firstRound = Math.ceil(FIRST_DAY / count);
    for (let round = firstRound; round < firstRound + 120; round++) {
      const seen = Array.from({ length: count }, (_, place) => photoForDay(round * count + place, count));
      expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i));
    }
  });

  it('does not repeat the order from one round to the next', () => {
    const count = 9;
    const round = (n: number) => Array.from({ length: count }, (_, place) => photoForDay(n * count + place, count)).join(',');
    const firstRound = Math.ceil(FIRST_DAY / count);
    const orders = new Set(Array.from({ length: 40 }, (_, i) => round(firstRound + i)));
    expect(orders.size).toBeGreaterThan(35);
  });

  it('handles one photograph, and none', () => {
    expect(photoForDay(FIRST_DAY, 1)).toBe(0);
    expect(photoForDay(FIRST_DAY, 0)).toBe(0);
  });
});
