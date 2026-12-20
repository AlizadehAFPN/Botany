import { describe, expect, test } from '@jest/globals';

import { allowanceReturnsAt, cleanAnswer, clockTime, closeOpenMarks, isBusy, turnsFor, type Exchange } from '../text';

const exchange = (question: string, answer: string, status: Exchange['status']): Exchange => ({ id: question, question, answer, status });

describe('turnsFor', () => {
  test('sends answered exchanges, then the new question; leaves out failed and unanswered ones', () => {
    const turns = turnsFor(
      [
        exchange('یک', 'جواب یک', 'done'),
        exchange('دو', '', 'failed'),
        exchange('سه', 'نیمهٔ جواب', 'stopped'),
        exchange('چهار', 'بخشی', 'failed'),
      ],
      'پنج',
    );
    expect(turns).toEqual([
      { role: 'user', content: 'یک' },
      { role: 'assistant', content: 'جواب یک' },
      { role: 'user', content: 'سه' },
      { role: 'assistant', content: 'نیمهٔ جواب' },
      { role: 'user', content: 'پنج' },
    ]);
  });

  test('keeps only the last five exchanges and caps what is long', () => {
    const many = Array.from({ length: 8 }, (_, i) => exchange(`q${i}`, 'x'.repeat(7_000), 'done'));
    const turns = turnsFor(many, 'y'.repeat(2_500));
    expect(turns).toHaveLength(11);
    expect(turns[0]).toEqual({ role: 'user', content: 'q3' });
    expect(turns[1].content).toHaveLength(6_000);
    expect(turns.at(-1)?.content).toHaveLength(2_000);
  });
});

test('isBusy: only while the answer is on its way', () => {
  expect(isBusy(exchange('a', '', 'waiting'))).toBe(true);
  expect(isBusy(exchange('a', 'b', 'writing'))).toBe(true);
  expect(isBusy(exchange('a', 'b', 'done'))).toBe(false);
  expect(isBusy(undefined)).toBe(false);
});

test('cleanAnswer: Persian letters, no LaTeX dollars, no HTML breaks or images', () => {
  expect(cleanAnswer('كلر و يون')).toBe('کلر و یون');
  expect(cleanAnswer('جرم $^{37}Cl$ و $$A = Z + N$$')).toBe('جرم ^{37}Cl و A = Z + N');
  expect(cleanAnswer('یک<br>دو<br/>سه')).toBe('یک دو سه');
  expect(cleanAnswer('![سلول پیاز](x.png)')).toBe('سلول پیاز');
  // A lone dollar sign (a price, say) stays.
  expect(cleanAnswer('۵ $ قیمت')).toBe('۵ $ قیمت');
});

test('the free allowance comes back at the next midnight UTC', () => {
  const at = allowanceReturnsAt(new Date(Date.UTC(2026, 11, 20, 18, 45)));
  expect(at.toISOString()).toBe('2026-12-21T00:00:00.000Z');
  expect(allowanceReturnsAt(new Date(Date.UTC(2026, 11, 31, 23, 59))).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  expect(clockTime(new Date(2026, 0, 1, 3, 5))).toBe('03:05');
});

test('closeOpenMarks: an answer cut off mid-bold or mid-code shows closed', () => {
  expect(closeOpenMarks('شمارهٔ ۷ **آهنر')).toBe('شمارهٔ ۷ **آهنر**');
  expect(closeOpenMarks('**آهنربا** است')).toBe('**آهنربا** است');
  expect(closeOpenMarks('فرمول `q/m')).toBe('فرمول `q/m`');
  expect(closeOpenMarks('یک **')).toBe('یک');
});
