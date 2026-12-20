import { describe, expect, it } from '@jest/globals';

import type { Inline } from '@/catalog/types';

import { namesIn, soundsLike } from '../aliases';
import { markWords, questionKind, terms } from '../persian';

const line = (...runs: (string | [string])[]): Inline[] =>
  runs.map((r) => (typeof r === 'string' ? { text: r } : { text: r[0], bold: true }));

describe('namesIn', () => {
  it('reads a marked term with its English name and the Persian name beside it', () => {
    expect(namesIn(line(['نوکلئوپلاسم'], ' (شیرهٔ هسته، Nucleoplasm): ماده‌ای که هسته را پر می‌کند.'))).toEqual([
      ['نوکلئوپلاسم', 'Nucleoplasm', 'شیرهٔ هسته'],
    ]);
  });

  it('reads another book’s name for the same thing', () => {
    expect(namesIn(line('دیوارهٔ اولیه (در کتاب اصلی: دیوارهٔ نخستین) نازک است.'))).toEqual([['دیوارهٔ اولیه', 'دیوارهٔ نخستین']]);
  });

  it('reads «همان» right after the subject of the line', () => {
    expect(namesIn(line('تونوپلاست، همان غشای واکوئلی است.'))).toEqual([['تونوپلاست', 'غشای واکوئلی']]);
  });

  it('reads a word with the English word it is written for', () => {
    expect(namesIn(line('این ماده لیگنین (lignin) نام دارد.'))).toEqual([['لیگنین', 'lignin']]);
  });

  it('does not take a remark in brackets for a name', () => {
    expect(namesIn(line('جرم (گرم) هر ماده'))).toEqual([]);
    expect(namesIn(line('تغییر ظاهری (فیزیکی) است.'))).toEqual([]);
  });
});

describe('soundsLike', () => {
  it('tells a Persian word written for an English one', () => {
    expect(soundsLike('لیگنین', 'lignin')).toBe(true);
    expect(soundsLike('نوکلئوپلاسم', 'nucleoplasm')).toBe(true);
    expect(soundsLike('سلولز', 'lignin')).toBe(false);
  });
});

describe('persian words', () => {
  it('finds a word written with a half-space whether it is typed with a space or none', () => {
    // The notes' «آب‌دوست» stands for the whole word and for its two parts.
    expect(terms('آب‌دوست')).toEqual(expect.arrayContaining([...terms('آبدوست'), ...terms('آب دوست')]));
    expect(terms('نوکلئوپلاسم')).toEqual(terms('نوکلیوپلاسم'));
  });

  it('tells what a question asks for', () => {
    expect(questionKind('هسته چند غشا داره')).toBe('number');
    expect(questionKind('کروماتین چیست')).toBe('definition');
    expect(questionKind('کار کلروپلاست چیه')).toBe('function');
    expect(questionKind('نوکلئوپلاسم از چی ساخته شده')).toBe('composition');
    expect(questionKind('الکترون رو کی کشف کرد')).toBe('who');
  });

  it('marks the words a question matched, and a name as one mark', () => {
    expect(markWords('پوشش هسته دو غشا دارد', new Set(terms('هسته غشا')))).toEqual([
      { text: 'پوشش ', mark: false },
      { text: 'هسته', mark: true },
      { text: ' دو ', mark: false },
      { text: 'غشا', mark: true },
      { text: ' دارد', mark: false },
    ]);
    expect(markWords('غشای پلاسمایی نازک است', new Set(terms('غشای پلاسمایی')))).toEqual([
      { text: 'غشای پلاسمایی', mark: true },
      { text: ' نازک است', mark: false },
    ]);
  });
});
