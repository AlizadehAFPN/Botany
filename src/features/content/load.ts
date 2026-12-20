/**
 * Builds the catalog from what is on the phone: every course the user studies, in the newest
 * version the phone has (downloaded, or bundled with the app), in the server's library order.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import { Catalog } from '@/catalog/catalog';
import type { CourseSnapshot } from '@/catalog/snapshot';
import { getCatalog, setCatalog } from '@/catalog/store';
import { CATALOG_SCHEMA_VERSION } from '@/catalog/types';

import { imageResolver } from './images';
import { seedCourseIds, seedSnapshot } from './seed';
import { loadEnrollments, loadInstalled, loadListing } from './storage';

/** The newer of two versions of a course; a version made for another content model does not count. */
function newest(a: CourseSnapshot | undefined, b: CourseSnapshot | undefined): CourseSnapshot | undefined {
  const usable = [a, b].filter((s): s is CourseSnapshot => !!s && s.schemaVersion === CATALOG_SCHEMA_VERSION);
  return usable.sort((x, y) => y.version - x.version)[0];
}

export async function loadCatalog(db: SQLiteDatabase): Promise<Catalog> {
  const [enrollments, installed, listing] = await Promise.all([loadEnrollments(db), loadInstalled(db), loadListing(db)]);
  const downloaded = new Map(installed.map((s) => [s.courseId, s]));
  // Courses the server lists come in its order; any other (never synced) in the app's.
  const order = new Map<string, number>();
  for (const c of listing) order.set(c.id, order.size);
  for (const id of seedCourseIds) if (!order.has(id)) order.set(id, order.size);
  const rank = (id: string) => order.get(id) ?? Number.MAX_SAFE_INTEGER;

  const snapshots = enrollments
    .filter((e) => e.enrolled)
    .flatMap((e) => newest(downloaded.get(e.courseId), seedSnapshot(e.courseId)) ?? [])
    .sort((a, b) => rank(a.courseId) - rank(b.courseId) || a.courseId.localeCompare(b.courseId));
  return new Catalog(snapshots, imageResolver());
}

/** Rebuilds the catalog the screens show; returns whether it changed. */
export async function refreshCatalog(db: SQLiteDatabase): Promise<boolean> {
  const next = await loadCatalog(db);
  if (next.key === getCatalog().key) return false;
  setCatalog(next);
  return true;
}
