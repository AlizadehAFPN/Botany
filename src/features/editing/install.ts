/**
 * After an edit is published: the phone makes the same change to its own copy of the course,
 * so the new question shows at once without downloading the course again. That is only done
 * when the phone has exactly the version the edit was made on; otherwise the caller syncs,
 * which downloads the new version. Free of React Native imports so it can run under Node in tests.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import type { CourseSnapshot } from '@/catalog/snapshot';
import { seedSnapshot } from '@/features/content/seed';
import { installCourse, loadInstalledCourse, setListedVersion } from '@/features/content/storage';
import { withWriteLock } from '@/db/writeLock';

import { snapshotWithCardFront } from '../../../packages/content-core/src/snapshotEdit';
import type { QuestionEdit } from './api';

/**
 * Installs the version the edit published, made from the phone's copy. Returns false when the
 * phone does not have the version the edit was made on (it needs a sync to get the new one).
 */
export async function installQuestionEdit(db: SQLiteDatabase, courseId: string, edit: QuestionEdit): Promise<boolean> {
  const published = edit.version;
  if (!published) return true;
  return withWriteLock(async () => {
    const have: CourseSnapshot | null = (await loadInstalledCourse(db, courseId)) ?? seedSnapshot(courseId) ?? null;
    if (have && have.version >= published.version) return true;
    if (!have || have.version !== edit.base.version || have.contentHash !== edit.base.contentHash) return false;
    const next = snapshotWithCardFront(have, edit.card.id, edit.card.front, published);
    await db.withTransactionAsync(async () => {
      await installCourse(db, next);
      await setListedVersion(db, courseId, published);
    });
    return true;
  });
}
