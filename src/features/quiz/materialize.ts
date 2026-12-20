/**
 * Turns content (bank questions and flashcards) into QuizItems, and builds exams.
 * Everything here is deterministic for a given seed.
 */
import type { Catalog } from '@/catalog/catalog';
import type { Flashcard, Question, RichText } from '@/catalog/types';
import { features } from '@/lib/features';
import { createRng, sample, shuffle, weightedSample, type Rng } from '@/lib/random';

import type { ChoiceItem, ExamConfig, QuizItem } from './types';

/** Longest card answer (in characters) still usable as a multiple-choice option. */
export const MAX_OPTION_LENGTH = 140;
const OPTIONS_PER_GENERATED_QUESTION = 4;

export function fromQuestion(q: Question, rng: Rng): QuizItem {
  const base = { sourceId: q.id, origin: 'bank' as const, chapterId: q.chapterId, prompt: q.prompt, explanation: q.explanation };
  switch (q.type) {
    case 'choice':
      return shuffleChoice({ ...base, kind: 'choice', options: q.options, correct: q.correct }, q.shuffle ? rng : null);
    case 'truefalse':
      return { ...base, kind: 'truefalse', answer: q.answer };
    case 'open':
      return { ...base, kind: 'open', answer: q.answer, ...(q.key?.length ? { key: q.key } : {}) };
  }
}

/** A card whose answer is short, text-only and allowed to become a choice question. */
export function canBecomeChoice(card: Flashcard): boolean {
  return card.quiz && !card.backHasImage && card.backText.length > 0 && card.backText.length <= MAX_OPTION_LENGTH;
}

function normalized(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Builds a question from a flashcard. If the card can be a multiple-choice question,
 * wrong options come from the card's own `distractors`, then from answers of other
 * cards (same chapter first, then the rest of the pool). Otherwise the card becomes
 * an open question that you grade yourself.
 */
export function fromCard(card: Flashcard, pool: readonly Flashcard[], rng: Rng, writtenOnly = false): QuizItem {
  const base = { sourceId: card.id, origin: 'card' as const, chapterId: card.chapterId, prompt: card.front, explanation: [] };
  const asOpen: QuizItem = { ...base, kind: 'open', answer: card.back };
  if (writtenOnly || !canBecomeChoice(card)) return asOpen;

  const wanted = OPTIONS_PER_GENERATED_QUESTION - 1;
  const answerText = normalized(card.backText);
  const distractors: RichText[] = sample(card.distractors, wanted, rng);

  if (distractors.length < wanted) {
    const seen = new Set([answerText]);
    const candidates = pool.filter((other) => {
      if (other.id === card.id || other.backHasImage || other.backText.length > MAX_OPTION_LENGTH) return false;
      const text = normalized(other.backText);
      if (!text || seen.has(text)) return false;
      seen.add(text);
      return true;
    });
    const sameChapter = candidates.filter((c) => c.chapterId === card.chapterId);
    const others = candidates.filter((c) => c.chapterId !== card.chapterId);
    const picked = [...shuffle(sameChapter, rng), ...shuffle(others, rng)].slice(0, wanted - distractors.length);
    distractors.push(...picked.map((c) => c.back));
  }

  // Fewer than two wrong options makes a poor multiple-choice question.
  if (distractors.length < 2) return asOpen;
  return shuffleChoice({ ...base, kind: 'choice', options: [card.back, ...distractors], correct: [0] }, rng);
}

/** Shuffles the options of a choice item and remaps its correct indexes. `rng: null` keeps the order. */
export function shuffleChoice(item: ChoiceItem, rng: Rng | null): ChoiceItem {
  if (!rng) return item;
  const order = shuffle(
    item.options.map((_, i) => i),
    rng,
  );
  return {
    ...item,
    options: order.map((i) => item.options[i]),
    correct: item.correct.map((c) => order.indexOf(c)).sort((a, b) => a - b),
  };
}

/** Re-shuffles options of existing items (used when retrying mistakes). */
export function reshuffle(items: readonly QuizItem[], seed: number): QuizItem[] {
  const rng = createRng(seed);
  return shuffle(items, rng).map((item) => (item.kind === 'choice' ? shuffleChoice(item, rng) : item));
}

export interface ExamPool {
  questions: Question[];
  cards: Flashcard[];
}

/**
 * The questions and cards an exam may draw from. `writtenOnly` (the default while
 * features.choiceQuestions is off) keeps only the bank's written questions.
 */
export function examPool(
  catalog: Catalog,
  config: Pick<ExamConfig, 'chapterIds' | 'sources'>,
  writtenOnly = !features.choiceQuestions,
): ExamPool {
  const questions = config.sources.bank ? catalog.questionsIn(config.chapterIds) : [];
  return {
    questions: writtenOnly ? questions.filter((q) => q.type === 'open') : questions,
    cards: config.sources.cards ? catalog.cardsIn(config.chapterIds) : [],
  };
}

/** How much a question needs practice (0..1, higher = weaker), by its bank question or card id. */
export type WeaknessOf = (sourceId: string, origin: 'bank' | 'card') => number;

/**
 * The questions of a new exam. A `weak` focus needs `weaknessOf` and picks each question
 * with a chance in proportion to its weakness; otherwise every question has the same chance.
 */
export function buildExamItems(
  catalog: Catalog,
  config: ExamConfig,
  weaknessOf?: WeaknessOf,
  writtenOnly = !features.choiceQuestions,
): QuizItem[] {
  const rng = createRng(config.seed);
  const pool = examPool(catalog, config, writtenOnly);
  // Distractors may come from anywhere in the courses involved, not only the chosen chapters.
  const courseIds = new Set(config.chapterIds.map((id) => catalog.chapter(id)?.courseId));
  const distractorPool = catalog.courses
    .filter((c) => courseIds.has(c.id))
    .flatMap((c) => catalog.cardsIn(c.chapterIds));

  const makers: { id: string; origin: 'bank' | 'card'; make: () => QuizItem }[] = [
    ...pool.questions.map((q) => ({ id: q.id, origin: 'bank' as const, make: () => fromQuestion(q, rng) })),
    ...pool.cards.map((c) => ({ id: c.id, origin: 'card' as const, make: () => fromCard(c, distractorPool, rng, writtenOnly) })),
  ];
  const picked =
    config.focus === 'weak' && weaknessOf
      ? weightedSample(makers, config.count, (m) => weaknessOf(m.id, m.origin), rng)
      : sample(makers, config.count, rng);
  return picked.map((m) => m.make());
}
