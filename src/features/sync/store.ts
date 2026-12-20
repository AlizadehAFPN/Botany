/**
 * Sync settings and status. The code and the last sync time are kept on the device
 * (SQLite key-value storage, like the other settings); the status lives in memory.
 */
import Storage from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { SyncErrorKind } from './api';

export type SyncStatus = 'idle' | 'syncing' | 'error';
/** What a running sync is doing: study progress first, then courses. */
export type SyncPhase = 'progress' | 'courses';

interface SyncStore {
  /** The sync code this phone is connected with, or null when sync is off. */
  code: string | null;
  lastSyncedAt: number | null;
  status: SyncStatus;
  phase: SyncPhase;
  error: SyncErrorKind | null;
  connect: (code: string) => void;
  disconnect: () => void;
  started: () => void;
  setPhase: (phase: SyncPhase) => void;
  succeeded: (at: number) => void;
  failed: (error: SyncErrorKind) => void;
}

const syncStorage = {
  getItem: (key: string) => Storage.getItemSync(key),
  setItem: (key: string, value: string) => Storage.setItemSync(key, value),
  removeItem: (key: string) => {
    Storage.removeItemSync(key);
  },
};

export const useSyncStore = create<SyncStore>()(
  persist(
    (set) => ({
      code: null,
      lastSyncedAt: null,
      status: 'idle',
      phase: 'progress',
      error: null,
      connect: (code) => set({ code, lastSyncedAt: null, status: 'idle', error: null }),
      disconnect: () => set({ code: null, lastSyncedAt: null, status: 'idle', error: null }),
      started: () => set({ status: 'syncing', phase: 'progress' }),
      setPhase: (phase) => set({ phase }),
      succeeded: (at) => set({ status: 'idle', error: null, lastSyncedAt: at }),
      failed: (error) => set({ status: 'error', error }),
    }),
    {
      name: 'sync',
      version: 1,
      storage: createJSONStorage(() => syncStorage),
      partialize: ({ code, lastSyncedAt }) => ({ code, lastSyncedAt }),
    },
  ),
);
