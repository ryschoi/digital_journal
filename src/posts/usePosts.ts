import { useEffect, useState } from 'react';

import { syncEngine } from '../sync/syncEngine';
import { listPosts } from './posts';
import type { Post } from './types';

/** Decrypted posts from the local store, newest first. Reloads on local writes and on sync pulls. */
export function usePosts() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = () =>
      listPosts().then((p) => {
        if (!active) return;
        setPosts(p);
        setLoading(false);
      });
    void load();
    const unsubscribe = syncEngine.subscribeChanges(() => void load());
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return { posts, loading };
}
