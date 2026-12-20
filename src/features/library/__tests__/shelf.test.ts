import { describe, expect, it } from '@jest/globals';

import { seedCatalog } from '@/features/content/seed';

import { hasHelperCards, readingOrder, shelfChapterIds, shelfOf, volumeOf, volumeParts, volumeReading, volumeScope, WHOLE_COURSE } from '../shelf';

const catalog = seedCatalog();
const split = catalog.courses.find((course) => catalog.booksOf(course.id).length > 0);
const whole = catalog.courses.find((course) => catalog.booksOf(course.id).length === 0);

describe('shelfOf', () => {
  it('stands a split course\'s books on the shelf, each with its own chapters', () => {
    if (!split) return;
    const shelf = shelfOf(catalog, split.id);
    expect(shelf.length).toBeGreaterThan(1);
    expect(shelf.every((volume) => !volume.whole && volume.courseId === split.id)).toBe(true);
    // Every chapter of the course stands in exactly one volume.
    expect([...shelfChapterIds(catalog, split.id)].sort()).toEqual([...split.chapterIds].sort());
  });

  it('makes one volume of a course that is not split into books', () => {
    if (!whole) return;
    const shelf = shelfOf(catalog, whole.id);
    expect(shelf).toHaveLength(1);
    expect(shelf[0]).toMatchObject({ id: WHOLE_COURSE, whole: true, title: whole.title, chapterIds: whole.chapterIds });
    expect(volumeOf(catalog, whole.id, WHOLE_COURSE)).toEqual(shelf[0]);
  });

  it('has nothing for a course that is not here', () => {
    expect(shelfOf(catalog, 'no-such-course')).toEqual([]);
    expect(volumeOf(catalog, 'no-such-course', WHOLE_COURSE)).toBeUndefined();
  });
});

describe('a volume', () => {
  it('lists its own parts, with only its own chapters', () => {
    for (const course of catalog.courses) {
      for (const volume of shelfOf(catalog, course.id)) {
        const listed = volumeParts(catalog, volume).flatMap((part) => part.chapters.map((chapter) => chapter.id));
        expect([...listed].sort()).toEqual([...volume.chapterIds].sort());
      }
    }
  });

  it('is reviewed as its book, or as the course when it is the whole course', () => {
    if (split) {
      const [first] = shelfOf(catalog, split.id);
      expect(volumeScope(first)).toEqual({ type: 'book', courseId: split.id, bookId: first.id });
      expect(volumeScope(first, true)).toEqual({ type: 'book', courseId: split.id, bookId: first.id, core: true });
    }
    if (whole) {
      const [only] = shelfOf(catalog, whole.id);
      expect(volumeScope(only, true)).toEqual({ type: 'course', id: whole.id });
      expect(hasHelperCards(catalog, only)).toBe(false);
    }
  });

  it('reads on inside itself: an open chapter of another volume does not pull it away', () => {
    if (!split) return;
    const [first, second] = shelfOf(catalog, split.id).filter((volume) => volume.kind !== 'glossary');
    if (!first || !second) return;
    const marks = new Map([[second.chapterIds[0], { openedAt: 5, completedAt: null }]]);
    expect(volumeReading(first, marks)).toEqual({ chapterId: first.chapterIds[0], kind: 'start' });
    expect(volumeReading(second, marks)).toEqual({ chapterId: second.chapterIds[0], kind: 'continue' });
  });
});

describe('readingOrder', () => {
  const withNotes = catalog.courses.find((course) => shelfOf(catalog, course.id).some((volume) => volume.kind === 'jozve'));

  it("keeps to the professor's notes while one of them is unread, even after a book chapter was opened", () => {
    if (!withNotes) return;
    const notes = shelfOf(catalog, withNotes.id).filter((volume) => volume.kind === 'jozve').flatMap((volume) => volume.chapterIds);
    const bookChapter = shelfOf(catalog, withNotes.id).find((volume) => volume.kind === 'book')?.chapterIds[0];
    const marks = new Map(bookChapter ? [[bookChapter, { chapterId: bookChapter, openedAt: 5, completedAt: null }]] : []);
    expect(readingOrder(catalog, withNotes.id, marks)).toEqual(notes);
    expect(volumeReading({ ...shelfOf(catalog, withNotes.id)[0] }, marks)?.chapterId).toBe(notes[0]);
  });

  it('reads the whole shelf once the notes are read', () => {
    if (!withNotes) return;
    const notes = shelfOf(catalog, withNotes.id).filter((volume) => volume.kind === 'jozve').flatMap((volume) => volume.chapterIds);
    const marks = new Map(notes.map((id) => [id, { chapterId: id, openedAt: 1, completedAt: 2 }]));
    expect(readingOrder(catalog, withNotes.id, marks)).toEqual(shelfChapterIds(catalog, withNotes.id));
  });
});
