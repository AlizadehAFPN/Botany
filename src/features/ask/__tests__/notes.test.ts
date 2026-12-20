import { expect, test } from '@jest/globals';

import type { Chapter, Flashcard } from '@/catalog/types';

import { chapterNotes, MAX_NOTES } from '../notes';

const chapter = (summary: Chapter['summary']) => ({ summary }) as Chapter;
const card = (front: string, back: string) =>
  ({ front: [{ type: 'paragraph', content: [{ text: front }] }], backText: back }) as unknown as Flashcard;

test('the summary, figures with their numbered labels, then the cards', () => {
  const notes = chapterNotes(
    chapter([
      { type: 'heading', level: 2, content: [{ text: 'ایزوتوپ‌ها' }] },
      { type: 'paragraph', content: [{ text: 'جرم ' }, { text: '\u2066³⁷Cl\u2069', bold: true }] },
      { type: 'image', alt: 'طیف‌سنج جرمی', asset: 'ms.png', width: 10, height: 10 },
    ]),
    [card('آشکارساز چه\nاندازه می‌گیرد؟', 'شدت هر باریکه')],
    (asset) => (asset === 'ms.png' ? { labels: [{ n: 7, name: 'آهنربا', x: 0, y: 0 }] } : undefined) as never,
  );
  expect(notes).toBe(
    [
      '## ایزوتوپ‌ها',
      '',
      'جرم **³⁷Cl**',
      '',
      '[شکل: طیف‌سنج جرمی]\nشماره‌های روی این شکل: 7. آهنربا',
      '',
      '## فلش‌کارت‌های این فصل',
      '',
      '- **پرسش:** آشکارساز چه اندازه می‌گیرد؟\n  **پاسخ:** شدت هر باریکه',
    ].join('\n'),
  );
});

test('too long: the last cards are left out first, never the summary', () => {
  const summary = chapter([{ type: 'paragraph', content: [{ text: 'س'.repeat(MAX_NOTES - 500) }] }]);
  const cards = Array.from({ length: 20 }, (_, i) => card(`پرسش ${i}`, 'پ'.repeat(100)));
  const notes = chapterNotes(summary, cards, () => undefined);
  expect(notes.length).toBeLessThanOrEqual(MAX_NOTES);
  expect(notes.startsWith('س'.repeat(MAX_NOTES - 500))).toBe(true);
  expect(notes).toContain('پرسش 0');
  expect(notes).not.toContain('پرسش 19');
});
