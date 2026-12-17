import { describe, expect, it } from '@jest/globals';

import type { Flashcard, RichText } from '@/catalog/types';
import { createRng } from '@/lib/random';

import { canBecomeChoice, fromCard, reshuffle, shuffleChoice } from '../materialize';
import type { ChoiceItem } from '../types';

function text(value: string): RichText {
  return [{ type: 'paragraph', content: [{ text: value }] }];
}

function card(id: string, back: string, extra: Partial<Flashcard> = {}): Flashcard {
  return {
    id,
    courseId: 'course',
    chapterId: 'course.ch1',
    front: text(`front ${id}`),
    back: text(back),
    backText: back,
    backHasImage: false,
    tags: [],
    quiz: true,
    distractors: [],
    ...extra,
  };
}

const pool = [card('a', 'شن'), card('b', 'سیلت'), card('c', 'رس'), card('d', 'لوم'), card('e', 'شن')];

describe('fromCard', () => {
  it('builds a 4-option question with the card answer as the only correct option', () => {
    const item = fromCard(pool[0], pool, createRng(7));
    expect(item.kind).toBe('choice');
    const choice = item as ChoiceItem;
    expect(choice.options).toHaveLength(4);
    expect(choice.correct).toHaveLength(1);
    expect(choice.options[choice.correct[0]]).toEqual(pool[0].back);
  });

  it('never uses a distractor identical to the answer', () => {
    for (let seed = 1; seed < 30; seed++) {
      const choice = fromCard(pool[0], pool, createRng(seed)) as ChoiceItem;
      const wrong = choice.options.filter((_, i) => !choice.correct.includes(i));
      expect(wrong).not.toContainEqual(pool[0].back);
    }
  });

  it('prefers the author-written distractors', () => {
    const own = card('x', 'جواب', { distractors: [text('غلط ۱'), text('غلط ۲'), text('غلط ۳')] });
    const choice = fromCard(own, pool, createRng(3)) as ChoiceItem;
    const wrong = choice.options.filter((_, i) => !choice.correct.includes(i));
    expect(wrong).toEqual(expect.arrayContaining([text('غلط ۱'), text('غلط ۲'), text('غلط ۳')]));
  });

  it('falls back to an open question when it cannot be multiple choice', () => {
    expect(fromCard(card('n', 'x', { quiz: false }), pool, createRng(1)).kind).toBe('open');
    expect(fromCard(card('i', 'x', { backHasImage: true }), pool, createRng(1)).kind).toBe('open');
    expect(fromCard(card('lonely', 'x'), [], createRng(1)).kind).toBe('open');
  });

  it('is deterministic for a seed', () => {
    expect(fromCard(pool[1], pool, createRng(42))).toEqual(fromCard(pool[1], pool, createRng(42)));
  });
});

describe('canBecomeChoice', () => {
  it('rejects long answers', () => {
    expect(canBecomeChoice(card('l', 'x'.repeat(141)))).toBe(false);
    expect(canBecomeChoice(card('s', 'x'.repeat(140)))).toBe(true);
  });
});

describe('shuffleChoice / reshuffle', () => {
  const item: ChoiceItem = {
    sourceId: 'q',
    origin: 'bank',
    chapterId: 'c',
    prompt: [],
    explanation: [],
    kind: 'choice',
    options: [text('0'), text('1'), text('2'), text('3')],
    correct: [1, 3],
  };

  it('remaps the correct indexes to the shuffled options', () => {
    const shuffled = shuffleChoice(item, createRng(5));
    expect(shuffled.correct.map((i) => shuffled.options[i])).toEqual(
      expect.arrayContaining([text('1'), text('3')]),
    );
    expect(shuffled.correct).toHaveLength(2);
  });

  it('keeps the order when no rng is given', () => {
    expect(shuffleChoice(item, null)).toBe(item);
  });

  it('keeps every item when reshuffling', () => {
    const items = [item, { ...item, sourceId: 'q2' }];
    expect(reshuffle(items, 9).map((i) => i.sourceId).sort()).toEqual(['q', 'q2']);
  });
});
