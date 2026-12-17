/**
 * A Scope is "which part of the content" a study session or exam covers.
 * It is serialisable to a single route param, e.g. `course:soil-basics`.
 */
import { catalog } from './catalog';

export type Scope = { type: 'all' } | { type: 'course'; id: string } | { type: 'chapter'; id: string };

export const ALL: Scope = { type: 'all' };

export function encodeScope(scope: Scope): string {
  return scope.type === 'all' ? 'all' : `${scope.type}:${scope.id}`;
}

export function decodeScope(value: string | string[] | undefined): Scope {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || raw === 'all') return ALL;
  const sep = raw.indexOf(':');
  const type = raw.slice(0, sep);
  const id = raw.slice(sep + 1);
  if (type === 'course' && catalog.course(id)) return { type, id };
  if (type === 'chapter' && catalog.chapter(id)) return { type, id };
  return ALL;
}

/** The chapter ids a scope covers, in content order. */
export function scopeChapterIds(scope: Scope): string[] {
  switch (scope.type) {
    case 'all':
      return catalog.allChapterIds();
    case 'course':
      return catalog.course(scope.id)?.chapterIds ?? [];
    case 'chapter':
      return catalog.chapter(scope.id) ? [scope.id] : [];
  }
}

/** A human title for the scope ("همهٔ درس‌ها", a course title, or a chapter title). */
export function scopeTitle(scope: Scope, allLabel: string): string {
  switch (scope.type) {
    case 'all':
      return allLabel;
    case 'course':
      return catalog.course(scope.id)?.title ?? allLabel;
    case 'chapter':
      return catalog.chapter(scope.id)?.title ?? allLabel;
  }
}
