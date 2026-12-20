/**
 * What goes with a question: the page it was asked from, whole, and the other places in the
 * notes the question is about, found on the phone by the offline search (src/features/search).
 * The model is told to look at the page first and at the rest after (server/sync/src/ask.ts):
 * a question asked on a page is most often about it, but not always.
 *
 * Pure, given the catalog.
 */
import type { Catalog } from '@/catalog/catalog';
import { chapterLabel } from '@/catalog/labels';
import type { Chapter, Flashcard } from '@/catalog/types';
import { answerIndex, findAnswers } from '@/features/search/answers';

import type { AskFocus } from './focus';
import { blocksMarkdown, cardMarkdown, chapterNotes, withoutIsolates } from './notes';
import { plainText } from '../../../packages/content-core/src/richtext';

/** A card's question on one line, in words: a figure on it is left out (the notes describe it). */
export function questionLine(card: Flashcard): string {
  return plainText(card.front.filter((block) => block.type !== 'image'))
    .replace(/\s+/g, ' ')
    .trim();
}

/** The most the server takes of each (server/sync/src/ask.ts): the page's notes, and the rest found for a question. */
export const MAX_PAGE = 60_000;
export const MAX_RELATED = 30_000;
/** How much of the rest goes with a question asked on a page: the page comes first, so the rest is kept short. */
const RELATED_BESIDE_PAGE = 12_000;
/** One place found in the notes is at most this long: a long list is cut, not dropped. */
const MAX_PLACE = 3_000;
/** How many places and cards are looked for. */
const FOUND = 10;

/** What a question is sent with, besides the conversation. */
export interface AskAbout {
  /** What is open, in words; empty when the question was not asked from a page of the notes. */
  page: string;
  /** That page's notes. */
  notes: string;
  /** Other places in the notes the question is about. */
  related: string;
}

/** The chapter a page is part of, if it is part of one. */
export function chapterOfFocus(catalog: Catalog, focus: AskFocus | null): Chapter | undefined {
  if (focus?.kind === 'chapter') return catalog.chapter(focus.chapterId);
  if (focus?.kind === 'card') return catalog.chapter(catalog.card(focus.cardId)?.chapterId ?? '');
  return undefined;
}

/** The page, in words, and its notes. */
export function pageOf(catalog: Catalog, focus: AskFocus | null): Omit<AskAbout, 'related'> {
  const figure = (asset: string) => catalog.figure(asset);
  if (focus?.kind === 'course') {
    const course = catalog.course(focus.courseId);
    if (!course) return { page: '', notes: '' };
    const chapters = catalog.chaptersOf(course.id).map((c) => `- ${chapterLabel(c)} ${c.title}`);
    const description = blocksMarkdown(course.description, figure);
    return {
      page: `صفحهٔ درس «${course.title}»`,
      notes: [description, chapters.length ? `## فصل‌های این درس\n\n${chapters.join('\n')}` : ''].filter(Boolean).join('\n\n'),
    };
  }
  const chapter = chapterOfFocus(catalog, focus);
  if (!chapter) return { page: '', notes: '' };
  const course = catalog.course(chapter.courseId);
  const where = `فصل «${chapter.title}»${course ? ` از درس «${course.title}»` : ''}`;
  const cards = catalog.cardsIn([chapter.id]);
  const card = focus?.kind === 'card' ? catalog.card(focus.cardId) : undefined;
  if (!card) return { page: where, notes: chapterNotes(chapter, cards, figure, MAX_PAGE) };
  const shown = `## کارتی که روی صفحه است\n\n${cardMarkdown(card)}`;
  const rest = cards.filter((c) => c.id !== card.id);
  return {
    page: `کارت «${withoutIsolates(questionLine(card)).slice(0, 200)}» در ${where}`,
    notes: `${shown}\n\n## جزوهٔ این فصل\n\n${chapterNotes(chapter, rest, figure, MAX_PAGE - shown.length - 20)}`,
  };
}

/**
 * The other places in the notes `question` is about, by chapter, at most `limit` characters;
 * not the page's own chapter, which goes whole. A question with no words to look for (a
 * follow-up such as «بیشتر توضیح بده») is looked up by `earlier`, the question before it.
 */
export function relatedTo(catalog: Catalog, question: string, earlier: string | undefined, focus: AskFocus | null, limit: number): string {
  const index = answerIndex(catalog);
  let found = findAnswers(index, question, FOUND);
  if (found.passages.length === 0 && found.cards.length === 0 && earlier) found = findAnswers(index, earlier, FOUND);
  const skip = chapterOfFocus(catalog, focus)?.id;
  // On a course's page, its own chapters come first.
  const course = focus?.kind === 'course' ? focus.courseId : undefined;
  const courseOf = (chapterId: string) => catalog.chapter(chapterId)?.courseId;
  const ownFirst = (a: string, b: string) => (course ? Number(courseOf(b) === course) - Number(courseOf(a) === course) : 0);
  const passages = [...found.passages].sort((a, b) => ownFirst(a.passage.chapterId, b.passage.chapterId));
  const cards = [...found.cards].sort((a, b) => ownFirst(a.chapterId, b.chapterId));

  // Each place is headed by its chapter, and its section only after: a section's heading alone is easily taken for the chapter.
  const where = (chapterId: string, what: string) => {
    const chapter = catalog.chapter(chapterId);
    const course = chapter ? catalog.course(chapter.courseId) : undefined;
    return `### فصل «${chapter?.title ?? ''}»${course ? ` از درس «${course.title}»` : ''} — ${what}`;
  };
  const byChapter = new Map<string, string[]>();
  let size = 0;
  const add = (chapterId: string, text: string) => {
    if (!text || size + text.length > limit) return;
    size += text.length;
    byChapter.set(chapterId, [...(byChapter.get(chapterId) ?? []), text]);
  };
  for (const { passage } of passages) {
    if (passage.chapterId === skip) continue;
    const chapter = catalog.chapter(passage.chapterId);
    if (!chapter) continue;
    const { block, end } = passage.target;
    const text = blocksMarkdown(chapter.summary.slice(block, (end ?? block) + 1), (asset) => catalog.figure(asset));
    const section = passage.heading.length ? `بخش «${passage.heading.join(' › ')}»` : 'جزوه';
    add(chapter.id, `${where(chapter.id, section)}\n\n${text.length > MAX_PLACE ? `${text.slice(0, MAX_PLACE)}…` : text}`);
  }
  for (const answer of cards) {
    if (answer.chapterId === skip) continue;
    const card = catalog.card(answer.cardId);
    if (card) add(card.chapterId, `${where(card.chapterId, 'فلش‌کارت')}\n\n${cardMarkdown(card)}`);
  }
  // A chapter's places together, in the order the chapters were found.
  return [...byChapter.values()].flat().join('\n\n');
}

/**
 * Everything a question goes with. `pageOnly`: the question is about the page itself (one of
 * the suggested questions, such as «این فصل را خلاصه کن»), so nothing else is looked for.
 */
export function askAbout(
  catalog: Catalog,
  focus: AskFocus | null,
  question: string,
  { earlier, pageOnly = false }: { earlier?: string; pageOnly?: boolean } = {},
): AskAbout {
  const page = pageOf(catalog, focus);
  const limit = page.page ? RELATED_BESIDE_PAGE : MAX_RELATED;
  return { ...page, related: pageOnly && page.page ? '' : relatedTo(catalog, question, earlier, focus, limit) };
}
