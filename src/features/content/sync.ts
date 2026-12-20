/**
 * The courses part of a sync:
 *  1. sends the courses joined or left on this phone, and gets the server's course list;
 *  2. downloads every studied course whose content differs from the phone's copy (bundled or
 *     downloaded), then the images it uses that the phone does not have;
 *  3. deletes the courses no longer studied and the images nothing uses any more.
 *
 * A course is installed only once it and all its images are on the phone, so the catalog never
 * shows half a course. Interrupted, the next sync picks up where it stopped (downloaded images
 * stay). Free of React Native imports so it can run under Node in tests.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import { SNAPSHOT_FORMAT, type CourseSnapshot, type ListedCourse, type SnapshotImage } from '@/catalog/snapshot';
import { CATALOG_SCHEMA_VERSION } from '@/catalog/types';
import { withWriteLock } from '@/db/writeLock';
import { SyncError } from '@/features/sync/api';

import { seedSnapshot } from './seed';
import {
  applyServerEnrollments,
  installCourse,
  installedImages,
  loadEnrollments,
  loadInstalledVersions,
  removeUnstudied,
  saveListing,
} from './storage';

export interface EnrollmentChange {
  enroll: string[];
  unenroll: string[];
}

/** What course sync needs from the server; `features/sync/api.ts` implements it over HTTP. */
export interface ContentApi {
  catalog(): Promise<ListedCourse[]>;
  /** Joins and leaves courses; returns the course list after the change. */
  enrollments(change: EnrollmentChange): Promise<ListedCourse[]>;
  snapshot(courseId: string, version: number): Promise<CourseSnapshot>;
  /** Where to download an image from. */
  imageRequest(sha256: string): { url: string; headers: Record<string, string> };
}

/** Course images on the phone (`images.ts` keeps them as files). */
export interface ImageStore {
  has(image: SnapshotImage): boolean;
  /** Downloads an image and checks its fingerprint; throws SyncError when that fails. */
  download(image: SnapshotImage, request: { url: string; headers: Record<string, string> }): Promise<void>;
  /** Removes downloaded images whose fingerprint is not in `keep`. */
  prune(keep: ReadonlySet<string>): void;
}

export interface CoursesResult {
  /** Course versions downloaded and installed. */
  installed: number;
  /** Downloaded courses removed because the account no longer studies them. */
  removed: number;
  /** Images of courses already on the phone that were missing and downloaded again. */
  repaired: number;
}

export async function syncCourses(
  db: SQLiteDatabase,
  api: ContentApi,
  images: ImageStore,
  stopped: () => boolean = () => false,
): Promise<CoursesResult> {
  const result: CoursesResult = { installed: 0, removed: 0, repaired: 0 };

  // 1. Enrollments, both ways.
  const pending = (await loadEnrollments(db)).filter((e) => e.pending);
  const listing = pending.length
    ? await api.enrollments({
        enroll: pending.filter((e) => e.enrolled).map((e) => e.courseId),
        unenroll: pending.filter((e) => !e.enrolled).map((e) => e.courseId),
      })
    : await api.catalog();
  const wrote = await writeUnlessStopped(db, stopped, async () => {
    await saveListing(db, listing);
    await applyServerEnrollments(db, listing, pending);
  });
  if (!wrote) return result;

  // 2. New and changed courses.
  const studied = new Set((await loadEnrollments(db)).filter((e) => e.enrolled).map((e) => e.courseId));
  const downloaded = await loadInstalledVersions(db);
  for (const course of listing) {
    // A course made for a newer app stays as the phone has it until the app is updated.
    if (!studied.has(course.id) || course.schemaVersion !== CATALOG_SCHEMA_VERSION) continue;
    const have = downloaded.get(course.id) ?? seedSnapshot(course.id);
    if (have?.contentHash === course.contentHash) continue;

    const snapshot = await api.snapshot(course.id, course.version);
    checkSnapshot(snapshot, course);
    const needed = new Map<string, SnapshotImage>();
    for (const image of Object.values(snapshot.images)) if (!images.has(image)) needed.set(image.sha256, image);
    for (const image of needed.values()) {
      if (stopped()) return result;
      await images.download(image, api.imageRequest(image.sha256));
    }
    if (!(await writeUnlessStopped(db, stopped, () => installCourse(db, snapshot)))) return result;
    result.installed++;
  }

  // 3. Courses left, images gone missing, and images nothing uses.
  await writeUnlessStopped(db, stopped, async () => {
    result.removed = await removeUnstudied(db);
  });
  const used = await installedImages(db);
  for (const image of used) {
    if (stopped()) return result;
    if (images.has(image)) continue;
    await images.download(image, api.imageRequest(image.sha256));
    result.repaired++;
  }
  if (!stopped()) images.prune(new Set(used.map((i) => i.sha256)));
  return result;
}

/** The file is the version the list promised, in a format this app reads. */
function checkSnapshot(s: CourseSnapshot, course: ListedCourse): void {
  const ok =
    s?.format === SNAPSHOT_FORMAT &&
    s.schemaVersion === CATALOG_SCHEMA_VERSION &&
    s.courseId === course.id &&
    s.version === course.version &&
    s.contentHash === course.contentHash &&
    s.course?.id === course.id &&
    [s.chapters, s.cards, s.questions].every(Array.isArray) &&
    typeof s.images === 'object' &&
    typeof s.figures === 'object';
  if (!ok) throw new SyncError('server', `Course ${course.id} v${course.version} is not what the list says`);
}

/** Checks `stopped` inside the write lock, so it cannot change between the check and the write. */
function writeUnlessStopped(db: SQLiteDatabase, stopped: () => boolean, write: () => Promise<void>): Promise<boolean> {
  return withWriteLock(async () => {
    if (stopped()) return false;
    await db.withTransactionAsync(write);
    return true;
  });
}
