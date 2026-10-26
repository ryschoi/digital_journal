import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { ScrollView, type NativeGesture } from 'react-native-gesture-handler';

import { Calendar } from '@/components/calendar/Calendar';
import { Feed } from '@/components/feed/Feed';
import { usePosts } from '@/posts/usePosts';
import { useTheme } from '@/theme/useTheme';

type HomeActions = {
  /** Slides to the feed, scrolled to a day. */
  openDay: (day: string) => void;
  /** Slides over to the calendar. */
  showCalendar: () => void;
  /** Stops the pages from swiping, while a swipe or drag means something else. */
  setLocked: (locked: boolean) => void;
  /** The pages' swipe, for things that swipe sideways inside them to `block`, so they win it. Null until it's made. */
  pagerGesture: NativeGesture | null;
};

const HomeContext = createContext<HomeActions>({ openDay: () => {}, showCalendar: () => {}, setLocked: () => {}, pagerGesture: null });

export const useHome = () => useContext(HomeContext);

/** Keeps the pages from swiping while `locked` is true. */
export function useHomeLock(locked: boolean) {
  const { setLocked } = useHome();
  useEffect(() => {
    setLocked(locked);
    return () => setLocked(false);
  }, [locked, setLocked]);
}

const FEED = 0;
const CALENDAR = 1;

/**
 * The app's two pages side by side, swiped between like Instagram's: your feed
 * on the left, the calendar on the right. There's no history: wherever you go is
 * where you are, so there's nothing to go back to.
 */
export function Home() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const pager = useRef<ScrollViewInstance>(null);
  const { posts } = usePosts();
  // The day to scroll the feed to; `n` counts asks, so asking for the same day again scrolls again.
  const [focus, setFocus] = useState<{ day: string; n: number } | null>(null);
  const [locked, setLocked] = useState(false);
  const [pagerGesture, setPagerGesture] = useState<NativeGesture | null>(null);
  const page = useRef(FEED);

  // Stays on the same page when the screen changes size (rotation, or a browser window).
  useEffect(() => {
    pager.current?.scrollTo({ x: page.current * width, animated: false });
  }, [width]);

  const home = useMemo<HomeActions>(() => {
    const go = (to: number) => {
      page.current = to;
      pager.current?.scrollTo({ x: to * width, animated: true });
    };
    return {
      openDay: (day) => {
        setFocus((f) => ({ day, n: (f?.n ?? 0) + 1 }));
        go(FEED);
      },
      showCalendar: () => go(CALENDAR),
      setLocked,
      pagerGesture,
    };
  }, [width, pagerGesture]);

  return (
    <HomeContext.Provider value={home}>
      <ScrollView
        ref={pager}
        onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER={setPagerGesture}
        horizontal
        pagingEnabled
        bounces={false}
        scrollEnabled={!locked}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => (page.current = Math.round(e.nativeEvent.contentOffset.x / width))}
        scrollEventThrottle={64}
        style={{ flex: 1, backgroundColor: colors.board }}
      >
        <View style={{ width }}>
          <Feed posts={posts} focus={focus} />
        </View>
        <View style={{ width }}>
          <Calendar posts={posts} />
        </View>
      </ScrollView>
    </HomeContext.Provider>
  );
}
