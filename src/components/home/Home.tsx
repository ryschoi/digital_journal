import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector, useNativeGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { GAP, useHeaderHeight } from '@/components/BoardHeader';
import { CalendarHeader, type PhotosView } from '@/components/calendar/CalendarHeader';
import type { Month } from '@/components/calendar/MonthView';
import { AROUND_MS, PhotoMap, type StartAt } from '@/components/calendar/PhotoMap';
import { SongStack } from '@/components/calendar/SongStack';
import { Feed, type FeedFocus, type FeedStage, type PhotoRect } from '@/components/feed/Feed';
import { PhotoZoomProvider } from '@/components/feed/PhotoZoom';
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
 * Switching the Posts page between the map and the feed from the header: the one being left lifts a little towards you as
 * it fades, and the new one settles up into place under it, so it reads as one becoming the other rather than a cut. Both
 * stay drawn all along (one unseen), so switching only moves and fades them, never builds one while it's animating.
 */
const LIFT_IN = { duration: 320, easing: Easing.out(Easing.cubic) };
const LIFT_IN_DELAY_MS = 50;
const LIFT_OUT = { duration: 200, easing: Easing.in(Easing.quad) };
/** If the feed hasn't found the post's photo by then, it just fades in (or out). */
const OPEN_GIVE_UP_MS = 4000;
/** The feed's built unseen this long after the app opens, so it's ready before it's first switched to. */
const FEED_EARLY_MS = 600;

/** How one of the two is drawn: how much it shows, how much bigger, and how far down. */
type Look = { opacity: SharedValue<number>; scale: SharedValue<number>; y: SharedValue<number> };
function useLook(shown: boolean): Look {
  const opacity = useSharedValue(shown ? 1 : 0);
  const scale = useSharedValue(1);
  const y = useSharedValue(0);
  return useMemo(() => ({ opacity, scale, y }), [opacity, scale, y]);
}
const lookStyle = (look: Look) => {
  'worklet';
  return { opacity: look.opacity.value, transform: [{ translateY: look.y.value }, { scale: look.scale.value }] };
};
/** Shown at once, as it is (the other's laid over it). */
const showNow = (look: Look) => {
  cancelAnimation(look.opacity);
  look.opacity.set(1);
  look.scale.set(1);
  look.y.set(0);
};
const hideNow = (look: Look) => {
  cancelAnimation(look.opacity);
  look.opacity.set(0);
};

