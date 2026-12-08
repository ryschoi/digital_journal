import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector, useNativeGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedRef, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

import { useHeaderHeight } from '@/components/BoardHeader';
import { LaunchScreen } from '@/components/LaunchScreen';
import { CalendarHeader } from '@/components/calendar/CalendarHeader';
import { PhotoMap } from '@/components/calendar/PhotoMap';
import { SongStack } from '@/components/calendar/SongStack';
import { MapFeed, type MapFeedHandle, type PhotosView } from '@/components/feed/MapFeed';
import { PhotoZoomProvider } from '@/components/feed/PhotoZoom';
import { PostGrid } from '@/components/feed/PostGrid';
import { CollectionsPage } from '@/components/collections/CollectionsPage';
import { useJournal } from '@/posts/usePosts';
import { useTheme } from '@/theme/useTheme';

import { PagerContext } from './pager';

type HomeActions = {
  /** Slides to the Posts page as a feed, scrolled to a day. */
  openDay: (day: string) => void;
  /** Slides to the Posts page as a feed, scrolled to a post. */
  openPost: (postId: string) => void;
  /** Stops the pages from swiping, while a swipe or drag means something else. */
  setLocked: (locked: boolean) => void;
};

const HomeContext = createContext<HomeActions>({ openDay: () => {}, openPost: () => {}, setLocked: () => {} });

export const useHome = () => useContext(HomeContext);

/** Keeps the pages from swiping while `locked` is true. */
export function useHomeLock(locked: boolean) {
  const { setLocked } = useHome();
  useEffect(() => {
    setLocked(locked);
    return () => setLocked(false);
  }, [locked, setLocked]);
}

/** The pages: your posts, your collections, every song. (The dots page, a timeline of your posts, is hidden for now.) */
const PHOTOS = 0;
/** The Timeline page, second: the Posts page again, with a view of its own. */
const TIMELINE = 1;
const PAGES = 4;

/**
 * The app's pages side by side, swiped between: your posts, your collections, and
 * every song, under a header naming them. It opens on the posts, which show in a grid (a finger over one enlarges it) or, switched
 * from the header, on the map or as a feed of every post one after another (where new posts are made). There's no history: wherever you go is where you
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
  const [locked, setLocked] = useState(false);
  // The Posts page: the grid, the map or the feed (see MapFeed), for the header's button.
  const [photosView, setPhotosView] = useState<PhotosView>('grid');
  const mapFeed = useRef<MapFeedHandle>(null);
  // The Timeline page's, the same.
  const [timelineView, setTimelineView] = useState<PhotosView>('grid');
  const timelineFeed = useRef<MapFeedHandle>(null);

  const pager = useAnimatedRef<Animated.ScrollView>();
  const x = useSharedValue(0);
  // Opens on the posts.
  const [page, setPage] = useState(PHOTOS);
  const shown = useSharedValue(PHOTOS);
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
      openPost: (postId) => {
        mapFeed.current?.openPost(postId);
        pager.current?.scrollTo({ x: PHOTOS * width, animated: true });
      },
      setLocked,
    }),
    [pager, width],
  );

  // The Posts page, and the Timeline page after it: the grid, the map or the feed, each with its own `feed` handle and `onView`; the Timeline's grid is one vertical line (`column`).
  const postsPage = (feed: typeof mapFeed, onView: (view: PhotosView) => void, column = false) => (
      <MapFeed
        ref={feed}
        posts={posts}
        collections={collections}
        topInset={headerHeight}
        onView={onView}
        loadingMore={loadingMore}
        waiting={waiting}
        grid={(open) => <PostGrid posts={posts} collections={collections} topInset={headerHeight} onOpen={open} loadingMore={loadingMore} column={column} />}
        map={(wiring) => (
          <PhotoMap posts={posts} collections={collections} topInset={headerHeight} loadingMore={loadingMore} waiting={waiting} {...wiring} />
        )}
      />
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
                // Opens on the posts.
                contentOffset={{ x: PHOTOS * width, y: 0 }}
                onScroll={onScroll}
                scrollEventThrottle={16}
                style={{ flex: 1 }}
              >
                {/* The pages start under the header. The posts run on up under it (behind its blur) as they scroll, rather
                    than being cut off below it; the songs stay below it. */}
                <View style={{ width }}>
                  {postsPage(mapFeed, setPhotosView)}
                </View>
                <View style={{ width }}>{postsPage(timelineFeed, setTimelineView, true)}</View>
                <View style={{ width }}>
                  <CollectionsPage posts={posts} collections={collections} />
                </View>
                <View style={{ width, paddingTop: headerHeight }}>
                  <SongStack posts={posts} />
                </View>
              </Animated.ScrollView>
            </GestureDetector>

            <CalendarHeader
              page={page}
              view={page === TIMELINE ? timelineView : photosView}
              onView={(view) => (page === TIMELINE ? timelineFeed : mapFeed).current?.show(view)}
            />
          </PhotoZoomProvider>
        </View>
      </PagerContext.Provider>
    </HomeContext.Provider>
  );
}
