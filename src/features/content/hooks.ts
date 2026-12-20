/** The course list (which courses there are, which ones this phone studies) and joining or leaving one. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';

import type { CourseSnapshot, ListedCourse } from '@/catalog/snapshot';
import { CATALOG_SCHEMA_VERSION } from '@/catalog/types';
import { queryKeys } from '@/db/queries';
import { withWriteLock } from '@/db/writeLock';

import { refreshCatalog } from './load';
import { seedCourseIds, seedSnapshot } from './seed';
import { loadEnrollments, loadInstalledVersions, loadListing, setEnrolled, type Enrollment } from './storage';

export type CourseFace = Pick<ListedCourse, 'id' | 'kind' | 'title' | 'subtitle' | 'color' | 'chapters' | 'cards' | 'questions' | 'bytes'>;

export interface CourseChoice {
  course: CourseFace;
  enrolled: boolean;
  /** Its content is on this phone (bundled with the app, or downloaded). */
  onPhone: boolean;
  /** The server has a newer version than the phone's. */
  updateWaiting: boolean;
  /** No longer offered: once left, it cannot be joined again. */
  archived: boolean;
}

/** A bundled course, described as the course list describes courses. */
function faceOf(s: CourseSnapshot): CourseFace {
  const { id, kind, title, subtitle, color } = s.course;
  return { id, kind, title, subtitle, color, chapters: s.chapters.length, cards: s.cards.length, questions: s.questions.length, bytes: 0 };
}

/**
 * Every course the user can study, in library order: the server's list once the phone has one,
 * otherwise the courses bundled with the app.
 */
export function courseChoices(
  listing: readonly ListedCourse[],
  enrollments: readonly Enrollment[],
  installed: ReadonlyMap<string, { version: number; contentHash: string }>,
): CourseChoice[] {
  const enrolled = new Map(enrollments.map((e) => [e.courseId, e.enrolled]));
  const local = (id: string) => {
    const seed = seedSnapshot(id);
    return installed.get(id) ?? (seed && seed.schemaVersion === CATALOG_SCHEMA_VERSION ? seed : undefined);
  };
  if (listing.length === 0) {
    return seedCourseIds.flatMap((id) => {
      const seed = seedSnapshot(id)!;
      return [{ course: faceOf(seed), enrolled: enrolled.get(id) ?? false, onPhone: !!local(id), updateWaiting: false, archived: false }];
    });
  }
  return listing.map((c) => {
    const have = local(c.id);
    return {
      course: c,
      enrolled: enrolled.get(c.id) ?? false,
      onPhone: !!have,
      updateWaiting: !!have && have.contentHash !== c.contentHash && c.schemaVersion === CATALOG_SCHEMA_VERSION,
      archived: c.archived,
    };
  });
}

async function loadCourseChoices(db: SQLiteDatabase): Promise<CourseChoice[]> {
  const [listing, enrollments, installed] = await Promise.all([loadListing(db), loadEnrollments(db), loadInstalledVersions(db)]);
  return courseChoices(listing, enrollments, installed);
}

export function useCourseChoices() {
  const db = useSQLiteContext();
  return useQuery({ queryKey: queryKeys.courses, queryFn: () => loadCourseChoices(db) });
}

/**
 * Joins or leaves a course on this phone; the server hears of it at the next sync. A course
 * already on the phone shows up (or goes) at once.
 */
export function useSetEnrolled() {
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ courseId, enrolled }: { courseId: string; enrolled: boolean }) => {
      await withWriteLock(() => setEnrolled(db, courseId, enrolled));
      return refreshCatalog(db);
    },
    onSuccess: (catalogChanged) =>
      // Screens built from the catalog start over when it changed; otherwise only the course list.
      queryClient.invalidateQueries(catalogChanged ? undefined : { queryKey: queryKeys.courses }),
  });
}
