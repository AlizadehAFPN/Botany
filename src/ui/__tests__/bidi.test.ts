import { describe, expect, it } from '@jest/globals';

import { detectDirection, keepTermsTogether } from '../bidi';

describe('detectDirection', () => {
  it('reads a Persian sentence right-to-left even when it starts with an English term', () => {
    expect(detectDirection('DNA هسته همراه با هیستون (که با هم ارتباط نزدیک دارند)')).toBe('rtl');
    expect(detectDirection('TEM: میکروسکوپ الکترونی گذاره')).toBe('rtl');
  });

  it('keeps Persian text with English terms inside right-to-left', () => {
    expect(detectDirection('از کلمهٔ Cella به معنی «فضای میان‌تهی»')).toBe('rtl');
  });

  it('does not count an English glossary term in parentheses', () => {
    expect(detectDirection('فضاهای بین‌سلولی (intercellular space)')).toBe('rtl');
    expect(detectDirection('چوب‌پنبه‌ای شدن (suberification)')).toBe('rtl');
    expect(detectDirection('(intercellular space)')).toBe('ltr');
  });

  it('reads English text left-to-right, even with a Persian word in it', () => {
    expect(detectDirection('C5H10O5')).toBe('ltr');
    expect(detectDirection('Allium cepa (پیاز)')).toBe('ltr');
  });

  it('breaks a tie by the first letter', () => {
    expect(detectDirection('ab سل', 'rtl')).toBe('ltr');
    expect(detectDirection('سل ab', 'ltr')).toBe('rtl');
  });

  it('falls back when there are no letters', () => {
    expect(detectDirection('1-2 (3)', 'rtl')).toBe('rtl');
    expect(detectDirection('', 'ltr')).toBe('ltr');
  });
});

describe('keepTermsTogether', () => {
  it('joins the words of an English term in parentheses', () => {
    expect(keepTermsTogether('غشای پلاسمایی (plasma membrane) یا پلاسمالما')).toBe(
      'غشای پلاسمایی (plasma\u00A0membrane) یا پلاسمالما',
    );
  });

  it('leaves Persian text in parentheses and other spaces alone', () => {
    const text = 'دیواره (به تعبیر کتاب «قشر اولیهٔ سلول») ساخته می‌شود';
    expect(keepTermsTogether(text)).toBe(text);
  });
});
