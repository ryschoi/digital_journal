import { router } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { usePosts } from '@/posts/usePosts';
import type { Post } from '@/posts/types';

type Home = {
  /** Every post, newest first, shared by both tabs. */
  posts: Post[];
  /** The day to scroll the feed to; `n` counts asks, so asking for the same day again scrolls again. */
  focus: { day: string; n: number } | null;
  /** Goes to the feed, scrolled to a day. */
  openDay: (day: string) => void;
  /** Hides the tab bar, while something else takes the bottom of the screen. */
  setTabBarHidden: (hidden: boolean) => void;
};

const HomeContext = createContext<Home>({ posts: [], focus: null, openDay: () => {}, setTabBarHidden: () => {} });

export const useHome = () => useContext(HomeContext);

/** Keeps the tab bar hidden while `hidden` is true. */
export function useTabBarHidden(hidden: boolean) {
  const { setTabBarHidden } = useHome();
  useEffect(() => {
    setTabBarHidden(hidden);
    return () => setTabBarHidden(false);
  }, [hidden, setTabBarHidden]);
}

/**
 * What the feed and calendar tabs share: the posts, and a way from a day on
 * the calendar to that day in the feed. There's no history: wherever you go is
 * where you are, so there's nothing to go back to.
 */
export function HomeProvider({ setTabBarHidden, children }: { setTabBarHidden: (hidden: boolean) => void; children: ReactNode }) {
  const { posts } = usePosts();
  const [focus, setFocus] = useState<{ day: string; n: number } | null>(null);
  const home = useMemo<Home>(
    () => ({
      posts,
      focus,
      openDay: (day) => {
        setFocus((f) => ({ day, n: (f?.n ?? 0) + 1 }));
        router.navigate('/');
      },
      setTabBarHidden,
    }),
    [posts, focus, setTabBarHidden],
  );
  return <HomeContext.Provider value={home}>{children}</HomeContext.Provider>;
}
