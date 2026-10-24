import { useCallback, useEffect, useRef, useState } from 'react';

import { syncEngine } from '../sync/syncEngine';
import type { Widget } from '../widgets/types';
import { getDay, listDays, saveDay, type EntryContent } from './entries';

/** Decrypted days from the local store. Reloads on local writes and on sync pulls. */
export function useDays() {
  const [days, setDays] = useState<EntryContent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = () =>
      listDays().then((d) => {
        if (!active) return;
        setDays(d);
        setLoading(false);
      });
    void load();
    const unsubscribe = syncEngine.subscribeChanges(() => void load());
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return { days, loading };
}

/**
 * One day's widgets. Changes show immediately and are saved in order, so a
 * slow save can't overwrite a newer one.
 */
export function useDay(day: string) {
  const [widgets, setWidgets] = useState<Widget[]>([]);
  const [loading, setLoading] = useState(true);
  const latest = useRef<Widget[]>([]);
  const saving = useRef<Promise<void>>(Promise.resolve());
  // Ignore reloads triggered by our own saves while a change is in flight.
  const pendingSaves = useRef(0);

  useEffect(() => {
    let active = true;
    const load = () =>
      getDay(day).then((w) => {
        if (!active || pendingSaves.current > 0) return;
        latest.current = w;
        setWidgets(w);
        setLoading(false);
      });
    void load();
    const unsubscribe = syncEngine.subscribeChanges(() => void load());
    return () => {
      active = false;
      unsubscribe();
    };
  }, [day]);

  const update = useCallback(
    (change: (current: Widget[]) => Widget[]) => {
      latest.current = change(latest.current);
      setWidgets(latest.current);
      const snapshot = latest.current;
      pendingSaves.current++;
      saving.current = saving.current
        .then(() => saveDay(day, snapshot))
        .catch((e) => console.warn('Could not save the day', e))
        .finally(() => pendingSaves.current--);
    },
    [day],
  );

  return { widgets, loading, update };
}
