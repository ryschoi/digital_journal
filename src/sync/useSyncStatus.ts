import { useEffect, useState } from 'react';

import { syncEngine, type SyncStatus } from './syncEngine';

export function useSyncStatus(): SyncStatus {
  const [status, setStatus] = useState(syncEngine.getStatus());
  useEffect(() => syncEngine.subscribeStatus(setStatus), []);
  return status;
}

export function syncTone(s: SyncStatus): 'success' | 'warning' | 'danger' | 'neutral' {
  if (s.state === 'error') return 'danger';
  if (s.state === 'offline') return 'warning';
  if (s.state === 'idle' && !s.pending && s.lastSyncedAt) return 'success';
  return 'neutral';
}

export function describeSyncStatus(s: SyncStatus): string {
  if (s.state === 'syncing') return 'Syncing…';
  if (s.state === 'offline') return s.pending ? `Offline · ${s.pending} saved on this device` : 'Offline';
  if (s.state === 'error') return s.pending ? `Sync failed · ${s.pending} waiting` : 'Sync failed';
  if (s.pending) return `${s.pending} waiting to sync`;
  return s.lastSyncedAt ? 'All changes synced' : 'Not synced yet';
}
