import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector, useNativeGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Keyframe,
  LayoutAnimationConfig,
  runOnJS,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { GAP, useHeaderHeight } from '@/components/BoardHeader';
import { CalendarHeader, type PhotosView } from '@/components/calendar/CalendarHeader';
import type { Month } from '@/components/calendar/MonthView';
import { CLOSE_FADE_MS, PhotoMap, type StartAt } from '@/components/calendar/PhotoMap';
import { SongStack } from '@/components/calendar/SongStack';
import { Feed, type FeedFocus, type PhotoRect } from '@/components/feed/Feed';
import { Profile } from '@/components/profile/Profile';
import { byDay, dayKey } from '@/posts/days';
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
 * Switching the Posts page between the map and the feed: the one being left lifts a little towards you as it fades, and
 * the new one settles up into place under it, so it reads as one becoming the other rather than a cut. (Reduce Motion
 * turns it off, as all layout animations do.)
 */
const VIEW_IN = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 18 }, { scale: 0.97 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: Easing.out(Easing.cubic) },
})
  .duration(360)
  .delay(70);
const VIEW_OUT = new Keyframe({
  0: { opacity: 1, transform: [{ scale: 1 }] },
  100: { opacity: 0, transform: [{ scale: 1.03 }], easing: Easing.in(Easing.quad) },
}).duration(220);

/** How long the feed takes to fade in over the map, opening a post tapped there. */
const OPEN_FADE_MS = 220;
/** If the feed hasn't found the post's photo by then, it just fades in. */
const OPEN_GIVE_UP_MS = 1500;

/**
 * The app's pages side by side, swiped between: the calendar, every photo, and
 * every song, under a header naming them. It opens on the photos, which show on
 * the map or, switched from the header, as a feed of every post one after another
 * (where new posts are made). There's no history: wherever you go is where you
 * are, so there's nothing to go back to.
 */
