import { describe, expect, it } from '@jest/globals';

import type { RichText } from '@/catalog/types';
import { seedCatalog } from '@/features/content/seed';

import { buildIndex, fold, plainText, search, type SearchIndex } from '../search';

describe('fold', () => {
  it('treats Arabic and Persian forms of a letter as one', () => {
    expect(fold('مي‌شود')).toBe(fold('میشود'));
    expect(fold('كتاب')).toBe(fold('کتاب'));
    expect(fold('آب')).toBe(fold('اب'));
  });

  it('drops vowel marks, joiners and direction marks', () => {
    expect(fold('مُدَرِّس')).toBe('مدرس');
    expect(fold('یون ⁦Na+⁩ مثبت')).toBe('یون na+ مثبت');
  });

  it('reads Persian digits as Latin ones and ignores case and extra spaces', () => {
    expect(fold('  فصل   ۱۲ ')).toBe('فصل 12');
    expect(fold('DNA')).toBe('dna');
  });
});

describe('plainText', () => {
  it('joins the words of nested blocks', () => {
    const blocks: RichText = [
      { type: 'paragraph', content: [{ text: 'دیواره ' }, { text: 'یاخته', bold: true }] },
      { type: 'list', ordered: false, start: 1, items: [[{ type: 'paragraph', content: [{ text: 'سلولز' }] }]] },
    ];
    expect(plainText(blocks)).toBe('دیواره یاخته سلولز');
  });
});

describe('search', () => {
  const index: SearchIndex = {
    chapters: [
      { id: 'ch1', text: fold('دیوارهٔ یاخته‌ای') },
      { id: 'ch2', text: fold('واکوئل') },
    ],
    cards: [
      { id: 'a', front: fold('جنس دیواره چیست؟'), back: fold('سلولز') },
      { id: 'b', front: fold('واکوئل چه می‌کند؟'), back: fold('فشار بر دیواره را نگه می‌دارد') },
      { id: 'c', front: fold('کلروپلاست'), back: fold('فتوسنتز') },
    ],
  };

  it('finds chapters by title and cards by question or answer', () => {
    const found = search(index, 'ديواره');
    expect(found.chapterIds).toEqual(['ch1']);
    // The card with the word in its question comes first.
    expect(found.cardIds).toEqual(['a', 'b']);
  });

  it('needs every word, in any order', () => {
    expect(search(index, 'چیست دیواره').cardIds).toEqual(['a']);
    expect(search(index, 'دیواره فتوسنتز').cardIds).toEqual([]);
  });

  it('asks for at least two letters', () => {
    expect(search(index, 'د').cardIds).toEqual([]);
    expect(search(index, '  ').chapterIds).toEqual([]);
  });

  it('counts what the limit leaves out', () => {
    const found = search(index, 'دیواره', 1);
    expect(found.cardIds).toEqual(['a']);
    expect(found.moreCards).toBe(1);
  });

  it('indexes the bundled courses', () => {
    const catalog = seedCatalog();
    const built = buildIndex(catalog);
    expect(built.chapters).toHaveLength(catalog.totals.chapters);
    expect(built.cards).toHaveLength(catalog.totals.cards);
    const title = catalog.chapter(catalog.allChapterIds()[0])!.title;
    expect(search(built, title).chapterIds).toContain(catalog.allChapterIds()[0]);
  });
});
