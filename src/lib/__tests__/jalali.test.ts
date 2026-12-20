import { describe, expect, it } from '@jest/globals';

import { dayKeyOfJalali, isJalaliLeapYear, jalaliMonthLength, jalaliOfDayKey, toGregorian, toJalali } from '../jalali';

describe('jalali', () => {
  it('converts known dates both ways', () => {
    expect(toJalali(2027, 1, 18)).toEqual({ jy: 1405, jm: 10, jd: 28 });
    expect(toJalali(2026, 12, 22)).toEqual({ jy: 1405, jm: 10, jd: 1 });
    expect(toJalali(2025, 3, 21)).toEqual({ jy: 1404, jm: 1, jd: 1 });
    expect(toGregorian({ jy: 1405, jm: 10, jd: 28 })).toEqual({ gy: 2027, gm: 1, gd: 18 });
  });

  it('round-trips every day for decades', () => {
    for (let t = Date.UTC(2000, 0, 1); t < Date.UTC(2040, 0, 1); t += 86_400_000) {
      const d = new Date(t);
      const g = { gy: d.getUTCFullYear(), gm: d.getUTCMonth() + 1, gd: d.getUTCDate() };
      expect(toGregorian(toJalali(g.gy, g.gm, g.gd))).toEqual(g);
    }
  });

  it('knows month lengths and leap years', () => {
    expect(jalaliMonthLength(1405, 1)).toBe(31);
    expect(jalaliMonthLength(1405, 7)).toBe(30);
    expect(isJalaliLeapYear(1403)).toBe(true);
    expect(jalaliMonthLength(1403, 12)).toBe(30);
    expect(jalaliMonthLength(1404, 12)).toBe(29);
  });

  it('reads and writes local day keys', () => {
    expect(jalaliOfDayKey('2027-01-18')).toEqual({ jy: 1405, jm: 10, jd: 28 });
    expect(dayKeyOfJalali({ jy: 1405, jm: 10, jd: 28 })).toBe('2027-01-18');
  });
});
