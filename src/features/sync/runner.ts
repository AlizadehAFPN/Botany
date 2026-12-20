/**
 * Runs a sync, one at a time: pressing the button while a sync is running makes it run once
 * more afterwards instead of starting a second one.
 *
 * A sync sends and receives study progress (reviews, reading, exams), then brings the
 * courses up to date: joined or left courses, and new versions of the studied ones.
 */
import type { QueryClient } from '@tanstack/react-query';
import type { SQLiteDatabase } from 'expo-sqlite';

import { queryKeys } from '@/db/queries';
import { deviceImages } from '@/features/content/images';
import { refreshCatalog } from '@/features/content/load';
import { syncCourses } from '@/features/content/sync';

import { SyncError, syncApi } from './api';
import { syncProgress } from './engine';
import { useSyncStore } from './store';

let running: Promise<void> | null = null;
let again = false;

export function runSync(db: SQLiteDatabase, queryClient: QueryClient): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await syncOnce(db, queryClient);
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function syncOnce(db: SQLiteDatabase, queryClient: QueryClient): Promise<void> {
  const store = useSyncStore.getState();
  const code = store.code;
  if (!code) return;
  store.started();
  try {
    const disconnected = () => useSyncStore.getState().code !== code;
    const api = syncApi(code);
    const progress = await syncProgress(db, api, disconnected);
    if (disconnected()) return;
    if (progress.pulled > 0) await queryClient.invalidateQueries({ queryKey: queryKeys.progress });
    useSyncStore.getState().setPhase('courses');
    await syncCourses(db, api, deviceImages, disconnected);
    // Disconnected (or connected with another code) meanwhile: leave the new state alone.
    if (disconnected()) return;
    // Screens read the catalog themselves; queries built from it start over. The course list changes either way.
    await queryClient.invalidateQueries((await refreshCatalog(db)) ? undefined : { queryKey: queryKeys.courses });
    useSyncStore.getState().succeeded(Date.now());
  } catch (e) {
    if (useSyncStore.getState().code !== code) return;
    const kind = e instanceof SyncError ? e.kind : 'server';
    if (kind !== 'offline') console.warn('Sync failed:', e instanceof Error ? e.message : String(e));
    useSyncStore.getState().failed(kind);
  }
}
