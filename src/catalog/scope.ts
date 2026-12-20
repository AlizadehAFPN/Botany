/**
 * A Scope is "which part of the content" a study session or exam covers.
 * It is serialisable to a single route param, e.g. `course:soil-basics`.
 */
import type { Catalog } from './catalog';

export type Scope =
  | { type: 'all' }
  | { type: 'course'; id: string }
  /** One part of a course in parts: `index` is its place in `catalog.partsOf(courseId)`. */
  | { type: 'part'; courseId: string; index: number }
  | { type: 'chapter'; id: string };

export const ALL: Scope = { type: 'all' };

export function encodeScope(scope: Scope): string {
  switch (scope.type) {
    case 'all':
      return 'all';
    case 'part':
      return `part:${scope.courseId}:${scope.index}`;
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
  }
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
  }
}
