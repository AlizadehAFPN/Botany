/**
 * The notes as the model reads them: a chapter's summary and its flashcards, as Markdown.
 * They are on the phone already, so they go with the question (see context.ts).
 */
import type { Chapter, FigureLabels, Flashcard, RichText } from '@/catalog/types';

import { plainText, richTextToMarkdown } from '../../../packages/content-core/src/richtext';

/** The server takes at most this many characters of a page's notes (server/sync/src/ask.ts). */
export const MAX_NOTES = 60_000;

/** Blocks of notes as Markdown: a numbered figure is followed by what its numbers name. */
export function blocksMarkdown(blocks: RichText, figure: (asset: string) => FigureLabels | undefined): string {
  return withoutIsolates(
    richTextToMarkdown(blocks, (image) => {
      const caption = image.alt ? `[شکل: ${image.alt}]` : '[شکل]';
      const labels = figure(image.asset)?.labels;
      if (!labels?.length) return caption;
      return `${caption}\nشماره‌های روی این شکل: ${labels.map((l) => `${l.n}. ${l.name}`).join('، ')}`;
    }),
  );
}

/** A flashcard as one item of a Markdown list. */
export function cardMarkdown(card: Flashcard): string {
  return `- **پرسش:** ${withoutIsolates(oneLine(plainText(card.front)))}\n  **پاسخ:** ${withoutIsolates(oneLine(card.backText))}`;
}

/** The chapter's notes as Markdown: its summary (numbered figures with their labels), then its cards; at most `limit` characters. */
export function chapterNotes(
  chapter: Chapter,
  cards: Flashcard[],
  figure: (asset: string) => FigureLabels | undefined,
  limit = MAX_NOTES,
): string {
  const summary = blocksMarkdown(chapter.summary, figure);
  const lines = cards.map(cardMarkdown);
  // When the notes are too long, the last cards go first: the summary is what the chapter teaches.
  let notes = '';
  for (let n = lines.length; n >= 0; n--) {
    notes = [summary, n > 0 ? `## فلش‌کارت‌های این فصل\n\n${lines.slice(0, n).join('\n')}` : ''].filter(Boolean).join('\n\n');
    if (notes.length <= limit) return notes;
  }
  return notes.slice(0, limit);
}

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ').trim();

/** Without the invisible marks that keep formulas left-to-right on screen: the model needs only the text. */
export const withoutIsolates = (text: string) => text.replace(/[\u2066-\u2069]/g, '');
