import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector, useNativeGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedRef, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

import { useHeaderHeight } from '@/components/BoardHeader';
import { CalendarHeader } from '@/components/calendar/CalendarHeader';
import type { Month } from '@/components/calendar/MonthView';
import { PhotoMap } from '@/components/calendar/PhotoMap';
import { SongStack } from '@/components/calendar/SongStack';
import { Feed } from '@/components/feed/Feed';
import { Profile } from '@/components/profile/Profile';
import { byDay } from '@/posts/days';
import { useJournal } from '@/posts/usePosts';
import { useTheme } from '@/theme/useTheme';

import { PagerContext } from './pager';

type HomeActions = {
  /** Slides to the feed, scrolled to a day. */
  openDay: (day: string) => void;
  /** Stops the pages from swiping, while a swipe or drag means something else. */
  setLocked: (locked: boolean) => void;
};

const HomeContext = createContext<HomeActions>({ openDay: () => {}, setLocked: () => {} });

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
/** The calendar's pages, after the feed: your profile (the calendar, then your collections), every song, every photo. */
const CALENDAR_PAGES = 3;

/**
 * The app's pages side by side, swiped between: your feed on the left, then
 * the calendar, every song, and every photo. The calendar's pages share a
 * header naming them, which slides in with them. There's no history: wherever
 * you go is where you are, so there's nothing to go back to.
 */
export function Home() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const { posts, collections } = useJournal();
  const days = useMemo(() => byDay(posts), [posts]);
  // The day to scroll the feed to; `n` counts asks, so asking for the same day again scrolls again.
  const [focus, setFocus] = useState<{ day: string; n: number } | null>(null);
  const [locked, setLocked] = useState(false);
  // The month the calendar's scrolled to, for its header; this one when it's not been scrolled, or once you've left it.
  const [month, setMonth] = useState<Month | null>(null);
  // Counts taps on the month and year while on the calendar, each one going back to this month.
  const [toThisMonth, setToThisMonth] = useState(0);

  const pager = useAnimatedRef<Animated.ScrollView>();
  const x = useSharedValue(0);
  const [page, setPage] = useState(FEED);
  const shown = useSharedValue(FEED);
  const onScroll = useAnimatedScrollHandler((e) => {
    x.set(e.contentOffset.x);
    const p = Math.round(e.contentOffset.x / width);
    if (p !== shown.value) {
      shown.set(p);
      runOnJS(setPage)(p);
    }
  });
  const pagerGesture = useNativeGesture({ disallowInterruption: true, shouldCancelWhenOutside: false, disableReanimated: true });
  const pages = 1 + CALENDAR_PAGES;
  const pagerContext = useMemo(() => ({ gesture: pagerGesture, ref: pager, x, width, pages }), [pagerGesture, pager, x, width, pages]);

  // Stays on the same page when the screen changes size (rotation, or a browser window).
  useEffect(() => {
    pager.current?.scrollTo({ x: shown.value * width, animated: false });
  }, [width, pager, shown]);

  const home = useMemo<HomeActions>(
    () => ({
      openDay: (day) => {
        setFocus((f) => ({ day, n: (f?.n ?? 0) + 1 }));
        pager.current?.scrollTo({ x: FEED, animated: true });
      },
      setLocked,
    }),
    [pager],
  );

  return (
    <HomeContext.Provider value={home}>
      <PagerContext.Provider value={pagerContext}>
        <View style={{ flex: 1, backgroundColor: colors.board }}>
          <GestureDetector gesture={pagerGesture}>
            <Animated.ScrollView
              ref={pager}
              horizontal
              pagingEnabled
              bounces={false}
              scrollEnabled={!locked}
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              onScroll={onScroll}
              scrollEventThrottle={16}
              style={{ flex: 1 }}
            >
              <View style={{ width }}>
                <Feed posts={posts} collections={collections} focus={focus} />
              </View>
              {/* The calendar's pages start under their header. The profile and the photo map run on up under it (behind
                  its blur) as they scroll, rather than being cut off below it; the songs stay below it. */}
              <View style={{ width }}>
                <Profile days={days} posts={posts} collections={collections} active={page === CALENDAR} onMonth={setMonth} toThisMonth={toThisMonth} />
              </View>
              <View style={{ width, paddingTop: headerHeight }}>
                <SongStack posts={posts} />
              </View>
              <View style={{ width }}>
                <PhotoMap posts={posts} topInset={headerHeight} />
              </View>
            </Animated.ScrollView>
          </GestureDetector>

          <CalendarHeader page={page - CALENDAR} month={month} onThisMonth={() => setToThisMonth((n) => n + 1)} />
        </View>
      </PagerContext.Provider>
    </HomeContext.Provider>
  );
}
