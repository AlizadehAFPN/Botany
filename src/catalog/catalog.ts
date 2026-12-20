/**
 * Read-only access to the courses on this phone.
 *
 * A Catalog is built from the published snapshot of every course the user studies (bundled
 * with the app, or downloaded by sync) and never changes; when sync installs new content a new
 * Catalog replaces it (store.ts). Everything the UI needs to know about *content* comes from
 * here; what the user has *done* (reviews, exams, reading) lives in the SQLite database.
 */
import type { CourseSnapshot, SnapshotImage } from './snapshot';

import type { Chapter, Course, CourseBook, CoursePart, FigureLabels, Flashcard, Question } from './types';

/** What an image component can show: a bundled image, or a file on the phone. */
export type ImageSource = number | { uri: string };

/** Finds the file of an image by its fingerprint; undefined when it is not on this phone. */
export type ImageResolver = (image: SnapshotImage) => ImageSource | undefined;

function indexById<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

/** A short, stable fingerprint of a string (two 32-bit FNV-1a hashes), for display and comparison only. */
function shortHash(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return ((a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
}

export class Catalog {
  /** Which version of which course, in order, and how many images are missing: equal keys mean equal catalogs. */
  readonly key: string;
  /** The key, in short (shown in settings): changes whenever any course on the phone changes. */
  readonly contentHash: string;
  readonly courses: readonly Course[];
  /** Installed version of each course. */
  readonly versions: ReadonlyMap<string, { version: number; contentHash: string }>;

  private readonly coursesById: Map<string, Course>;
  private readonly chaptersById: Map<string, Chapter>;
  private readonly cardsById: Map<string, Flashcard>;
  private readonly questionsById: Map<string, Question>;
  private readonly figures: Record<string, FigureLabels>;
  /** Every image of these courses that is on the phone, by asset key. */
  private readonly images: Map<string, ImageSource>;

  readonly totals: { courses: number; chapters: number; cards: number; questions: number };

  /** `snapshots` in library order. */
  constructor(snapshots: readonly CourseSnapshot[], resolveImage: ImageResolver = () => undefined) {
    this.courses = snapshots.map((s) => s.course);
    const chapters = snapshots.flatMap((s) => s.chapters);
    const cards = snapshots.flatMap((s) => s.cards);
    const questions = snapshots.flatMap((s) => s.questions);
    this.coursesById = indexById([...this.courses]);
    this.chaptersById = indexById(chapters);
    this.cardsById = indexById(cards);
    this.questionsById = indexById(questions);
    this.figures = Object.assign({}, ...snapshots.map((s) => s.figures)) as Record<string, FigureLabels>;
    this.images = new Map();
    let missing = 0;
    for (const s of snapshots) {
      for (const [asset, image] of Object.entries(s.images)) {
        const source = resolveImage(image);
        if (source === undefined) missing++;
        else this.images.set(asset, source);
      }
    }
    this.versions = new Map(snapshots.map((s) => [s.courseId, { version: s.version, contentHash: s.contentHash }]));
    const content = snapshots.map((s) => `${s.courseId}@${s.version}:${s.contentHash}`).join('|');
    this.key = missing > 0 ? `${content}|missing:${missing}` : content;
    this.contentHash = shortHash(content);
    this.totals = { courses: this.courses.length, chapters: chapters.length, cards: cards.length, questions: questions.length };
  }

  course(id: string): Course | undefined {
    return this.coursesById.get(id);
  }

  chapter(id: string): Chapter | undefined {
    return this.chaptersById.get(id);
  }

  card(id: string): Flashcard | undefined {
    return this.cardsById.get(id);
  }

  question(id: string): Question | undefined {
    return this.questionsById.get(id);
  }

  chaptersOf(courseId: string): Chapter[] {
    return (this.course(courseId)?.chapterIds ?? []).flatMap((id) => this.chapter(id) ?? []);
  }

  /**
   * The course's chapters grouped by part (the book's contents). A course without
   * parts comes back as one untitled group, so screens can always render groups.
   */
  partsOf(courseId: string): { title: string | null; chapters: Chapter[] }[] {
    const course = this.course(courseId);
    if (!course) return [];
    if (course.parts.length === 0) return [{ title: null, chapters: this.chaptersOf(courseId) }];
    return course.parts.map((part) => ({
      title: part.title,
      chapters: part.chapterIds.flatMap((id) => this.chapter(id) ?? []),
    }));
  }

  /** The course's books (its sources, shelf order); empty when the course is not split into books. */
  booksOf(courseId: string): CourseBook[] {
    return this.course(courseId)?.books ?? [];
  }

  book(courseId: string, bookId: string): CourseBook | undefined {
    return this.booksOf(courseId).find((b) => b.id === bookId);
  }

  /** The book a chapter is in, if its course is split into books. */
  bookOf(chapterId: string): CourseBook | undefined {
    const chapter = this.chapter(chapterId);
    return chapter?.bookId ? this.book(chapter.courseId, chapter.bookId) : undefined;
  }

  /** A book's chapters grouped by its parts, like partsOf for the whole course. */
  bookPartsOf(courseId: string, bookId: string): { title: string; chapters: Chapter[] }[] {
    const course = this.course(courseId);
    const book = this.book(courseId, bookId);
    if (!course || !book) return [];
    return book.partIndexes.flatMap((i) => {
      const part = course.parts[i];
      return part ? [{ title: part.title, chapters: part.chapterIds.flatMap((id) => this.chapter(id) ?? []) }] : [];
    });
  }

  /** The part a chapter belongs to, if its course is grouped. */
  partOf(chapterId: string): CoursePart | undefined {
    const chapter = this.chapter(chapterId);
    return chapter ? this.course(chapter.courseId)?.parts.find((p) => p.chapterIds.includes(chapterId)) : undefined;
  }

  allChapterIds(): string[] {
    return this.courses.flatMap((c) => c.chapterIds);
  }

  /** Cards of the given chapters, in content order. */
  cardsIn(chapterIds: readonly string[]): Flashcard[] {
    return chapterIds.flatMap((id) => this.chapter(id)?.cardIds ?? []).flatMap((id) => this.card(id) ?? []);
  }

  /** Bank questions of the given chapters, in content order. */
  questionsIn(chapterIds: readonly string[]): Question[] {
    return chapterIds.flatMap((id) => this.chapter(id)?.questionIds ?? []).flatMap((id) => this.question(id) ?? []);
  }

  /** The image for an asset key, or undefined if it is not on this phone. */
  image(asset: string): ImageSource | undefined {
    return this.images.get(asset);
  }

  /** Numbered badges of an interactive figure, if this image has any. */
  figure(asset: string): FigureLabels | undefined {
    return this.figures[asset];
  }

  /** Asset keys of every image that has interactive labels. */
  figureAssets(): string[] {
    return Object.keys(this.figures);
  }
}
