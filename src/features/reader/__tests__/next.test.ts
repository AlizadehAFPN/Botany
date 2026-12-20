import { describe, expect, it } from '@jest/globals';

import { chaptersToRead, isGlossary, nextReading, type ReadingMark } from '../next';

const courses = [{ chapterIds: ['a1', 'a2', 'a3'] }, { chapterIds: ['b1', 'b2'] }];

function marks(entries: Record<string, Partial<ReadingMark>>): Map<string, ReadingMark> {
  return new Map(Object.entries(entries).map(([id, m]) => [id, { openedAt: null, completedAt: null, ...m }]));
}

describe('nextReading', () => {
  it('starts at the first chapter when nothing has been opened', () => {
    expect(nextReading(courses, marks({}))).toEqual({ chapterId: 'a1', kind: 'start' });
  });

  it('continues the chapter opened last while it is unread', () => {
    const m = marks({ a1: { openedAt: 10, completedAt: 11 }, b1: { openedAt: 20 } });
    expect(nextReading(courses, m)).toEqual({ chapterId: 'b1', kind: 'continue' });
  });

  it('moves to the chapter after the one just finished', () => {
    const m = marks({ a1: { openedAt: 10, completedAt: 11 } });
    expect(nextReading(courses, m)).toEqual({ chapterId: 'a2', kind: 'next' });
  });

  it('comes back to an earlier unread chapter of the same course', () => {
    const m = marks({ a3: { openedAt: 30, completedAt: 31 }, a2: { completedAt: 5 } });
    expect(nextReading(courses, m)).toEqual({ chapterId: 'a1', kind: 'next' });
  });

  it('goes on to another course when the last one is finished', () => {
    const m = marks({ b1: { openedAt: 1, completedAt: 2 }, b2: { openedAt: 3, completedAt: 4 } });
    expect(nextReading(courses, m)).toEqual({ chapterId: 'a1', kind: 'next' });
  });

  it('skips chapters marked as read without being opened here', () => {
    expect(nextReading(courses, marks({ a1: { completedAt: 3 } }))).toEqual({ chapterId: 'a2', kind: 'start' });
  });

  it('ignores chapters that are no longer on the phone', () => {
    const m = marks({ gone: { openedAt: 99 } });
    expect(nextReading(courses, m)).toEqual({ chapterId: 'a1', kind: 'start' });
  });

  it('has nothing to offer once everything is read', () => {
    const all = Object.fromEntries(['a1', 'a2', 'a3', 'b1', 'b2'].map((id) => [id, { openedAt: 1, completedAt: 2 }]));
    expect(nextReading(courses, marks(all))).toBeNull();
  });

  it('answers for one course on its own', () => {
    const m = marks({ a1: { openedAt: 50 }, b1: { openedAt: 10, completedAt: 11 } });
    expect(nextReading([courses[1]], m)).toEqual({ chapterId: 'b2', kind: 'next' });
  });

  describe('a course with a glossary', () => {
    const withTerms = [{ chapterIds: ['plant.a1', 'plant.a2', 'plant.terms'] }, { chapterIds: ['chem.b1'] }];

    it('goes on to another course instead of offering the glossary', () => {
      const m = marks({ 'plant.a1': { completedAt: 1 }, 'plant.a2': { openedAt: 5, completedAt: 6 } });
      expect(nextReading(withTerms, m)).toEqual({ chapterId: 'chem.b1', kind: 'next' });
    });

    it('does not continue the glossary when it was opened last', () => {
      const m = marks({ 'plant.a1': { openedAt: 5 }, 'plant.terms': { openedAt: 9 } });
      expect(nextReading(withTerms, m)).toEqual({ chapterId: 'plant.a1', kind: 'continue' });
    });

    it('does not start at a glossary that comes first', () => {
      expect(nextReading([{ chapterIds: ['plant.terms', 'plant.a1'] }], marks({}))).toEqual({ chapterId: 'plant.a1', kind: 'start' });
    });

    it('has nothing to offer when only the glossary is left', () => {
      const m = marks({ 'plant.a1': { completedAt: 1 }, 'plant.a2': { openedAt: 5, completedAt: 6 } });
      expect(nextReading([withTerms[0]], m)).toBeNull();
    });
  });
});

describe('the glossary', () => {
  it('is the chapter whose own id is terms, in any course', () => {
    expect(isGlossary('plant-anatomy-physiology.terms')).toBe(true);
    expect(isGlossary('chemistry.terms')).toBe(true);
    expect(isGlossary('plant-anatomy-physiology.nucleus')).toBe(false);
    expect(isGlossary('plant.terms-extra')).toBe(false);
  });

  it('is left out of the chapters to read, which keep their order', () => {
    expect(chaptersToRead(['p.a1', 'p.terms', 'p.a2'])).toEqual(['p.a1', 'p.a2']);
  });
});
