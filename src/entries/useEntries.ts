import { useEffect, useState } from 'react';

import { syncEngine } from '../sync/syncEngine';
import { listEntries, type Entry } from './entries';

/** Decrypted entries from the local store. Reloads on local writes and on sync pulls. */
export function useEntries() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = () =>
      listEntries().then((e) => {
        if (!active) return;
        setEntries(e);
        setLoading(false);
      });
    void load();
    const unsubscribe = syncEngine.subscribeChanges(() => void load());
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return { entries, loading };
}
