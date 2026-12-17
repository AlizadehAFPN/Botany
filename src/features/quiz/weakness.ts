/**
 * How much a question needs practice, for exams that focus on weak spots.
 * Pure: the caller loads card states and past answers.
 *
 * A question made from a flashcard the user has reviewed is as weak as the card is
 * likely to be forgotten now (1 − FSRS retrievability); a mistake on it in an earlier
 * exam can raise that. Any other question is judged by its past exam answers alone.
 *
 * The weights are small on purpose. An exam draws questions in proportion to them, and a
 * chapter holds many well-known cards for each weak one: with a larger floor, the many
 * known cards together would still fill most of the exam. A question never seen anywhere
 * weighs a little more than one known well, so it fills in when little is weak.
 */
import { scheduler, type CardSchedule } from '@/features/flashcards/scheduler';

/** Past exam answers to one question (bank question or flashcard), skipped ones left out. */
export interface AnswerHistory {
  attempts: number;
  /** Wrong answers count 1, partly right ones 0.5. */
  misses: number;
}

/** Weight of a question with no reviews and no past answers. */
export const UNSEEN_WEAKNESS = 0.02;
/** The lowest weight: even a well-known question can still come up now and then. */
export const MIN_WEAKNESS = 0.01;
/** Where past answers start from before any is given: roughly how often a question is missed. */
const PRIOR_MISS_RATE = 0.3;

export interface WeaknessInput {
  /** The flashcard's schedule, for a question made from a reviewed card. */
  schedule?: CardSchedule;
  history?: AnswerHistory;
  now: number;
}

/** 0..1: higher means weaker, so more likely to be asked. */
export function weakness({ schedule, history, now }: WeaknessInput): number {
  const r = schedule ? scheduler.retrievability(schedule, now) : null;
  const answered = history !== undefined && history.attempts > 0;
  // The share of past answers missed, pulled towards the prior so a single answer does not decide it.
  const fromAnswers = answered ? (history.misses + PRIOR_MISS_RATE) / (history.attempts + 1) : null;

  let value: number;
  if (r !== null) {
    const forgetting = 1 - r;
    // Answers only add to what the card's memory model says, and only after a mistake.
    value = fromAnswers !== null && history!.misses > 0 ? Math.max(forgetting, fromAnswers) : forgetting;
  } else {
    value = fromAnswers ?? UNSEEN_WEAKNESS;
  }
  return Math.min(1, Math.max(MIN_WEAKNESS, value));
}
