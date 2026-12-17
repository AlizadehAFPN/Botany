import type { Outcome, QuizItem, QuizResponse } from './types';

export const OUTCOME_POINTS: Record<Outcome, number> = { correct: 1, partial: 0.5, wrong: 0, skipped: 0 };

export function grade(item: QuizItem, response: QuizResponse | null | undefined): Outcome {
  if (!response || response.kind !== item.kind) return 'skipped';
  switch (item.kind) {
    case 'choice': {
      const selected = new Set((response as Extract<QuizResponse, { kind: 'choice' }>).selected);
      if (selected.size === 0) return 'skipped';
      const correct = new Set(item.correct);
      const hits = [...selected].filter((i) => correct.has(i)).length;
      const misses = selected.size - hits;
      if (misses === 0 && hits === correct.size) return 'correct';
      // Multi-answer questions earn partial credit for a correct but incomplete selection.
      if (misses === 0 && correct.size > 1) return 'partial';
      return 'wrong';
    }
    case 'truefalse':
      return (response as Extract<QuizResponse, { kind: 'truefalse' }>).value === item.answer ? 'correct' : 'wrong';
    case 'open':
      return (response as Extract<QuizResponse, { kind: 'open' }>).selfGrade;
  }
}

export interface Score {
  /** 0..1 */
  ratio: number;
  points: number;
  counts: Record<Outcome, number>;
}

export function score(outcomes: readonly Outcome[], total = outcomes.length): Score {
  const counts: Record<Outcome, number> = { correct: 0, partial: 0, wrong: 0, skipped: 0 };
  outcomes.forEach((o) => counts[o]++);
  counts.skipped += Math.max(0, total - outcomes.length);
  const points = outcomes.reduce((sum, o) => sum + OUTCOME_POINTS[o], 0);
  return { ratio: total > 0 ? points / total : 0, points, counts };
}

/** Whether a response is complete enough to be submitted. */
export function isAnswered(response: QuizResponse | null | undefined): boolean {
  if (!response) return false;
  return response.kind !== 'choice' || response.selected.length > 0;
}
