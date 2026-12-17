/**
 * Runs sync in the background, one at a time: a request while a sync is running
 * makes it run once more afterwards instead of starting a second one.
 */
import type { QueryClient } from '@tanstack/react-query';
import type { SQLiteDatabase } from 'expo-sqlite';

import { queryKeys } from '@/db/queries';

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
    const result = await syncProgress(db, syncApi(code), disconnected);
    // Disconnected (or connected with another code) meanwhile: leave the new state alone.
    if (disconnected()) return;
    useSyncStore.getState().succeeded(Date.now());
    if (result.pulled > 0) await queryClient.invalidateQueries({ queryKey: queryKeys.progress });
  } catch (e) {
    if (useSyncStore.getState().code !== code) return;
    const kind = e instanceof SyncError ? e.kind : 'server';
    if (kind !== 'offline') console.warn('Sync failed:', e instanceof Error ? e.message : String(e));
    useSyncStore.getState().failed(kind);
  }
}
