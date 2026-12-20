/**
 * Search over what is on the phone: chapter titles and the text of flashcards. Pure: the index
 * is built once per catalog, a query is matched against folded text.
 */
import type { Catalog } from '@/catalog/catalog';
import type { Block, Inline } from '@/catalog/types';

const inlineText = (content: Inline[]) => content.map((run) => run.text).join('');

/** The words of rich content, without its formatting. */
export function plainText(blocks: Block[]): string {
  const parts: string[] = [];
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
      case 'paragraph':
        parts.push(inlineText(block.content));
        break;
      case 'list':
        for (const item of block.items) parts.push(plainText(item));
        break;
      case 'quote':
      case 'callout':
        parts.push(plainText(block.children));
        break;
      case 'table':
        for (const row of [block.header, ...block.rows]) parts.push(row.map(inlineText).join(' '));
        break;
      case 'code':
        parts.push(block.text);
        break;
      case 'image':
        parts.push(block.alt);
        break;
      case 'divider':
        break;
    }
  }
  return parts.join(' ');
}

const DIGITS: Record<string, string> = {};
'۰۱۲۳۴۵۶۷۸۹'.split('').forEach((d, i) => (DIGITS[d] = String(i)));
'٠١٢٣٤٥٦٧٨٩'.split('').forEach((d, i) => (DIGITS[d] = String(i)));

/**
 * Text as it is compared: the Arabic and Persian forms of a letter are one letter, vowel marks,
 * joiners and direction marks are gone, digits are Latin, and case and extra spaces do not count.
 * So «مي‌شود», «می‌شود» and «میشود» are the same word, and so are «نوکلئوپلاسم» and «نوکلیوپلاسم».
 */
export function fold(text: string): string {
  return text
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[​-‏⁦-⁩﻿]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ةۀ]/g, 'ه')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ی')
    .replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d])
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SearchIndex {
  chapters: { id: string; text: string }[];
  cards: { id: string; front: string; back: string }[];
}

export function buildIndex(catalog: Catalog): SearchIndex {
  const chapterIds = catalog.allChapterIds();
  return {
    chapters: chapterIds.flatMap((id) => {
      const chapter = catalog.chapter(id);
      return chapter ? [{ id, text: fold(`${chapter.title} ${chapter.section ?? ''}`) }] : [];
    }),
    cards: catalog.cardsIn(chapterIds).map((card) => ({ id: card.id, front: fold(plainText(card.front)), back: fold(card.backText) })),
  };
}

export interface SearchResults {
  chapterIds: string[];
  /** The best matches, at most `limit`: cards whose question matches come before those whose answer does. */
  cardIds: string[];
  /** Matching cards left out by the limit. */
  moreCards: number;
}

export const NO_RESULTS: SearchResults = { chapterIds: [], cardIds: [], moreCards: 0 };

/** Shorter queries match too much to be of use. */
export const MIN_QUERY = 2;

/** Every word of the query must be somewhere in the text, in any order. */
export function search(index: SearchIndex, query: string, limit = 30): SearchResults {
  const folded = fold(query);
  if (folded.length < MIN_QUERY) return NO_RESULTS;
  const words = folded.split(' ');
  const matches = (text: string) => words.every((word) => text.includes(word));

  const inFront: string[] = [];
  const inBack: string[] = [];
  for (const card of index.cards) {
    if (matches(card.front)) inFront.push(card.id);
    else if (matches(`${card.front} ${card.back}`)) inBack.push(card.id);
  }
  const cards = [...inFront, ...inBack];
  return {
    chapterIds: index.chapters.filter((c) => matches(c.text)).map((c) => c.id),
    cardIds: cards.slice(0, limit),
    moreCards: Math.max(0, cards.length - limit),
  };
}
