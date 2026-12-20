import type { OpenItem, Outcome, QuizItem, QuizResponse, SelfGrade } from './types';

export const OUTCOME_POINTS: Record<Outcome, number> = {
  correct: 1,
  partial: 0.5,
  wrong: 0,
  skipped: 0,
};

/** Grades are given out of this, as in the professor's exams. */
export const FULL_MARK = 20;

/** The points of a written question's mark key, or none when it is marked as a whole. */
export function keyOf(item: QuizItem): NonNullable<OpenItem['key']> | null {
  return item.kind === 'open' && item.key && item.key.length > 0 ? item.key : null;
}

/** The ticked key points that exist, each once. */
function ticked(response: Extract<QuizResponse, { kind: 'open' }>, points: number): number[] {
  return [...new Set(response.ticks ?? [])].filter((i) => Number.isInteger(i) && i >= 0 && i < points);
}

/** How ticking `count` of `points` key points reads as a grade: all, some, or none. */
export function gradeOfTicks(count: number, points: number): SelfGrade {
  if (count >= points) return 'correct';
  return count > 0 ? 'partial' : 'wrong';
}

/** The answer to a keyed question with these ticks; its grade follows from them. */
export function tickResponse(ticks: readonly number[], points: number): QuizResponse {
  const unique = [...new Set(ticks)].sort((a, b) => a - b);
  return {
    kind: 'open',
    selfGrade: gradeOfTicks(unique.length, points),
    ticks: unique,
  };
}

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
    case 'open': {
      const open = response as Extract<QuizResponse, { kind: 'open' }>;
      const key = keyOf(item);
      if (key && open.ticks) return gradeOfTicks(ticked(open, key.length).length, key.length);
      return open.selfGrade;
    }
  }
}

/**
 * How much of a question's mark an answer earns, 0 to 1: a keyed written answer earns its share
 * of the key's points; any other answer its outcome's points (a half for partly right).
 */
export function credit(item: QuizItem, response: QuizResponse | null | undefined): number {
  const key = keyOf(item);
  if (key && response?.kind === 'open' && response.ticks) return ticked(response, key.length).length / key.length;
  return OUTCOME_POINTS[grade(item, response)];
}

/** The key points an answer was marked with: how many of how many, for a keyed question that has been marked. */
export function pointsOf(item: QuizItem, response: QuizResponse | null | undefined): { got: number; of: number } | null {
  const key = keyOf(item);
  if (!key || response?.kind !== 'open' || !response.ticks) return null;
  return { got: ticked(response, key.length).length, of: key.length };
}

export interface Score {
  /** 0..1 */
  ratio: number;
  points: number;
  counts: Record<Outcome, number>;
}

/** The score of answers given only as outcomes: each earns its outcome's points. */
export function score(outcomes: readonly Outcome[], total = outcomes.length): Score {
  const counts: Record<Outcome, number> = {
    correct: 0,
    partial: 0,
    wrong: 0,
    skipped: 0,
  };
  outcomes.forEach((o) => counts[o]++);
  counts.skipped += Math.max(0, total - outcomes.length);
  const points = outcomes.reduce((sum, o) => sum + OUTCOME_POINTS[o], 0);
  return { ratio: total > 0 ? points / total : 0, points, counts };
}

/** The score of an exam: every question weighs the same, and earns its credit (see `credit`). */
export function scoreAnswers(items: readonly QuizItem[], responseAt: (position: number) => QuizResponse | null | undefined): Score {
  const counts: Record<Outcome, number> = {
    correct: 0,
    partial: 0,
    wrong: 0,
    skipped: 0,
  };
  let points = 0;
  items.forEach((item, i) => {
    const response = responseAt(i);
    counts[grade(item, response)]++;
    points += credit(item, response);
  });
  return {
    ratio: items.length > 0 ? points / items.length : 0,
    points,
    counts,
  };
}

/** A score (0..1) as a grade out of 20, to the nearest quarter, as exams are marked. */
export function outOf20(ratio: number): number {
  return Math.round(Math.min(1, Math.max(0, ratio)) * FULL_MARK * 4) / 4;
}

/** Whether a response is complete enough to be submitted. */
export function isAnswered(response: QuizResponse | null | undefined): boolean {
  if (!response) return false;
  return response.kind !== 'choice' || response.selected.length > 0;
}
