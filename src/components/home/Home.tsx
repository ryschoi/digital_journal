import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector, useNativeGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedRef, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

import { useHeaderHeight } from '@/components/BoardHeader';
import { LaunchScreen } from '@/components/LaunchScreen';
import { CalendarHeader } from '@/components/calendar/CalendarHeader';
import type { Month } from '@/components/calendar/MonthView';
import { PhotoMap } from '@/components/calendar/PhotoMap';
import { SongStack } from '@/components/calendar/SongStack';
import { MapFeed, type MapFeedHandle, type PhotosView } from '@/components/feed/MapFeed';
import { PhotoZoomProvider } from '@/components/feed/PhotoZoom';
import { Profile } from '@/components/profile/Profile';
import { byDay } from '@/posts/days';
import { useJournal } from '@/posts/usePosts';
import { useTheme } from '@/theme/useTheme';

import { PagerContext } from './pager';

type HomeActions = {
  /** Slides to the Posts page as a feed, scrolled to a day. */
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

/** The pages: your profile (the calendar, then your collections), every photo, every song. */
const CALENDAR = 0;
const PHOTOS = 1;
const PAGES = 3;

/**
 * The app's pages side by side, swiped between: your profile (the calendar, and
 * your collections under it), every photo, and every song, under a header naming
 * them. It opens on your profile. The photos show on the map or, switched from
 * the header, as a feed of every post one after another (where new posts are made). There's no history: wherever you go is where you
 * are, so there's nothing to go back to.
 */
export function Home() {
  const { loading, loadingMore } = useJournal();
  // The launch screen stays up until the whole journal's been read (not just the newest posts that come first), rather than
  // the pages filling in behind it.
  return loading || loadingMore ? <LaunchScreen /> : <HomePages />;
}

function HomePages() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const { posts, collections, loadingMore, waiting } = useJournal();
  const days = useMemo(() => byDay(posts), [posts]);
  const [locked, setLocked] = useState(false);
  // The month the calendar's scrolled to, for its header; this one when it's not been scrolled, or once you've left it.
  const [month, setMonth] = useState<Month | null>(null);
  // Counts taps on the month and year while on the calendar, each one going back to this month.
  const [toThisMonth, setToThisMonth] = useState(0);
  // The Posts page: the map or the feed (see MapFeed), for the header's button.
  const [photosView, setPhotosView] = useState<PhotosView>('map');
  const mapFeed = useRef<MapFeedHandle>(null);

  const pager = useAnimatedRef<Animated.ScrollView>();
  const x = useSharedValue(0);
  // Opens on your profile: the calendar, and your collections under it.
  const [page, setPage] = useState(CALENDAR);
  const shown = useSharedValue(CALENDAR);
  const onScroll = useAnimatedScrollHandler((e) => {
    x.set(e.contentOffset.x);
    const p = Math.round(e.contentOffset.x / width);
    if (p !== shown.value) {
      shown.set(p);
      runOnJS(setPage)(p);
    }
  });
  const pagerGesture = useNativeGesture({ disallowInterruption: true, shouldCancelWhenOutside: false, disableReanimated: true });
  const pages = PAGES;
  const pagerContext = useMemo(() => ({ gesture: pagerGesture, ref: pager, x, width, pages }), [pagerGesture, pager, x, width, pages]);

  // Stays on the same page when the screen changes size (rotation, or a browser window).
  useEffect(() => {
    pager.current?.scrollTo({ x: shown.value * width, animated: false });
  }, [width, pager, shown]);

  const home = useMemo<HomeActions>(
    () => ({
      openDay: (day) => {
        // Off screen, so at once.
        mapFeed.current?.openDay(day);
        pager.current?.scrollTo({ x: PHOTOS * width, animated: true });
      },
      setLocked,
    }),
    [pager, width],
  );

  return (
    <HomeContext.Provider value={home}>
      <PagerContext.Provider value={pagerContext}>
        <View style={{ flex: 1, backgroundColor: colors.board }}>
          {/* A photo pinched to zoom grows over all of it, the header too. */}
          <PhotoZoomProvider>
            <GestureDetector gesture={pagerGesture}>
              <Animated.ScrollView
                ref={pager}
                horizontal
                pagingEnabled
                bounces={false}
                scrollEnabled={!locked}
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                // Opens on the calendar and collections.
                contentOffset={{ x: CALENDAR * width, y: 0 }}
                onScroll={onScroll}
                scrollEventThrottle={16}
                style={{ flex: 1 }}
              >
                {/* The pages start under the header. The profile, the photos and the feed run on up under it (behind its blur)
                    as they scroll, rather than being cut off below it; the songs stay below it. */}
                <View style={{ width }}>
                  <Profile days={days} posts={posts} collections={collections} active={page === CALENDAR} onMonth={setMonth} toThisMonth={toThisMonth} />
                </View>
                <View style={{ width }}>
                  <MapFeed
                    ref={mapFeed}
                    posts={posts}
                    collections={collections}
                    topInset={headerHeight}
                    onView={setPhotosView}
                    loadingMore={loadingMore}
                    waiting={waiting}
                    map={(wiring) => (
                      <PhotoMap posts={posts} collections={collections} topInset={headerHeight} loadingMore={loadingMore} waiting={waiting} {...wiring} />
                    )}
                  />
                </View>
                <View style={{ width, paddingTop: headerHeight }}>
                  <SongStack posts={posts} />
                </View>
              </Animated.ScrollView>
            </GestureDetector>

            <CalendarHeader
              page={page}
              month={month}
              onThisMonth={() => setToThisMonth((n) => n + 1)}
              view={photosView}
              onView={(view) => mapFeed.current?.show(view)}
            />
          </PhotoZoomProvider>
        </View>
      </PagerContext.Provider>
    </HomeContext.Provider>
  );
}
