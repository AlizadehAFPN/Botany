/**
 * Which courses this phone studies, the courses sync downloaded, and the server's list of
 * courses (tables enrollment, course_content and course_listing, migration 4).
 *
 * Joining or leaving a course is saved here first (pending) and sent at the next sync, so it
 * works offline; until then the server's answer never overrides it.
 * Callers hold the write lock and a transaction around writes that belong together.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import { parseJson } from '@/db/database';
import type { CourseSnapshot, ListedCourse, SnapshotImage } from '@/catalog/snapshot';

export interface Enrollment {
  courseId: string;
  enrolled: boolean;
  changedAt: number;
  /** Changed on this phone and not sent yet. */
  pending: boolean;
}

interface EnrollmentRow {
  course_id: string;
  enrolled: number;
  changed_at: number;
  pending: number;
}

export async function loadEnrollments(db: SQLiteDatabase): Promise<Enrollment[]> {
  const rows = await db.getAllAsync<EnrollmentRow>('SELECT course_id, enrolled, changed_at, pending FROM enrollment');
  return rows.map((r) => ({ courseId: r.course_id, enrolled: !!r.enrolled, changedAt: r.changed_at, pending: !!r.pending }));
}

/** The user joined or left a course on this phone. */
export async function setEnrolled(db: SQLiteDatabase, courseId: string, enrolled: boolean, at = Date.now()): Promise<void> {
  await db.runAsync(
    `INSERT INTO enrollment (course_id, enrolled, changed_at, pending) VALUES (?, ?, ?, 1)
     ON CONFLICT (course_id) DO UPDATE SET enrolled = excluded.enrolled, changed_at = excluded.changed_at, pending = 1`,
    courseId,
    enrolled ? 1 : 0,
    at,
  );
}

/**
 * Takes the server's word on which courses this account studies. A change sent in this sync
 * is settled (unless the user changed it again meanwhile); one still waiting is kept.
 */
export async function applyServerEnrollments(
  db: SQLiteDatabase,
  courses: readonly ListedCourse[],
  sent: readonly Enrollment[],
  at = Date.now(),
): Promise<void> {
  for (const e of sent) {
    await db.runAsync('UPDATE enrollment SET pending = 0 WHERE course_id = ? AND changed_at = ?', e.courseId, e.changedAt);
  }
  await db.runAsync(
    `INSERT INTO enrollment (course_id, enrolled, changed_at, pending)
     SELECT json_extract(value, '$.id'), json_extract(value, '$.enrolled'), ?, 0 FROM json_each(?)
     WHERE true
     ON CONFLICT (course_id) DO UPDATE SET enrolled = excluded.enrolled
     WHERE enrollment.pending = 0 AND enrollment.enrolled != excluded.enrolled`,
    at,
    JSON.stringify(courses.map((c) => ({ id: c.id, enrolled: c.enrolled ? 1 : 0 }))),
  );
  // A course the server does not list is one this account does not study (or no longer exists).
  await db.runAsync(
    `UPDATE enrollment SET enrolled = 0
     WHERE pending = 0 AND enrolled = 1 AND course_id NOT IN (SELECT value FROM json_each(?))`,
    JSON.stringify(courses.map((c) => c.id)),
  );
}

/**
 * When a phone that has progress connects to a sync code, its courses are added to the
 * account rather than replaced by the account's.
 */
export async function claimLocalCourses(db: SQLiteDatabase): Promise<void> {
  const used = await db.getFirstAsync<{ used: number }>(
    `SELECT EXISTS (SELECT 1 FROM card_state) OR EXISTS (SELECT 1 FROM review_log)
       OR EXISTS (SELECT 1 FROM chapter_progress) OR EXISTS (SELECT 1 FROM exam_attempt) AS used`,
  );
  if (used?.used) await db.runAsync('UPDATE enrollment SET pending = 1 WHERE enrolled = 1');
}

// ── Downloaded courses ──────────────────────────────────────────────────────

