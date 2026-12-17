import { describe, expect, it } from '@jest/globals';

import {
  calendarDaysBetween,
  dayKey,
  endOfDay,
  faClock,
  faDigits,
  faInterval,
  faPercent,
  localDayAt,
  startOfDay,
  streakFromDays,
} from '../format';

describe('faDigits', () => {
  it('converts ASCII digits and the decimal point', () => {
    expect(faDigits(1405)).toBe('۱۴۰۵');
    expect(faDigits('2.5')).toBe('۲٫۵');
    expect(faDigits('a1-b2')).toBe('a۱-b۲');
  });
});

describe('faPercent / faClock / faInterval', () => {
  it('formats percentages', () => {
    expect(faPercent(0.875)).toBe('۸۸٪');
    expect(faPercent(1)).toBe('۱۰۰٪');
  });

  it('formats timers as mm:ss', () => {
    expect(faClock(65_000)).toBe('۰۱:۰۵');
    expect(faClock(-5)).toBe('۰۰:۰۰');
  });

  it('picks a sensible unit for intervals', () => {
    expect(faInterval(30_000)).toBe('کمتر از ۱ دقیقه');
    expect(faInterval(10 * 60_000)).toBe('۱۰ دقیقه');
    expect(faInterval(3 * 86_400_000)).toBe('۳ روز');
  });
});

describe('day helpers', () => {
  const noon = new Date(2026, 2, 21, 12, 0).getTime();

  it('bounds a local calendar day', () => {
    expect(new Date(startOfDay(noon)).getHours()).toBe(0);
    const end = new Date(endOfDay(noon));
    expect([end.getHours(), end.getMinutes(), end.getDate()]).toEqual([23, 59, 21]);
    expect(dayKey(noon)).toBe('2026-03-21');
  });
});

describe('streakFromDays', () => {
  const today = new Date(2026, 2, 21, 9, 0).getTime();

  it('counts consecutive days ending today', () => {
    expect(streakFromDays(['2026-03-19', '2026-03-20', '2026-03-21'], today)).toBe(3);
  });

  it('still counts a streak ending yesterday (nothing done yet today)', () => {
    expect(streakFromDays(['2026-03-19', '2026-03-20'], today)).toBe(2);
  });

  it('stops at a gap', () => {
    expect(streakFromDays(['2026-03-17', '2026-03-19', '2026-03-21'], today)).toBe(1);
    expect(streakFromDays([], today)).toBe(0);
  });

  it('crosses month boundaries', () => {
    const april1 = new Date(2026, 3, 1, 9, 0).getTime();
    expect(streakFromDays(['2026-03-30', '2026-03-31', '2026-04-01'], april1)).toBe(3);
  });
});

describe('localDayAt / calendarDaysBetween', () => {
  it('lands on 8:00 of the calendar day N days later, whatever the time of the review', () => {
    expect(localDayAt(new Date(2026, 11, 11, 15, 24).getTime(), 1)).toBe(new Date(2026, 11, 12, 8, 0).getTime());
    expect(localDayAt(new Date(2026, 11, 11, 23, 59).getTime(), 1)).toBe(new Date(2026, 11, 12, 8, 0).getTime());
    expect(localDayAt(new Date(2026, 11, 12, 0, 5).getTime(), 1)).toBe(new Date(2026, 11, 13, 8, 0).getTime());
    expect(localDayAt(new Date(2026, 11, 30, 10, 0).getTime(), 3)).toBe(new Date(2027, 0, 2, 8, 0).getTime());
  });

  it('counts calendar days, not 24-hour blocks', () => {
    const lateNight = new Date(2026, 11, 11, 23, 50).getTime();
    expect(calendarDaysBetween(lateNight, new Date(2026, 11, 12, 0, 10).getTime())).toBe(1);
    expect(calendarDaysBetween(lateNight, new Date(2026, 11, 11, 0, 0).getTime())).toBe(0);
    expect(calendarDaysBetween(lateNight, new Date(2026, 11, 14, 8, 0).getTime())).toBe(3);
  });
});
