/**
 * A course's shelf: the volumes it is studied from, in shelf order. Pure.
 *
 * A course split into books (`Course.books`: the professor's notes, the books, the glossary)
 * shows each of them. A course that is not split is still one volume on its shelf, made from
 * the course itself, so every course page works the same way: a shelf, a book that opens, its
 * chapters.
 */
import type { Catalog } from '@/catalog/catalog';
import { HELPER_TAG, type Scope } from '@/catalog/scope';
import type { Chapter, CourseBook } from '@/catalog/types';
import { nextReading, type NextReading, type ReadingMark } from '@/features/reader/next';

/** The id, in a route, of the one volume of a course that is not split into books. */
export const WHOLE_COURSE = '_all';

export interface Volume extends CourseBook {
  courseId: string;
  /** The course itself standing as its only volume. */
  whole: boolean;
}

/** The volumes on a course's shelf, in order; empty only for a course this phone does not have. */
export function shelfOf(catalog: Catalog, courseId: string): Volume[] {
  const course = catalog.course(courseId);
  if (!course) return [];
  const books = catalog.booksOf(courseId).filter((book) => book.chapterIds.some((id) => catalog.chapter(id)));
  if (books.length > 0) return books.map((book) => ({ ...book, courseId, whole: false }));
  return [
    {
      id: WHOLE_COURSE,
      kind: 'book',
      title: course.title,
      subtitle: course.subtitle,
      author: course.source,
      color: course.color,
      partIndexes: course.parts.map((_, i) => i),
      chapterIds: course.chapterIds,
      courseId,
      whole: true,
    },
  ];
}

export function volumeOf(catalog: Catalog, courseId: string, bookId: string | undefined): Volume | undefined {
  return shelfOf(catalog, courseId).find((volume) => volume.id === bookId);
}

/** A volume's chapters grouped by its parts; one untitled group when it has no parts. */
export function volumeParts(catalog: Catalog, volume: Volume): { title: string | null; chapters: Chapter[] }[] {
  const parts = volume.whole ? catalog.partsOf(volume.courseId) : catalog.bookPartsOf(volume.courseId, volume.id);
  const filled = parts.filter((part) => part.chapters.length > 0);
  if (filled.length > 0) return filled;
  return [{ title: null, chapters: volume.chapterIds.flatMap((id) => catalog.chapter(id) ?? []) }];
}

/** What a review of this volume covers. `core`: only its own cards, without the helper cards from other sources. */
export function volumeScope(volume: Volume, core = false): Scope {
  if (volume.whole) return { type: 'course', id: volume.courseId };
  return core ? { type: 'book', courseId: volume.courseId, bookId: volume.id, core: true } : { type: 'book', courseId: volume.courseId, bookId: volume.id };
}

/** Whether the volume has helper cards, and so two ways to review it: everything, or only its own. */
export function hasHelperCards(catalog: Catalog, volume: Volume): boolean {
  return !volume.whole && catalog.cardsIn(volume.chapterIds).some((card) => card.tags.includes(HELPER_TAG));
}

/** The course's chapters in shelf order: the first volume's first. */
export function shelfChapterIds(catalog: Catalog, courseId: string): string[] {
  return shelfOf(catalog, courseId).flatMap((volume) => volume.chapterIds.filter((id) => catalog.chapter(id)));
}

/**
 * The chapters a course is read in, for «what to read next» across it. The professor's notes are
 * the spine: while one of their chapters is unread, reading goes on in them only, so a textbook
 * chapter opened once does not pull the day away from the notes. Once they are all read, the
 * whole shelf in order (the books after the notes).
 */
export function readingOrder(catalog: Catalog, courseId: string, marks: ReadonlyMap<string, ReadingMark>): string[] {
  const notes = shelfOf(catalog, courseId)
    .filter((volume) => volume.kind === 'jozve')
    .flatMap((volume) => volume.chapterIds.filter((id) => catalog.chapter(id)));
  if (notes.some((id) => marks.get(id)?.completedAt == null)) return notes;
  return shelfChapterIds(catalog, courseId);
}

/** The chapter to read next in one volume: the same rule as for a course (reader/next.ts), asked of its chapters only. */
export function volumeReading(volume: Volume, marks: ReadonlyMap<string, ReadingMark>): NextReading | null {
  return nextReading([{ chapterIds: volume.chapterIds }], marks);
}
