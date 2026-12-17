import { describe, expect, it } from '@jest/globals';

import { grade, isAnswered, score } from '../grading';
import type { ChoiceItem, OpenItem, TrueFalseItem } from '../types';

const base = { sourceId: 'q', origin: 'bank' as const, chapterId: 'c', prompt: [], explanation: [] };
const single: ChoiceItem = { ...base, kind: 'choice', options: [[], [], [], []], correct: [2] };
const multi: ChoiceItem = { ...base, kind: 'choice', options: [[], [], [], []], correct: [0, 3] };
const tf: TrueFalseItem = { ...base, kind: 'truefalse', answer: false };
const open: OpenItem = { ...base, kind: 'open', answer: [] };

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
