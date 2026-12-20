/** One line that says where sync stands, for every place that shows it (the sync page, settings, the course list). */
import { t } from '@/i18n/fa';
import { faInterval } from '@/lib/format';

import { useSyncStore, type SyncPhase, type SyncStatus } from './store';

export interface SyncState {
  connected: boolean;
  status: SyncStatus;
  phase: SyncPhase;
  lastSyncedAt: number | null;
}

export function syncStatusText({ connected, status, phase, lastSyncedAt }: SyncState, now: number): string {
  if (!connected) return t.sync.notConnected;
  if (status === 'syncing') return phase === 'courses' ? t.sync.syncingCourses : t.sync.syncingProgress;
  if (lastSyncedAt == null) return t.sync.neverSynced;
  const since = now - lastSyncedAt;
  return t.sync.lastSynced(since < 60_000 ? t.sync.justNow : t.sync.ago(faInterval(since)));
}

/** The status line for this phone, as of `now`. */
export function useSyncStatusText(now: number): string {
  const connected = useSyncStore((s) => s.code !== null);
  const status = useSyncStore((s) => s.status);
  const phase = useSyncStore((s) => s.phase);
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  return syncStatusText({ connected, status, phase, lastSyncedAt }, now);
}