/** The same function each render, always calling the latest `fn`, so what it's handed to needn't draw again. */
function useStable<A extends unknown[], R>(fn: (...args: A) => R) {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}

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
  const { posts, collections, loadingMore, waiting } = useJournal();
  const days = useMemo(() => byDay(posts), [posts]);
  // The day to scroll the feed to; `n` counts asks, so asking for the same day again scrolls again.
  const [focus, setFocus] = useState<FeedFocus | null>(null);
  const [locked, setLocked] = useState(false);
  // The month the calendar's scrolled to, for its header; this one when it's not been scrolled, or once you've left it.
  const [month, setMonth] = useState<Month | null>(null);
  // Counts taps on the month and year while on the calendar, each one going back to this month.
  const [toThisMonth, setToThisMonth] = useState(0);
  const [photosView, setPhotosView] = useState<PhotosView>('map');
  const mapLook = useLook(true);
  const feedLook = useLook(false);
  const mapStyle = useAnimatedStyle(() => lookStyle(mapLook));
  const feedStyle = useAnimatedStyle(() => lookStyle(feedLook));
  // The feed's built unseen soon after the app opens (or as soon as it's needed), then kept.
  const [feedBuilt, setFeedBuilt] = useState(false);
  useEffect(() => {
    const later = setTimeout(() => setFeedBuilt(true), FEED_EARLY_MS);
    return () => clearTimeout(later);
  }, []);
  // From the header: the one being left lifts away, the other settles in.
  const lift = (to: PhotosView) => {
    const [coming, going] = to === 'feed' ? [feedLook, mapLook] : [mapLook, feedLook];
    const from = (start: number, end: number) =>
      withSequence(withTiming(start, { duration: 0 }), withDelay(LIFT_IN_DELAY_MS, withTiming(end, LIFT_IN)));
    coming.opacity.set(from(0, 1));
    coming.scale.set(from(0.97, 1));
    coming.y.set(from(18, 0));
    going.opacity.set(withTiming(0, LIFT_OUT));
    going.scale.set(withTiming(1.03, LIFT_OUT));
  };
  // Where the map is when it's shown again (see StartAt); `n` counts them.
  const [mapStart, setMapStart] = useState<StartAt | null>(null);
  const showMapAt = (at: Omit<StartAt, 'n'>) => setMapStart((m) => ({ ...at, n: (m?.n ?? 0) + 1 }));
  // Opening a post tapped on the map (see AROUND_MS for the order): the feed, already built and unseen over the map,
  // scrolls to the post, centred, with everything but its photo hidden, and says where its photo is (`to`). The map's other
  // photos fade away as it glides its photo to exactly there. Then the feed's shown, at once: only its photo shows, right
  // over the map's, on the same board, so nothing changes; and everything else in the feed fades in around it.
  const [opening, setOpening] = useState<{ postId: string; to: PhotoRect | null } | null>(null);
  // Going back to the map from a post tapped in the feed (see `closePost`).
  const [closing, setClosing] = useState(false);
  // The post being brought on or taken off around its photo, and how much of everything else in the feed shows meanwhile.
  const [staged, setStaged] = useState<string | null>(null);
  const around = useSharedValue(1);
  const stage = useMemo<FeedStage | null>(() => (staged ? { postId: staged, rest: around } : null), [staged, around]);
  const giveUp = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(giveUp.current), []);
  const opened = () => {
    clearTimeout(giveUp.current);
    setPhotosView('feed');
    setOpening(null);
    setStaged(null);
  };
  const revealFeed = useStable(() => {
    clearTimeout(giveUp.current);
    showNow(feedLook);
    around.set(
      withTiming(1, { duration: AROUND_MS, easing: Easing.out(Easing.cubic) }, (done) => {
        if (!done) return;
        // Under the feed now, so it can go at once.
        mapLook.opacity.set(0);
        runOnJS(opened)();
      }),
    );
  });
  const openPost = useStable((id: string, photo: number) => {
    const post = posts.find((p) => p.id === id);
    if (!post || opening || closing) return;
    setFeedBuilt(true);
    hideNow(feedLook);
    cancelAnimation(around);
    around.set(0);
    setStaged(id);
    setFocus((f) => ({ day: dayKey(post.createdAt), postId: id, centered: true, photo, n: (f?.n ?? 0) + 1 }));
    setOpening({ postId: id, to: null });
    giveUp.current = setTimeout(revealFeed, OPEN_GIVE_UP_MS);
  });
  const onFocusPhoto = useStable((to: PhotoRect) => {
    setOpening((o) => (o && !o.to ? { ...o, to } : o));
    // Still shown if the map's glide never gets there.
    clearTimeout(giveUp.current);
    giveUp.current = setTimeout(revealFeed, OPEN_GIVE_UP_MS);
  });
  const openTo = useMemo(() => (opening?.to ? { postId: opening.postId, ...opening.to } : null), [opening]);

  // Going back, the other way round: everything around the post's photo in the feed fades away, while the map, under the
  // feed, puts the post's photo exactly where it is in the feed, with its other photos hidden. Once both are done the feed's
  // hidden at once (only its photo was showing, right over the map's), and the map glides back out, its other photos fading
  // back in as it settles. A post with no photo on the map goes back as the header does, to the photos from around then.
  const closeSteps = useRef({ placed: false, cleared: false });
  const closed = () => {
    clearTimeout(giveUp.current);
    hideNow(feedLook);
    setClosing(false);
    setStaged(null);
  };
  const closeStep = (step: 'placed' | 'cleared') => {
    closeSteps.current[step] = true;
    if (closeSteps.current.placed && closeSteps.current.cleared) closed();
  };
  const onPlaced = useStable(() => closeStep('placed'));
  const closePost = useStable((postId: string, photo: PhotoRect | null, page: number) => {
    if (opening || closing) return;
    const post = posts.find((p) => p.id === postId);
    const from = post?.kind === 'photo' ? photo : null;
    showMapAt({ postId, photo: page, from });
    setPhotosView('map');
    if (!from) return lift('map');
    closeSteps.current = { placed: false, cleared: false };
    // Shown under the feed, which hides it until its photo's in place.
    showNow(mapLook);
    setClosing(true);
    setStaged(postId);
    cancelAnimation(around);
    around.set(
      withTiming(0, { duration: AROUND_MS, easing: Easing.in(Easing.quad) }, (done) => {
        if (done) runOnJS(closeStep)('cleared');
      }),
    );
    giveUp.current = setTimeout(closed, OPEN_GIVE_UP_MS);
  });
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
        setFeedBuilt(true);
        setFocus((f) => ({ day, n: (f?.n ?? 0) + 1 }));
        // Off screen, so at once.
        showNow(feedLook);
        hideNow(mapLook);
        setPhotosView('feed');
        pager.current?.scrollTo({ x: PHOTOS * width, animated: true });
      },
      setLocked,
    }),
    [pager, width, feedLook, mapLook],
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
                {/* Both views are always there, laid over each other (the feed over the map); only the one showing can be
                    touched, and neither while one's turning into the other. */}
                <View style={{ width, overflow: 'hidden' }}>
                  <Animated.View pointerEvents={photosView === 'map' && !between ? 'auto' : 'none'} style={[fill, mapStyle]}>
                    <PhotoMap
                      posts={posts}
                      collections={collections}
                      topInset={headerHeight}
                      onOpenPost={openPost}
                      openTo={openTo}
                      onOpened={revealFeed}
                      startAt={mapStart}
                      onPlaced={onPlaced}
                      loadingMore={loadingMore}
                      waiting={waiting}
                    />
                  </Animated.View>
                  {feedBuilt ? (
                    <Animated.View pointerEvents={photosView === 'feed' && !between ? 'auto' : 'none'} style={[fill, feedStyle]}>
                      <Feed
                        posts={posts}
                        collections={collections}
                        focus={focus}
                        topInset={headerHeight + GAP}
                        onFocusPhoto={onFocusPhoto}
                        onTapPost={closePost}
                        stage={stage}
                        loadingMore={loadingMore}
                        waiting={waiting}
                      />
                    </Animated.View>
                  ) : null}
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
                // Switched by hand, the feed opens on the newest post (not a day last opened from the calendar), and the map
                // as it opens.
                if (view === photosView || between) return;
                setStaged(null);
                setFeedBuilt(true);
                if (view === 'feed') setFocus((f) => ({ day: dayKey(), n: (f?.n ?? 0) + 1 }));
                else showMapAt({});
                setPhotosView(view);
                lift(view);
              }}
            />
          </PhotoZoomProvider>
        </View>
      </PagerContext.Provider>
    </HomeContext.Provider>
  );
}
