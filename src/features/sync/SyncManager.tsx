/**
 * Keeps progress in sync while sync is on: when the app opens or returns to the
 * foreground, and a few seconds after the user changes something.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { onProgressChanged } from '@/db/changes';

import { runSync } from './runner';
import { useSyncStore } from './store';

/** Waits for a burst of reviews to settle before sending them. */
const AFTER_CHANGE_MS = 4000;

export function SyncManager() {
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  const connected = useSyncStore((s) => s.code !== null);

  useEffect(() => {
    if (!connected) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending = false;
    const schedule = (delay: number) => {
      clearTimeout(timer);
      pending = true;
      timer = setTimeout(() => {
        pending = false;
        void runSync(db, queryClient);
      }, delay);
    };
    schedule(0);
    const stopListening = onProgressChanged(() => schedule(AFTER_CHANGE_MS));
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') schedule(0);
      // Leaving the app: send what is waiting now rather than after the delay.
      else if (state === 'background' && pending) schedule(0);
    });
    return () => {
      clearTimeout(timer);
      stopListening();
      appState.remove();
    };
  }, [connected, db, queryClient]);

  return null;
}
