import { describe, expect, it } from '@jest/globals';

import { seedCatalog } from '@/features/content/seed';

import { buildAnswerIndex, findAnswers, type PassageAnswer } from '../answers';
import { encodeTarget, lineText } from '../passages';
import { fold } from '../search';

const P = 'plant-anatomy-physiology.';
const C = 'chemistry.';

const index = buildAnswerIndex(seedCatalog());

const where = (answer: PassageAnswer | undefined) =>
  answer ? `${answer.passage.chapterId}#${encodeTarget(answer.passage.target)}` : 'none';
const textOf = (answer: PassageAnswer) =>
  fold([answer.passage.title ?? '', ...answer.passage.lines.map(lineText)].join(' ')).replace(/\s+/g, '');

/** Whether one of the first answers is in one of the chapters and says the words. */
function answers(question: string, chapters: string[], says: string, within = 3): boolean {
  const wanted = fold(says).replace(/\s+/g, '');
  return findAnswers(index, question)
    .passages.slice(0, within)
    .some((answer) => chapters.includes(answer.passage.chapterId) && textOf(answer).includes(wanted));
}

describe('findAnswers', () => {
  it('answers a question in everyday words with the line of the notes that says it', () => {
    // The books now have many lines about the membrane of the nucleus, and one of them can score a hair above the line that says «two membranes»; that line only has to be among the first three.
    const says = findAnswers(index, 'هسته چند غشا داره')
      .passages.slice(0, 3)
      .find((answer) => answer.passage.chapterId === P + 'nucleus' && lineText(answer.passage.lines[answer.line]).includes('دو غشا'));
    expect(says).toBeDefined();
    expect([...says!.matched]).toEqual(expect.arrayContaining(['هسته', 'غشا']));
  });

  it.each<[string, string[], string]>([
    ['قطر منافذ هسته چقدره', [P + 'nucleus', P + 'terms'], '60 نانومتر'],
    ['کروماتین چیست', [P + 'nucleus', P + 'terms'], 'کروماتین'],
    ['نوکلئوپلاسم از چی تشکیل شده', [P + 'nucleus'], 'ترکیب پیچیده'],
    ['سلول رو کی کشف کرد', [P + 'cell-discovery-ref2'], 'هوک'],
    ['جنس غشای پلاسمایی', [P + 'plasma-membrane'], 'فسفولیپید'],
    ['تیغه میانی از چه جنسی است', [P + 'cell-wall-structure-ref2', P + 'terms'], 'پکتی'],
    ['نوترون رو کی کشف کرد', [C + 'proton-neutron', C + 'atomic-structure'], 'چادویک'],
    ['ایزوتوپ چیه', [C + 'isotopes', C + 'atomic-structure'], 'ایزوتوپ'],
    ['سری بالمر', [C + 'bohr-modern-model', C + 'atomic-structure'], 'بالمر'],
  ])('«%s»', (question, chapters, says) => {
    expect(answers(question, chapters, says)).toBe(true);
  });

  it('«کار کلروپلاست چیه»: the line that says what the chloroplast does is among the first answers', () => {
    // The physiology notes mention the chloroplast in many detailed lines, so this one comes a little later than the top three.
    expect(
      answers('کار کلروپلاست چیه', [P + 'protoplasm', P + 'terms', P + 'cell-structure-ref2', P + 'jozve-organelles'], 'فتوسنتز', 6),
    ).toBe(true);
  });

  it('forgives a typo', () => {
    expect(answers('پلاسمولیس', [P + 'plasma-membrane', P + 'terms'], 'پلاسمولیز')).toBe(true);
  });

  it('finds nothing for what is not in the notes', () => {
    for (const question of ['پایتخت فرانسه کجاست', 'قیمت دلار امروز چنده', 'بهترین گوشی موبایل']) {
      expect(findAnswers(index, question).passages).toEqual([]);
    }
  });

  it('asks nothing of a query that is too short', () => {
    expect(findAnswers(index, 'ه').asked).toBe(false);
  });
});

describe('a thing by its scientific or its Persian name', () => {
  it.each<[string, string]>([
    ['نوکلئوپلاسم از چی تشکیل شده', 'شیره هسته از چی تشکیل شده'],
    ['نوکلئوپلاسم چیست', 'شیره هسته چیست'],
    ['نوکلئوپلاسم چیست', 'نوکلیوپلاسم چیست'],
    ['ضخامت غشای پلاسمایی', 'ضخامت پلاسمالما'],
    ['کلروپلاست چند غشا دارد', 'سبزدیسه چند غشا دارد'],
    ['میتوکندری چیست', 'راکیزه چیست'],
    ['دیواره اولیه از چه ساخته شده', 'دیواره نخستین از چه ساخته شده'],
    ['تیغه میانی چیست', 'لاملای میانی چیست'],
    ['رادیواکتیویته چیست', 'پرتوزایی چیست'],
  ])('«%s» and «%s» find the same place', (one, other) => {
    const first = findAnswers(index, one).passages[0];
    expect(first).toBeDefined();
    // Several books say the same thing, so near-equal answers may swap places: the best answer for one
    // name is among the first answers for the other.
    expect(findAnswers(index, other).passages.slice(0, 3).map(where)).toContain(where(first));
  });

  it('finds the line that gives the other name', () => {
    expect(answers('شیره هسته چیست', [P + 'nucleus', P + 'terms'], 'نوکلئوپلاسم')).toBe(true);
    expect(answers('غشای واکوئل اسمش چیه', [P + 'terms', P + 'cell-structure-ref2', P + 'protoplasm'], 'تونوپلاست')).toBe(true);
  });
});

describe('spelling', () => {
  it.each<[string, string]>([
    ['سر فسفولیپید آب‌دوسته', 'سر فسفولیپید آبدوسته'],
    ['ریبوزوم کجا ساخته می‌شود', 'ریبوزوم کجا ساخته میشه'],
    ['شبکه‌ آندوپلاسمی', 'شبکه آندوپلاسمی'],
    ['هسته‌ای', 'هسته ای'],
  ])('«%s» and «%s» are the same question', (one, other) => {
    const first = findAnswers(index, one).passages[0];
    expect(first).toBeDefined();
    // The same place in the notes; two lines that say the same thing in one chapter may swap when the other spelling is scored.
    expect(findAnswers(index, other).passages[0].passage.chapterId).toBe(first.passage.chapterId);
  });

  it('«هسته چند غشا داره» and «هسته چند غشا دارد؟» find the same lines', () => {
    // «داره» is a stopword and «دارد» is not, so the two are scored a little differently and the nucleus lines near the top may swap;
    // the line of the notes that says «two membranes» is among the first answers of both.
    for (const question of ['هسته چند غشا داره', 'هسته چند غشا دارد؟']) {
      const first = findAnswers(index, question).passages.slice(0, 3);
      expect(first.some((answer) => answer.passage.chapterId === P + 'nucleus' && lineText(answer.passage.lines[answer.line]).includes('دو غشا'))).toBe(true);
    }
  });
});
