/**
 * Turning a course draft into the snapshot the server publishes. The admin panel and the
 * importer both call this, so a course compiles the same way wherever it is published.
 */
import { compileCourse, Problems } from './compile';
import type { DraftCourse } from './draft';
import { draftToSource } from './draft';
import { findRemoved, readShipped, type Removed } from './guard';
import { contentHashOf, SNAPSHOT_FORMAT, snapshotContent, type CourseSnapshot } from './snapshot';
import { CATALOG_SCHEMA_VERSION } from './types';

export interface BuiltSnapshot {
  /** Null when there are errors: nothing can be published until they are fixed. */
  snapshot: CourseSnapshot | null;
  problems: Problems;
  /**
   * What the previous version had and this one does not (archived, or gone in a rollback).
   * Phones keep their progress on these, but the items disappear from the app.
   */
  removed: Removed[];
}

export async function buildSnapshot(
  draft: DraftCourse,
  options: { version: number; publishedAt: number; previous?: CourseSnapshot | null },
): Promise<BuiltSnapshot> {
  const problems = new Problems();
  const result = draftToSource(draft, problems);
  if (!result) return { snapshot: null, problems, removed: [] };

  const compiled = compileCourse(result.source, {
    problems,
    image: (key) => result.images.get(key),
    describe: (key) => `the course's images (${key})`,
  });
  if (problems.errors.length) return { snapshot: null, problems, removed: [] };

  const content = snapshotContent(compiled);
  const snapshot: CourseSnapshot = {
    format: SNAPSHOT_FORMAT,
    schemaVersion: CATALOG_SCHEMA_VERSION,
    courseId: compiled.course.id,
    version: options.version,
    publishedAt: options.publishedAt,
    contentHash: await contentHashOf(content),
    ...content,
  };
  return { snapshot, problems, removed: options.previous ? removedSince(options.previous, snapshot) : [] };
}

/** Courses, chapters, cards and questions of `previous` that `next` no longer has. */
export function removedSince(previous: CourseSnapshot, next: CourseSnapshot): Removed[] {
  const asCatalog = (s: CourseSnapshot) => ({ courses: [s.course], chapters: s.chapters, cards: s.cards, questions: s.questions });
  const shipped = readShipped(asCatalog(previous));
  return shipped ? findRemoved(shipped, asCatalog(next)) : [];
}
