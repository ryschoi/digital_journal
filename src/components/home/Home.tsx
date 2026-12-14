import { createContext, Profiler, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector, useNativeGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedRef, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

import { PAD, useHeaderHeight } from '@/components/BoardHeader';
import { LaunchScreen } from '@/components/LaunchScreen';
import { CalendarHeader } from '@/components/calendar/CalendarHeader';
import { PhotoMap } from '@/components/calendar/PhotoMap';
import { SongStack } from '@/components/calendar/SongStack';
import { MapFeed, type MapFeedHandle, type PhotosView } from '@/components/feed/MapFeed';
import { PhotoZoomProvider } from '@/components/feed/PhotoZoom';
import { PostFilterSwitch } from '@/components/feed/PostFilterSwitch';
import { FILTER_DROP, FILTER_HEIGHT, FILTER_ROOM, filterKey, filterPosts, NO_FILTER, type PostFilter } from '@/components/feed/postFilters';
import { CollectionsPage } from '@/components/collections/CollectionsPage';
import { logSlowRender, watchStalls } from '@/lib/perfLog';
import { useJournal } from '@/posts/usePosts';
import { useIsFocused } from 'expo-router';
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
const PAGES = 3;

/**
 * The app's pages side by side, swiped between: your posts, your collections, and
 * every song, under a header naming them. It opens on the posts, scattered down the map or, switched
 * from the header, as a feed of every post one after another (where new posts are made). There's no history: wherever you go is where you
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
  const { posts, collections, smartCollections, loadingMore, waiting } = useJournal();
  const [locked, setLocked] = useState(false);
  // Development only: logs slow renders and JS stalls (see perfLog).
  useEffect(watchStalls, []);
  // The Posts page: the map or the feed (see MapFeed), for the header's button.
  const [photosView, setPhotosView] = useState<PhotosView>('map');
  const mapFeed = useRef<MapFeedHandle>(null);
  // Which posts the Posts page shows (see PostFilterSwitch), over both the map and the feed.
  const [filter, setFilter] = useState<PostFilter>(NO_FILTER);
  const shownPosts = useMemo(() => filterPosts(posts, filter), [posts, filter]);
  // The map and the feed start below the filter, which sits just under the header.
  const postsTop = headerHeight + FILTER_DROP + FILTER_HEIGHT + FILTER_ROOM;

  const pager = useAnimatedRef<Animated.ScrollView>();
  const x = useSharedValue(0);
  // Opens on the posts.
  const [page, setPage] = useState(PHOTOS);
  // Not while another screen (a collection, settings) is over it.
  const focused = useIsFocused();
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
        // Everything, so the day's posts are there to go to.
        setFilter(NO_FILTER);
        // Off screen, so at once.
        mapFeed.current?.openDay(day);
        pager.current?.scrollTo({ x: PHOTOS * width, animated: true });
      },
      openPost: (postId) => {
        setFilter(NO_FILTER);
        mapFeed.current?.openPost(postId);
        pager.current?.scrollTo({ x: PHOTOS * width, animated: true });
      },
      setLocked,
    }),
    [pager, width],
  );

  // The Posts page: the map or the feed, with the filter over them at the top, lined up with the header's titles.
  const postsPage = (feed: typeof mapFeed, onView: (view: PhotosView) => void) => (
    <View style={{ flex: 1 }}>
      <MapFeed
        ref={feed}
        posts={shownPosts}
        collections={collections}
        topInset={postsTop}
        onView={onView}
        loadingMore={loadingMore}
        waiting={waiting}
        // Its feed plays songs only while the Posts page is the one showing.
        active={page === PHOTOS && focused}
        map={(wiring) => (
          // A new map for each filter, so it opens again on the newest of them.
          <PhotoMap key={filterKey(filter)} posts={shownPosts} collections={collections} topInset={postsTop} loadingMore={loadingMore} waiting={waiting} {...wiring} />
        )}
      />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: headerHeight + FILTER_DROP, left: PAD, right: PAD, alignItems: 'flex-start' }}>
        <PostFilterSwitch value={filter} onChange={setFilter} />
      </View>
    </View>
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
                  <Profiler id="posts page" onRender={logSlowRender}>
                    {postsPage(mapFeed, setPhotosView)}
                  </Profiler>
                </View>
                <View style={{ width }}>
                  <Profiler id="collections page" onRender={logSlowRender}>
                    <CollectionsPage posts={posts} collections={collections} premade={smartCollections} />
                  </Profiler>
                </View>
                <View style={{ width, paddingTop: headerHeight }}>
                  <Profiler id="songs page" onRender={logSlowRender}>
                    <SongStack posts={posts} active={page === PAGES - 1} />
                  </Profiler>
                </View>
              </Animated.ScrollView>
            </GestureDetector>

            <CalendarHeader
              page={page}
              view={photosView}
              onView={(view) => mapFeed.current?.show(view)}
            />
          </PhotoZoomProvider>
        </View>
      </PagerContext.Provider>
    </HomeContext.Provider>
  );
}
