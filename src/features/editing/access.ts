/**
 * Whether this phone may edit content: its sync code must be one the admin panel allowed to.
 * The answer is kept on the phone (so the edit button is there at once, even offline) and asked
 * of the server again now and then while a review is open.
 */
import Storage from 'expo-sqlite/kv-store';
import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { useSyncStore } from '@/features/sync/store';

import { EditError, fetchEditorAccess } from './api';

/** How long an answer is trusted before it is asked again. */
const RECHECK_MS = 10 * 60_000;

interface AccessStore {
  /** Which sync code the answer is for (a fingerprint, not the code). */
  codeTag: string | null;
  editor: boolean;
  checkedAt: number;
  set: (codeTag: string, editor: boolean, checkedAt: number) => void;
}

const kvStorage = {
  getItem: (key: string) => Storage.getItemSync(key),
  setItem: (key: string, value: string) => Storage.setItemSync(key, value),
  removeItem: (key: string) => {
    Storage.removeItemSync(key);
  },
};

const useAccessStore = create<AccessStore>()(
  persist(
    (set) => ({
      codeTag: null,
      editor: false,
      checkedAt: 0,
      set: (codeTag, editor, checkedAt) => set({ codeTag, editor, checkedAt }),
    }),
    {
      name: 'editing-access',
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: ({ codeTag, editor, checkedAt }) => ({ codeTag, editor, checkedAt }),
    },
  ),
);

/** A short fingerprint of a sync code (FNV-1a), so the code itself is not stored a second time. */
function tagOf(code: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < code.length; i++) h = Math.imul(h ^ code.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

let checking: string | null = null;

/** Asks the server again unless it was asked recently; an offline phone keeps the last answer. */
export async function refreshEditorAccess(code: string, force = false): Promise<void> {
  const tag = tagOf(code);
  const known = useAccessStore.getState();
  if (checking === tag || (!force && known.codeTag === tag && Date.now() - known.checkedAt < RECHECK_MS)) return;
  checking = tag;
  try {
    const editor = await fetchEditorAccess(code);
    if (useSyncStore.getState().code === code) useAccessStore.getState().set(tag, editor, Date.now());
  } catch (e) {
    if (e instanceof EditError && e.kind === 'invalid_code') useAccessStore.getState().set(tag, false, Date.now());
  } finally {
    checking = null;
  }
}

/** The server said this code may not edit (it was turned off in the panel meanwhile). */
export function revokeEditorAccess(code: string): void {
  useAccessStore.getState().set(tagOf(code), false, Date.now());
}

/** Whether the edit buttons show: the phone is connected with a code that may edit. Checks again now and then. */
export function useCanEdit(): boolean {
  const code = useSyncStore((s) => s.code);
  const allowed = useAccessStore((s) => (code !== null && s.codeTag === tagOf(code) ? s.editor : false));
  useEffect(() => {
    if (code) void refreshEditorAccess(code);
  }, [code]);
  return allowed;
}
