import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { t } from '@/i18n/fa';
import { haptics } from '@/lib/haptics';
import { IconButton } from '@/ui';

import { runSync } from './runner';
import { useSyncStore } from './store';

const openSync = () => router.push('/sync');

/**
 * Sync, one tap from every tab. Not connected, or after a failed sync, it opens the sync page;
 * connected, a tap syncs right here (the icon spins, then shows a tick) and a long press opens the page.
 */
export function SyncButton() {
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  const connected = useSyncStore((s) => s.code !== null);
  const status = useSyncStore((s) => s.status);
  // A tick for a moment after a sync started from this button has gone through.
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 2500);
    return () => clearTimeout(timer);
  }, [done]);

  if (!connected) return <IconButton icon="cloud-offline-outline" label={t.sync.buttonConnect} color="textMuted" onPress={openSync} />;
  if (status === 'error') return <IconButton icon="sync" label={t.sync.buttonError} badge="danger" onPress={openSync} />;
  if (done) return <IconButton icon="checkmark" label={t.sync.buttonSync} color="success" onPress={openSync} />;

  const sync = () => {
    haptics.tap();
    void runSync(db, queryClient).then(() => {
      if (useSyncStore.getState().status !== 'idle') return;
      haptics.success();
      setDone(true);
    });
  };
  return <IconButton icon="sync" label={t.sync.buttonSync} busy={status === 'syncing'} onPress={sync} onLongPress={openSync} />;
}
