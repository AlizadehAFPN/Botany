/**
 * Where a flashcard comes from in its chapter: the passage of the summary that says what the
 * card asks, so a review can open the lesson at that place. Pure; found by the words the card
 * and the passage share, each counted by how rare it is in the chapter (a word every paragraph
 * has says nothing about where). Undefined when no passage shares enough: the chapter then
 * opens at its top.
 */
import type { Catalog } from '@/catalog/catalog';
import type { Chapter, Flashcard } from '@/catalog/types';

import { chapterPassages, lineText, type Passage, type Target } from './passages';
import { terms } from './persian';
import { plainText } from './search';

/** How much a word of the question counts against a word of the answer: the lesson states the answer. */
const QUESTION_WEIGHT = 0.6;
/** The share of the card's weight a passage must hold to be its place. */
const MIN_COVERAGE = 0.34;
/** A long passage (a table) shares words with everything: it is held back a little. */
const LONG = 260;

interface ChapterWords {
  passages: Passage[];
  /** The stems of each passage. */
  words: Set<string>[];
  lengths: number[];
  /** Stem → in how many passages it is. */
  spread: Map<string, number>;
}

const cache = new WeakMap<Catalog, Map<string, ChapterWords>>();

function chapterWords(catalog: Catalog, chapter: Chapter): ChapterWords {
  let chapters = cache.get(catalog);
  if (!chapters) {
    chapters = new Map();
    cache.set(catalog, chapters);
  }
  let known = chapters.get(chapter.id);
  if (!known) {
    const passages = chapterPassages(chapter.id, chapter.summary);
    const lists = passages.map((p) => terms([p.title ?? '', ...p.lines.map(lineText)].join('\n')));
    const words = lists.map((list) => new Set(list));
    const spread = new Map<string, number>();
    for (const set of words) for (const term of set) spread.set(term, (spread.get(term) ?? 0) + 1);
    known = { passages, words, lengths: lists.map((list) => list.length), spread };
    chapters.set(chapter.id, known);
  }
  return known;
}

/** The passage of the card's chapter that the card is about, as a place the chapter screen can open at. */
export function cardPlace(catalog: Catalog, card: Pick<Flashcard, 'chapterId' | 'front' | 'backText'>): Target | undefined {
  const chapter = catalog.chapter(card.chapterId);
  if (!chapter) return undefined;
  const { passages, words, lengths, spread } = chapterWords(catalog, chapter);
  if (passages.length === 0) return undefined;

  const weights = new Map<string, number>();
  for (const term of terms(plainText(card.front))) weights.set(term, QUESTION_WEIGHT);
  for (const term of terms(card.backText)) weights.set(term, 1);
  // A word in fewer passages says more about where; one the chapter never uses still counts against the match.
  const worth = (term: string) => Math.log(1 + passages.length / Math.max(1, spread.get(term) ?? 0));
  let total = 0;
  for (const [term, weight] of weights) total += weight * worth(term);
  if (total === 0) return undefined;

  let best = -1;
  let bestScore = 0;
  let bestShared = 0;
  words.forEach((set, i) => {
    let score = 0;
    let shared = 0;
    for (const [term, weight] of weights) {
      if (!set.has(term)) continue;
      score += weight * worth(term);
      shared++;
    }
    const held = score / (1 + lengths[i] / LONG);
    if (held > bestScore + 1e-9) {
      best = i;
      bestScore = held;
      bestShared = shared;
    }
  });
  if (best < 0) return undefined;
  const coverage = (bestScore * (1 + lengths[best] / LONG)) / total;
  if (coverage < MIN_COVERAGE || (bestShared < 2 && weights.size > 1)) return undefined;
  return passages[best].target;
}
