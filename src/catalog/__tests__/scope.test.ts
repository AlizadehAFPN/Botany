import { describe, expect, it } from '@jest/globals';

import { seedCatalog } from '@/features/content/seed';

import { ALL, decodeScope, encodeScope, HELPER_TAG, scopeCards, scopeChapterIds, scopeTitle, type Scope } from '../scope';

/** The courses bundled with the app. */
const catalog = seedCatalog();
const grouped = catalog.courses.find((c) => c.parts.length > 0);

describe('scope', () => {
  it('round-trips every kind through a route param', () => {
    const course = catalog.courses[0];
    const scopes: Scope[] = [ALL, { type: 'course', id: course.id }, { type: 'chapter', id: course.chapterIds[0] }];
    if (grouped) scopes.push({ type: 'part', courseId: grouped.id, index: grouped.parts.length - 1 });
    for (const scope of scopes) expect(decodeScope(catalog, encodeScope(scope))).toEqual(scope);
  });

  it('falls back to everything for a param it does not know', () => {
    expect(decodeScope(catalog, undefined)).toEqual(ALL);
    expect(decodeScope(catalog, 'course:no-such-course')).toEqual(ALL);
    expect(decodeScope(catalog, 'part:no-such-course:0')).toEqual(ALL);
    expect(decodeScope(catalog, 'nonsense')).toEqual(ALL);
  });

  it('a part covers its own chapters and carries its own title', () => {
    if (!grouped) return;
    const scope: Scope = { type: 'part', courseId: grouped.id, index: 0 };
    expect(scopeChapterIds(catalog, scope)).toEqual(grouped.parts[0].chapterIds);
    expect(scopeTitle(catalog, scope, 'all')).toBe(grouped.parts[0].title);
  });

  it('rejects a part index outside the course', () => {
    if (!grouped) return;
    expect(decodeScope(catalog, `part:${grouped.id}:${grouped.parts.length}`)).toEqual(ALL);
    expect(decodeScope(catalog, `part:${grouped.id}:-1`)).toEqual(ALL);
    expect(decodeScope(catalog, `part:${grouped.id}:x`)).toEqual(ALL);
  });
});

describe('books', () => {
  const shelved = catalog.courses.find((c) => (c.books?.length ?? 0) > 0);

  it('the bundled plant course is split into books, every chapter in exactly one', () => {
    expect(shelved).toBeDefined();
    const books = shelved!.books!;
    const inBooks = books.flatMap((b) => b.chapterIds);
    expect([...inBooks].sort()).toEqual([...shelved!.chapterIds].sort());
    for (const book of books) {
      for (const id of book.chapterIds) {
        expect(catalog.chapter(id)?.bookId).toBe(book.id);
        expect(catalog.bookOf(id)?.id).toBe(book.id);
      }
      expect(catalog.bookPartsOf(shelved!.id, book.id).flatMap((p) => p.chapters.map((c) => c.id))).toEqual(book.chapterIds);
    }
  });

  it('a book scope round-trips, covers its chapters and can leave helper cards out', () => {
    const book = shelved!.books![0];
    const scope: Scope = { type: 'book', courseId: shelved!.id, bookId: book.id };
    const core: Scope = { ...scope, core: true };
    expect(decodeScope(catalog, encodeScope(scope))).toEqual(scope);
    expect(decodeScope(catalog, encodeScope(core))).toEqual(core);
    expect(scopeChapterIds(catalog, scope)).toEqual(book.chapterIds);
    expect(scopeTitle(catalog, scope, 'all')).toBe(book.title);
    expect(scopeCards(catalog, core).every((c) => !c.tags.includes(HELPER_TAG))).toBe(true);
    expect(decodeScope(catalog, `book:${shelved!.id}:no-such-book`)).toEqual(ALL);
  });
});
