/**
 * Read-only access to the bundled content.
 *
 * The catalog is loaded once, indexed in memory and never changes while the app
 * runs. Everything the UI needs to know about *content* comes from here; what the
 * user has *done* (reviews, exams, reading) lives in the SQLite database.
 */
import { assets } from './generated/assets';
import {
  CATALOG_SCHEMA_VERSION,
  type CatalogData,
  type Chapter,
  type Course,
  type CoursePart,
  type FigureLabels,
  type Flashcard,
  type Question,
} from './types';

// Loaded with require() so TypeScript does not type-infer a potentially huge JSON file.
const data = require('./generated/catalog.json') as CatalogData;

if (data.schemaVersion !== CATALOG_SCHEMA_VERSION) {
  throw new Error(
    `Generated content is schema v${data.schemaVersion}, the app expects v${CATALOG_SCHEMA_VERSION}. Run \`npm run content\`.`,
  );
}

function indexById<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

class Catalog {
  readonly contentHash = data.contentHash;
  readonly courses: readonly Course[] = data.courses;

  private readonly coursesById = indexById(data.courses);
  private readonly chaptersById = indexById(data.chapters);
  private readonly cardsById = indexById(data.cards);
  private readonly questionsById = indexById(data.questions);

  readonly totals = {
    courses: data.courses.length,
    chapters: data.chapters.length,
    cards: data.cards.length,
    questions: data.questions.length,
  };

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

  /** The image module for an asset key, or undefined if it is not bundled. */
  image(asset: string): number | undefined {
    return assets[asset];
  }

  /** Numbered badges of an interactive figure, if this image has any. */
  figure(asset: string): FigureLabels | undefined {
    return data.figures[asset];
  }

  /** Asset keys of every image that has interactive labels. */
  figureAssets(): string[] {
    return Object.keys(data.figures);
  }
}

export const catalog = new Catalog();
export type { Catalog };