export function Home() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const { posts, collections } = useJournal();
  const days = useMemo(() => byDay(posts), [posts]);
  // The day to scroll the feed to; `n` counts asks, so asking for the same day again scrolls again.
  const [focus, setFocus] = useState<FeedFocus | null>(null);
  const [locked, setLocked] = useState(false);
  // The month the calendar's scrolled to, for its header; this one when it's not been scrolled, or once you've left it.
  const [month, setMonth] = useState<Month | null>(null);
  // Counts taps on the month and year while on the calendar, each one going back to this month.
  const [toThisMonth, setToThisMonth] = useState(0);
  const [photosView, setPhotosView] = useState<PhotosView>('map');
  // Opening a post tapped on the map: the feed opens unseen over the map, centred on the post, and says where its photo is
  // (`to`); the map glides its photo to exactly there; then the feed fades in, so the photo stays put while the posts
  // around it appear.
  const [opening, setOpening] = useState<{ postId: string; to: PhotoRect | null } | null>(null);
  const feedShows = useSharedValue(1);
  const feedFade = useAnimatedStyle(() => ({ opacity: feedShows.value }));
  const giveUp = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(giveUp.current), []);
  const opened = () => {
    clearTimeout(giveUp.current);
    setPhotosView('feed');
    setOpening(null);
  };
  const revealFeed = () => {
    clearTimeout(giveUp.current);
    feedShows.set(
      withTiming(1, { duration: OPEN_FADE_MS }, (done) => {
        if (done) runOnJS(opened)();
      }),
    );
  };
  const openPost = (id: string) => {
    const post = posts.find((p) => p.id === id);
    if (!post || opening) return;
    feedShows.set(0);
    setFocus((f) => ({ day: dayKey(post.createdAt), postId: id, centered: true, n: (f?.n ?? 0) + 1 }));
    setOpening({ postId: id, to: null });
    giveUp.current = setTimeout(revealFeed, OPEN_GIVE_UP_MS);
  };
  // Going back to the map from a post tapped in the feed, the other way round: the map opens under the feed with the post's
  // photo exactly where it is in the feed, the feed fades away, and the map glides back out. A post with no photo on the map
  // goes back as the header does, to the photos from around then.
  const [mapStart, setMapStart] = useState<StartAt | null>(null);
  const [closing, setClosing] = useState(false);
  const closed = () => {
    clearTimeout(giveUp.current);
    setClosing(false);
  };
  const hideFeed = () => {
    clearTimeout(giveUp.current);
    feedShows.set(
      withTiming(0, { duration: CLOSE_FADE_MS }, (done) => {
        if (done) runOnJS(closed)();
      }),
    );
  };
  const closePost = (postId: string, photo: PhotoRect | null) => {
    if (opening || closing) return;
    const post = posts.find((p) => p.id === postId);
    const from = post?.kind === 'photo' ? photo : null;
    setMapStart({ postId, from });
    if (from) {
      feedShows.set(1);
      setClosing(true);
      giveUp.current = setTimeout(hideFeed, OPEN_GIVE_UP_MS);
    }
    setPhotosView('map');
  };
  // Mid-way between them, neither can be tapped into the other.
  const between = opening !== null || closing;
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

  const pager = useAnimatedRef<Animated.ScrollView>();
  const x = useSharedValue(0);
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
        setFocus((f) => ({ day, n: (f?.n ?? 0) + 1 }));
        setPhotosView('feed');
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
          <GestureDetector gesture={pagerGesture}>
            <Animated.ScrollView
              ref={pager}
              horizontal
              pagingEnabled
              bounces={false}
              scrollEnabled={!locked}
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              // Opens on the photos.
              contentOffset={{ x: PHOTOS * width, y: 0 }}
              onScroll={onScroll}
              scrollEventThrottle={16}
              style={{ flex: 1 }}
            >
              {/* The pages start under the header. The profile, the photos and the feed run on up under it (behind its blur)
                  as they scroll, rather than being cut off below it; the songs stay below it. */}
              <View style={{ width }}>
                <Profile days={days} posts={posts} collections={collections} active={page === CALENDAR} onMonth={setMonth} toThisMonth={toThisMonth} />
              </View>
              {/* Both views are laid over each other while one turns into the other (switched from the header, or opening a
                  post, or going back from one). Not on opening the app, only on switching. The feed is over the map. */}
              <View style={{ width, overflow: 'hidden' }}>
                <LayoutAnimationConfig skipEntering>
                  {photosView === 'map' ? (
                    // Opening a post, the feed fades in over it, so it goes without animating out.
                    <Animated.View key="map" entering={closing ? undefined : VIEW_IN} exiting={opening ? undefined : VIEW_OUT} style={fill}>
                      <PhotoMap
                        posts={posts}
                        collections={collections}
                        topInset={headerHeight}
                        onOpenPost={openPost}
                        openTo={opening?.to ? { postId: opening.postId, ...opening.to } : null}
                        onOpened={revealFeed}
                        startAt={mapStart}
                        onPlaced={hideFeed}
                      />
                    </Animated.View>
                  ) : null}
                  {photosView === 'feed' || between ? (
                    <Animated.View
                      key="feed"
                      entering={opening ? undefined : VIEW_IN}
                      // Going back to a photo on the map, it fades away over it, so it goes without animating out.
                      exiting={closing ? undefined : VIEW_OUT}
                      // Untouchable over the map while it fades in or away.
                      pointerEvents={between ? 'none' : 'auto'}
                      style={[fill, between ? feedFade : null]}
                    >
                      <Feed
                        posts={posts}
                        collections={collections}
                        focus={focus}
                        topInset={headerHeight + GAP}
                        onFocusPhoto={(to) => {
                          setOpening((o) => (o && !o.to ? { ...o, to } : o));
                          // Still fades in if the map's glide never finishes.
                          clearTimeout(giveUp.current);
                          giveUp.current = setTimeout(revealFeed, OPEN_GIVE_UP_MS);
                        }}
                        onTapPost={closePost}
                      />
                    </Animated.View>
                  ) : null}
                </LayoutAnimationConfig>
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
            onView={(view) => {
              // Switched by hand, the feed opens on the newest post (not a day last opened from the calendar).
              clearTimeout(giveUp.current);
              feedShows.set(1);
              setClosing(false);
              setMapStart(null);
              setOpening(null);
              setFocus(null);
              setPhotosView(view);
            }}
          />
        </View>
      </PagerContext.Provider>
    </HomeContext.Provider>
  );
}