/** Every downloaded course version. A row that no longer reads as a snapshot is left out. */
export async function loadInstalled(db: SQLiteDatabase): Promise<CourseSnapshot[]> {
  const rows = await db.getAllAsync<{ snapshot: string }>('SELECT snapshot FROM course_content');
  return rows.flatMap((r) => {
    const s = parseJson<CourseSnapshot | null>(r.snapshot, null);
    return s && typeof s.courseId === 'string' && s.course ? [s] : [];
  });
}

/** The downloaded version of one course, if the phone has one. */
export async function loadInstalledCourse(db: SQLiteDatabase, courseId: string): Promise<CourseSnapshot | null> {
  const row = await db.getFirstAsync<{ snapshot: string }>('SELECT snapshot FROM course_content WHERE course_id = ?', courseId);
  const s = row ? parseJson<CourseSnapshot | null>(row.snapshot, null) : null;
  return s && s.courseId === courseId && s.course ? s : null;
}

/** Version and content of each downloaded course, without reading the courses themselves. */
export async function loadInstalledVersions(db: SQLiteDatabase): Promise<Map<string, { version: number; contentHash: string }>> {
  const rows = await db.getAllAsync<{ course_id: string; version: number; content_hash: string }>(
    'SELECT course_id, version, content_hash FROM course_content',
  );
  return new Map(rows.map((r) => [r.course_id, { version: r.version, contentHash: r.content_hash }]));
}

export async function installCourse(db: SQLiteDatabase, snapshot: CourseSnapshot, at = Date.now()): Promise<void> {
  await db.runAsync(
    `INSERT INTO course_content (course_id, version, content_hash, snapshot, installed_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (course_id) DO UPDATE SET version = excluded.version, content_hash = excluded.content_hash,
       snapshot = excluded.snapshot, installed_at = excluded.installed_at`,
    snapshot.courseId,
    snapshot.version,
    snapshot.contentHash,
    JSON.stringify(snapshot),
    at,
  );
}

/** Deletes downloaded courses this phone no longer studies; returns how many. */
export async function removeUnstudied(db: SQLiteDatabase): Promise<number> {
  const result = await db.runAsync(
    'DELETE FROM course_content WHERE course_id NOT IN (SELECT course_id FROM enrollment WHERE enrolled = 1)',
  );
  return result.changes;
}

/** Fingerprints of every image a downloaded course uses. */
/** Every image the downloaded courses use, once each. */
export async function installedImages(db: SQLiteDatabase): Promise<SnapshotImage[]> {
  const rows = await db.getAllAsync<{ image: string }>(
    `SELECT DISTINCT i.value AS image FROM course_content c, json_each(c.snapshot, '$.images') i`,
  );
  const bySha = new Map<string, SnapshotImage>();
  for (const r of rows) {
    const image = parseJson<SnapshotImage | null>(r.image, null);
    if (image?.sha256) bySha.set(image.sha256, image);
  }
  return [...bySha.values()];
}

// ── The server's course list ────────────────────────────────────────────────

export async function loadListing(db: SQLiteDatabase): Promise<ListedCourse[]> {
  const rows = await db.getAllAsync<{ entry: string }>('SELECT entry FROM course_listing ORDER BY position');
  return rows.flatMap((r) => parseJson<ListedCourse | null>(r.entry, null) ?? []);
}

/**
 * The server's list names a newer version of a course that the phone already installed by
 * itself (an edit made from this phone), so the course does not read as waiting for an update.
 */
export async function setListedVersion(
  db: SQLiteDatabase,
  courseId: string,
  version: { version: number; contentHash: string; publishedAt: number },
): Promise<void> {
  await db.runAsync(
    `UPDATE course_listing SET entry = json_set(entry, '$.version', ?, '$.contentHash', ?, '$.publishedAt', ?)
     WHERE course_id = ? AND json_extract(entry, '$.version') < ?`,
    version.version,
    version.contentHash,
    version.publishedAt,
    courseId,
    version.version,
  );
}

export async function saveListing(db: SQLiteDatabase, courses: readonly ListedCourse[]): Promise<void> {
  await db.runAsync('DELETE FROM course_listing');
  let position = 0;
  for (const c of courses) {
    await db.runAsync('INSERT INTO course_listing (course_id, position, entry) VALUES (?, ?, ?)', c.id, position++, JSON.stringify(c));
  }
}
