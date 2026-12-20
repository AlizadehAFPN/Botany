/**
 * A Scope is "which part of the content" a study session or exam covers.
 * It is serialisable to a single route param, e.g. `course:soil-basics`.
 */
import type { Catalog } from './catalog';
import type { Flashcard } from './types';

/**
 * Tag of a card in the jozve that does not come from the jozve itself but from a book, to help
 * understand a jozve point. A book scope with `core` leaves these out ("only the jozve").
 */
export const HELPER_TAG = 'کمک';

export type Scope =
  | { type: 'all' }
  | { type: 'course'; id: string }
  /** One part of a course in parts: `index` is its place in `catalog.partsOf(courseId)`. */
  | { type: 'part'; courseId: string; index: number }
  | { type: 'chapter'; id: string }
  /** One book (source) of a course. `core`: only the book's own cards, without helper cards. */
  | { type: 'book'; courseId: string; bookId: string; core?: boolean };

export const ALL: Scope = { type: 'all' };

export function encodeScope(scope: Scope): string {
  switch (scope.type) {
    case 'all':
      return 'all';
    case 'part':
      return `part:${scope.courseId}:${scope.index}`;
    case 'book':
      return `book:${scope.courseId}:${scope.bookId}${scope.core ? ':core' : ''}`;
    default:
      return `${scope.type}:${scope.id}`;
  }
}

export function decodeScope(catalog: Catalog, value: string | string[] | undefined): Scope {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || raw === 'all') return ALL;
  const sep = raw.indexOf(':');
  const type = raw.slice(0, sep);
  const id = raw.slice(sep + 1);
  if (type === 'course' && catalog.course(id)) return { type, id };
  if (type === 'chapter' && catalog.chapter(id)) return { type, id };
  if (type === 'part') {
    // The index is what follows the last colon, whatever the course's id holds.
    const last = id.lastIndexOf(':');
    const courseId = id.slice(0, last);
    const index = Number(id.slice(last + 1));
    const course = last > 0 ? catalog.course(courseId) : undefined;
    if (course && Number.isInteger(index) && index >= 0 && index < course.parts.length) return { type, courseId, index };
  }
  if (type === 'book') {
    // Course and book ids are slugs, so they hold no colon.
    const [courseId = '', bookId = '', flag] = id.split(':');
    if (catalog.book(courseId, bookId)) return flag === 'core' ? { type, courseId, bookId, core: true } : { type, courseId, bookId };
  }
  return ALL;
}

/** The chapter ids a scope covers, in content order. */
export function scopeChapterIds(catalog: Catalog, scope: Scope): string[] {
  switch (scope.type) {
    case 'all':
      return catalog.allChapterIds();
    case 'course':
      return catalog.course(scope.id)?.chapterIds ?? [];
    case 'part':
      return catalog.course(scope.courseId)?.parts[scope.index]?.chapterIds.filter((id) => catalog.chapter(id)) ?? [];
    case 'chapter':
      return catalog.chapter(scope.id) ? [scope.id] : [];
    case 'book':
      return catalog.book(scope.courseId, scope.bookId)?.chapterIds.filter((id) => catalog.chapter(id)) ?? [];
  }
}

/** The cards a scope covers, in content order: its chapters' cards, less helper cards for a `core` book scope. */
export function scopeCards(catalog: Catalog, scope: Scope): Flashcard[] {
  const cards = catalog.cardsIn(scopeChapterIds(catalog, scope));
  return scope.type === 'book' && scope.core ? cards.filter((c) => !c.tags.includes(HELPER_TAG)) : cards;
}

/** A human title for the scope ("همهٔ درس‌ها", a course title, a part title or a chapter title). */
export function scopeTitle(catalog: Catalog, scope: Scope, allLabel: string): string {
  switch (scope.type) {
    case 'all':
      return allLabel;
    case 'course':
      return catalog.course(scope.id)?.title ?? allLabel;
    case 'part':
      return catalog.course(scope.courseId)?.parts[scope.index]?.title ?? allLabel;
    case 'chapter':
      return catalog.chapter(scope.id)?.title ?? allLabel;
    case 'book':
      return catalog.book(scope.courseId, scope.bookId)?.title ?? allLabel;
  }
}
