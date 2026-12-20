/**
 * A course split into books (its sources): compileBooks in src/compile.ts. Plain Node tests, like
 * the others here:
 *
 *   node --import tsx --test packages/content-core/test/books.node.ts
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { compileCourse, Problems, type ChapterSource, type CourseSource, type PartSource } from '../src/compile';
import type { BookFile } from '../src/schema';

const chapter = (localId: string): ChapterSource => ({
  localId,
  title: localId,
  summary: `# ${localId}\n\nمتن.`,
  assetDir: 'c',
  order: 0,
  sortName: localId,
  cards: [],
  questions: [],
  figures: [],
  file: `c/${localId}/summary.md`,
});

const jozve: BookFile = { id: 'jozve', kind: 'jozve', title: 'جزوه' };
const main: BookFile = { id: 'main', kind: 'book', title: 'کتاب' };

function compile(parts: PartSource[]) {
  const source: CourseSource = {
    id: 'course',
    title: 'درس',
    kind: 'course',
    assetDir: 'c',
    parts,
    chapters: ['a', 'b', 'c', 'd'].map(chapter),
    file: 'c/course.yml',
  };
  const problems = new Problems();
  const compiled = compileCourse(source, { problems, image: () => undefined });
  return { compiled, problems };
}

describe('books', () => {
  test('parts that share a book make one book, in first-appearance order', () => {
    const { compiled, problems } = compile([
      { title: 'ج۱', chapters: ['a'], book: jozve },
      { title: 'ک', chapters: ['b', 'c'], book: main },
      { title: 'ج۲', chapters: ['d'], book: { ...jozve } },
    ]);
    assert.deepEqual(problems.errors, []);
    const books = compiled.course.books ?? [];
    assert.deepEqual(books.map((b) => b.id), ['jozve', 'main']);
    assert.deepEqual(books[0].partIndexes, [0, 2]);
    assert.deepEqual(books[0].chapterIds, ['course.a', 'course.d']);
    assert.deepEqual(compiled.course.parts.map((p) => p.bookId), ['jozve', 'main', 'jozve']);
    assert.equal(compiled.chapters.find((c) => c.id === 'course.c')?.bookId, 'main');
  });

  test('a course without books has none, and its chapters name none', () => {
    const { compiled, problems } = compile([{ title: 'همه', chapters: ['a', 'b', 'c', 'd'] }]);
    assert.deepEqual(problems.errors, []);
    assert.equal(compiled.course.books, undefined);
    assert.ok(compiled.chapters.every((c) => c.bookId === undefined));
  });

  test('either every part names a book or none does', () => {
    const { problems } = compile([
      { title: 'ج', chapters: ['a', 'b'], book: jozve },
      { title: 'بی‌کتاب', chapters: ['c', 'd'] },
    ]);
    assert.equal(problems.errors.length, 1);
  });

  test('one book id described two ways is an error', () => {
    const { problems } = compile([
      { title: 'ج۱', chapters: ['a', 'b'], book: jozve },
      { title: 'ج۲', chapters: ['c', 'd'], book: { ...jozve, title: 'جزوهٔ دیگر' } },
    ]);
    assert.equal(problems.errors.length, 1);
  });
});
