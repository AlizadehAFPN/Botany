import { describe, expect, it } from '@jest/globals';

import { credit, grade, gradeOfTicks, isAnswered, outOf20, pointsOf, score, scoreAnswers, tickResponse } from '../grading';
import type { ChoiceItem, OpenItem, QuizResponse, TrueFalseItem } from '../types';

const base = { sourceId: 'q', origin: 'bank' as const, chapterId: 'c', prompt: [], explanation: [] };
const single: ChoiceItem = { ...base, kind: 'choice', options: [[], [], [], []], correct: [2] };
const multi: ChoiceItem = { ...base, kind: 'choice', options: [[], [], [], []], correct: [0, 3] };
const tf: TrueFalseItem = { ...base, kind: 'truefalse', answer: false };
const open: OpenItem = { ...base, kind: 'open', answer: [] };
/** A written question whose mark key has four points. */
const keyed: OpenItem = { ...base, kind: 'open', answer: [], key: [[], [], [], []] };

describe('grade', () => {
  it('grades single-answer choice questions', () => {
    expect(grade(single, { kind: 'choice', selected: [2] })).toBe('correct');
    expect(grade(single, { kind: 'choice', selected: [1] })).toBe('wrong');
    expect(grade(single, { kind: 'choice', selected: [] })).toBe('skipped');
    expect(grade(single, null)).toBe('skipped');
  });

  it('gives partial credit for an incomplete but correct multi-answer selection', () => {
    expect(grade(multi, { kind: 'choice', selected: [3, 0] })).toBe('correct');
    expect(grade(multi, { kind: 'choice', selected: [0] })).toBe('partial');
    expect(grade(multi, { kind: 'choice', selected: [0, 1] })).toBe('wrong');
  });

  it('grades true/false and uses the self-grade for open questions', () => {
    expect(grade(tf, { kind: 'truefalse', value: false })).toBe('correct');
    expect(grade(tf, { kind: 'truefalse', value: true })).toBe('wrong');
    expect(grade(open, { kind: 'open', selfGrade: 'partial' })).toBe('partial');
  });

  it('treats a response of the wrong kind as unanswered', () => {
    expect(grade(tf, { kind: 'choice', selected: [0] })).toBe('skipped');
  });
});

describe('score', () => {
  it('weights partial answers as half and counts missing ones as skipped', () => {
    const result = score(['correct', 'partial', 'wrong'], 4);
    expect(result.points).toBe(1.5);
    expect(result.ratio).toBe(1.5 / 4);
    expect(result.counts).toEqual({ correct: 1, partial: 1, wrong: 1, skipped: 1 });
  });

  it('handles an empty exam', () => {
    expect(score([]).ratio).toBe(0);
  });
});

describe('isAnswered', () => {
  it('requires at least one selected option for choice questions', () => {
    expect(isAnswered({ kind: 'choice', selected: [] })).toBe(false);
    expect(isAnswered({ kind: 'choice', selected: [1] })).toBe(true);
    expect(isAnswered({ kind: 'truefalse', value: false })).toBe(true);
    expect(isAnswered(null)).toBe(false);
  });
});

describe('mark keys', () => {
  it('grades a keyed answer by its ticks: all, some or none', () => {
    expect(grade(keyed, tickResponse([0, 1, 2, 3], 4))).toBe('correct');
    expect(grade(keyed, tickResponse([1], 4))).toBe('partial');
    expect(grade(keyed, tickResponse([], 4))).toBe('wrong');
    expect(grade(keyed, null)).toBe('skipped');
  });

  it('follows the ticks, not a stored self-grade that disagrees with them', () => {
    expect(grade(keyed, { kind: 'open', selfGrade: 'correct', ticks: [0] })).toBe('partial');
  });

  it('uses the self-grade of a keyed question answered without ticks (an older answer)', () => {
    expect(grade(keyed, { kind: 'open', selfGrade: 'partial' })).toBe('partial');
    expect(credit(keyed, { kind: 'open', selfGrade: 'partial' })).toBe(0.5);
  });

  it('gives a keyed answer its share of the points', () => {
    expect(credit(keyed, tickResponse([0, 2, 3], 4))).toBe(0.75);
    expect(credit(keyed, tickResponse([], 4))).toBe(0);
    // A question without a key keeps the outcome's points.
    expect(credit(open, { kind: 'open', selfGrade: 'partial' })).toBe(0.5);
    expect(credit(single, { kind: 'choice', selected: [2] })).toBe(1);
  });

  it('ignores repeated and out-of-range ticks', () => {
    const response: QuizResponse = { kind: 'open', selfGrade: 'correct', ticks: [1, 1, 7, -1] };
    expect(credit(keyed, response)).toBe(0.25);
    expect(pointsOf(keyed, response)).toEqual({ got: 1, of: 4 });
  });

  it('builds sorted, unique ticks with the grade they make', () => {
    expect(tickResponse([3, 1, 3], 4)).toEqual({ kind: 'open', selfGrade: 'partial', ticks: [1, 3] });
    expect(gradeOfTicks(2, 2)).toBe('correct');
  });

  it('reports points only for keyed questions that were marked', () => {
    expect(pointsOf(open, { kind: 'open', selfGrade: 'correct' })).toBeNull();
    expect(pointsOf(keyed, null)).toBeNull();
    expect(pointsOf(keyed, tickResponse([0, 1], 4))).toEqual({ got: 2, of: 4 });
  });
});

describe('scoreAnswers', () => {
  it('weighs every question the same and adds up their credit', () => {
    const items = [keyed, open, single, tf];
    const responses: (QuizResponse | null)[] = [
      tickResponse([0, 1, 2], 4),
      { kind: 'open', selfGrade: 'partial' },
      { kind: 'choice', selected: [2] },
      null,
    ];
    const result = scoreAnswers(items, (i) => responses[i]);
    expect(result.points).toBe(0.75 + 0.5 + 1 + 0);
    expect(result.ratio).toBe(2.25 / 4);
    expect(result.counts).toEqual({ correct: 1, partial: 2, wrong: 0, skipped: 1 });
  });

  it('handles an empty exam', () => {
    expect(scoreAnswers([], () => null).ratio).toBe(0);
  });
});

describe('outOf20', () => {
  it('turns a score into a grade out of 20, to the nearest quarter', () => {
    expect(outOf20(1)).toBe(20);
    expect(outOf20(0)).toBe(0);
    expect(outOf20(2.25 / 4)).toBe(11.25);
    expect(outOf20(0.7333)).toBe(14.75);
    expect(outOf20(1.2)).toBe(20);
  });
});
