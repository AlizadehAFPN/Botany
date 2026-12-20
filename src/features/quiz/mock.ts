/**
 * The mock exam («امتحان آزمایشی»): the professor's kind of exam, tried at home. Written
 * questions only, from the chapters of a volume that have been read, against the clock, marked
 * point by point with their keys and graded out of 20. Questions answered badly before come up
 * more often (the exam's `weak` focus).
 */
import type { Catalog } from '@/catalog/catalog';
import type { ReadingMark } from '@/features/reader/next';
import { randomSeed } from '@/lib/random';

import type { ExamConfig } from './types';

/** How many questions a mock exam asks, when there are that many to ask. */
export const MOCK_QUESTIONS = 10;
/** Minutes allowed for each question: about what writing a full answer takes. */
export const MINUTES_PER_QUESTION = 6;

export interface MockPlan {
  /** The volume's chapters that have been read and have written questions. */
  chapterIds: string[];
  /** Written questions in those chapters. */
  available: number;
  /** Questions the exam will ask. */
  count: number;
  minutes: number;
}

/** What a mock exam over these chapters would be now, given what has been read. */
export function mockPlan(catalog: Catalog, chapterIds: readonly string[], marks: ReadonlyMap<string, ReadingMark>): MockPlan {
  const read = chapterIds.filter((id) => marks.get(id)?.completedAt != null);
  const written = (id: string) => catalog.questionsIn([id]).filter((q) => q.type === 'open').length;
  const withQuestions = read.filter((id) => written(id) > 0);
  const available = withQuestions.reduce((sum, id) => sum + written(id), 0);
  const count = Math.min(MOCK_QUESTIONS, available);
  return {
    chapterIds: withQuestions,
    available,
    count,
    minutes: count * MINUTES_PER_QUESTION,
  };
}

/** The exam to create for a plan: `scope` names the volume, so its mock exams can be found again. */
export function mockConfig(plan: MockPlan, scope: string, seed = randomSeed()): ExamConfig {
  return {
    chapterIds: plan.chapterIds,
    count: plan.count,
    sources: { bank: true, cards: false },
    focus: 'weak',
    timeLimit: plan.minutes,
    feedback: 'end',
    seed,
    mock: scope,
  };
}
