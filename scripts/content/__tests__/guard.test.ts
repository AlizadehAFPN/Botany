import { describe, expect, it } from '@jest/globals';

import { findMovedAcrossCourses, findRemoved, originalCourse, originalHolder, readShipped } from '../guard';

const text = (t: string) => [{ type: 'paragraph', content: [{ text: t }] }];

/** A small previous catalog.json, shaped like the generated one. */
const previous = {
  schemaVersion: 3,
  courses: [{ id: 'plant' }],
  chapters: [
    { id: 'plant.cell', courseId: 'plant', title: 'Cell' },
    { id: 'plant.wall', courseId: 'plant', title: 'Wall' },
  ],
  cards: [
    { id: 'c-1', courseId: 'plant', chapterId: 'plant.cell', front: text('What is a cell?') },
    { id: 'c-2', courseId: 'plant', chapterId: 'plant.wall', front: text('What is the wall made of?') },
  ],
  questions: [{ id: 'q-1', courseId: 'plant', chapterId: 'plant.cell', prompt: text('True or false?') }],
};

const shipped = readShipped(previous)!;

/** The same content as the new build would produce, plus a new course. */
function current() {
  return {
    courses: [{ id: 'plant' }, { id: 'soil' }],
    chapters: [{ id: 'plant.cell' }, { id: 'plant.wall' }, { id: 'soil.formation' }],
    cards: [
      { id: 'c-1', courseId: 'plant' },
      { id: 'c-2', courseId: 'plant' },
      { id: 'c-3', courseId: 'soil' },
    ],
    questions: [{ id: 'q-1', courseId: 'plant' }],
  };
}

const asData = (d: ReturnType<typeof current>) => d as unknown as Parameters<typeof findRemoved>[1];

describe('readShipped', () => {
  it('reads every id of the previous build', () => {
    expect([...shipped.courses]).toEqual(['plant']);
    expect([...shipped.chapters.keys()]).toEqual(['plant.cell', 'plant.wall']);
    expect(shipped.cards.get('c-1')).toEqual({ chapterId: 'plant.cell', courseId: 'plant', label: 'What is a cell?' });
    expect(shipped.questions.get('q-1')?.label).toBe('True or false?');
  });

  it('treats a missing or unusable catalog as a first build', () => {
    expect(readShipped(undefined)).toBeNull();
    expect(readShipped('not json')).toBeNull();
    expect(readShipped({ courses: [], chapters: [], cards: [], questions: [] })).toBeNull();
  });
});

describe('findRemoved', () => {
  it('finds nothing when a new course is added', () => {
    expect(findRemoved(shipped, asData(current()))).toEqual([]);
  });

  it('finds a card whose id was lost (it came back under a new id)', () => {
    const d = current();
    d.cards[0] = { id: 'c-new', courseId: 'plant' };
    expect(findRemoved(shipped, asData(d))).toEqual([{ kind: 'card', id: 'c-1', label: 'What is a cell?' }]);
  });

  it('finds every chapter when a course id changes', () => {
    const d = current();
    d.courses[0] = { id: 'plants' };
    d.chapters = [{ id: 'plants.cell' }, { id: 'plants.wall' }, { id: 'soil.formation' }];
    expect(findRemoved(shipped, asData(d)).map((r) => r.id)).toEqual(['plant', 'plant.cell', 'plant.wall']);
  });

  it('finds a chapter moved into another course (its read marks would be cut off)', () => {
    const d = current();
    d.chapters = [{ id: 'plant.cell' }, { id: 'soil.wall' }, { id: 'soil.formation' }];
    expect(findRemoved(shipped, asData(d)).map((r) => `${r.kind} ${r.id}`)).toEqual(['chapter plant.wall']);
  });

  it('finds a removed question', () => {
    const d = current();
    d.questions = [];
    expect(findRemoved(shipped, asData(d)).map((r) => r.id)).toEqual(['q-1']);
  });
});

describe('findMovedAcrossCourses', () => {
  it('reports cards that now sit in another course', () => {
    const d = current();
    d.cards[1] = { id: 'c-2', courseId: 'soil' };
    expect(findMovedAcrossCourses(shipped, asData(d))).toEqual([{ id: 'c-2', from: 'plant', to: 'soil' }]);
    expect(findMovedAcrossCourses(shipped, asData(current()))).toEqual([]);
  });
});

describe('originalHolder', () => {
  it('names the chapter that had the id in the last build, whichever was read first', () => {
    // A copy in a course that sorts first is read before the original.
    expect(originalHolder(shipped, 'c-1', 'soil.copy', 'plant.cell')).toBe('second');
    expect(originalHolder(shipped, 'c-1', 'plant.cell', 'soil.copy')).toBe('first');
  });

  it('cannot tell for an id the last build did not have', () => {
    expect(originalHolder(shipped, 'c-9', 'plant.cell', 'soil.copy')).toBeNull();
    expect(originalHolder(null, 'c-1', 'plant.cell', 'soil.copy')).toBeNull();
  });
});

describe('originalCourse', () => {
  it('picks the folder whose chapters the last build had under that course id', () => {
    expect(originalCourse(shipped, 'plant', ['formation'], ['cell', 'wall'])).toBe('second');
    expect(originalCourse(shipped, 'plant', ['cell', 'wall'], ['formation'])).toBe('first');
  });

  it('cannot tell a full copy from its original, nor a course the last build did not have', () => {
    expect(originalCourse(shipped, 'plant', ['cell', 'wall'], ['cell', 'wall'])).toBeNull();
    expect(originalCourse(shipped, 'soil', ['a'], ['b'])).toBeNull();
  });
});
