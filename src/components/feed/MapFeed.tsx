import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { GAP } from '@/components/BoardHeader';
import { AROUND_MS, type OpenTo, type StartAt } from '@/components/calendar/PhotoMap';
import { dayKey } from '@/posts/days';
import type { Collection, Post } from '@/posts/types';

import { Feed, type FeedFocus, type FeedStage, type PhotoRect } from './Feed';
import { FlipPhoto } from './FlipPhoto';

/** How the posts show: scattered on the map, or one after another down the page as a feed. */
export type PhotosView = 'map' | 'feed';

/**
 * Switching between the map and the feed from a header: the one being left lifts a little towards you as it fades, and the
 * new one settles up into place under it, so it reads as one becoming the other rather than a cut. Both stay drawn all along
 * (one unseen), so switching only moves and fades them, never builds one while it's animating.
 */
const LIFT_IN = { duration: 320, easing: Easing.out(Easing.cubic) };
const LIFT_IN_DELAY_MS = 50;
const LIFT_OUT = { duration: 200, easing: Easing.in(Easing.quad) };
/** If the feed hasn't found the post's photo by then, it just fades in (or out). */
const OPEN_GIVE_UP_MS = 4000;
/** The feed's built unseen this long after it's first shown, so it's ready before it's first switched to. */
const FEED_EARLY_MS = 600;

/** TEMPORARY: photos tapped on the map flip open (see FlipPhoto) rather than gliding into the feed. Set to false for the glide. */
const FLIP_PHOTOS: boolean = true;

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

/** What the map's handed, to open a tapped photo's post in the feed and to come back to it (see PostMap). */
export type MapWiring = {
  onOpenPost: (postId: string, photo: number) => void;
  openTo: OpenTo | null;
  onOpened: () => void;
  startAt: StartAt | null;
  onPlaced: () => void;
};

export type MapFeedHandle = {
  /** Switches to the map or the feed, as the header's button does. */
  show: (view: PhotosView) => void;
  /** Shows the feed at once (it's off screen), scrolled to a day. */
  openDay: (day: string) => void;
  /** Shows the feed at once, scrolled to a post (centred). */
  openPost: (postId: string) => void;
};

/**
 * Posts on a map, or as a feed, laid over each other and switched between. Tap a photo on the map and it glides to exactly
 * where it is in the feed as everything else on the map fades away, then the feed fades in around it; tap a post in the feed
 * and the same happens the other way round (see AROUND_MS for the order). `map` draws the map with what it's handed (a
 * PhotoMap or PostMap), so it can be whichever. `onView` hears which one it's on, or going to, for the header's button; `ref`
 * switches it.
 */
export function MapFeed({
  posts,
  collections,
  topInset,
  map,
  onView,
  newPost = true,
  loadingMore,
  waiting,
  paged = false,
  ref,
}: {
  /** The feed one post at a time (see Feed's `paged`): a collection's. */
  paged?: boolean;
  posts: Post[];
  collections: Collection[];
  /** How tall the header floating over both is. */
  topInset: number;
  map: (wiring: MapWiring) => ReactNode;
  onView?: (view: PhotosView) => void;
  /** Whether the feed has its + for posting. */
  newPost?: boolean;
  loadingMore?: boolean;
  waiting?: number;
  ref?: Ref<MapFeedHandle>;
}) {
  // The day to scroll the feed to; `n` counts asks, so asking for the same day again scrolls again.
  const [focus, setFocus] = useState<FeedFocus | null>(null);
  const [view, setViewOnly] = useState<PhotosView>('map');
  const heard = useStable((v: PhotosView) => onView?.(v));
  const setView = (v: PhotosView) => {
    setViewOnly(v);
    heard(v);
  };
  const mapLook = useLook(true);
  const feedLook = useLook(false);
  const mapStyle = useAnimatedStyle(() => lookStyle(mapLook));
  const feedStyle = useAnimatedStyle(() => lookStyle(feedLook));
  // The feed's built unseen soon after it's first shown (or as soon as it's needed), then kept.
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
  // TEMPORARY: the photo opened big over the map (see FlipPhoto).
  const [flipped, setFlipped] = useState<{ postId: string; photo: number } | null>(null);
  const flippedPost = flipped ? posts.find((p) => p.id === flipped.postId) : undefined;
  // The post being brought on or taken off around its photo, and how much of everything else in the feed shows meanwhile.
  const [staged, setStaged] = useState<string | null>(null);
  const around = useSharedValue(1);
  const stage = useMemo<FeedStage | null>(() => (staged ? { postId: staged, rest: around } : null), [staged, around]);
  const giveUp = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(giveUp.current), []);
  const opened = () => {
    clearTimeout(giveUp.current);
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
    // TEMPORARY: a photo opens big and flips to its song and caption, instead of gliding into the feed (see FlipPhoto).
    if (FLIP_PHOTOS && post.kind === 'photo') return setFlipped({ postId: id, photo });
    setFeedBuilt(true);
    // A song or a note has no photo to glide to its place in the feed: the feed just fades in, scrolled to it, as it does from the header's button.
    if (post.kind !== 'photo') {
      setFocus((f) => ({ day: dayKey(post.createdAt), postId: id, centered: true, photo, n: (f?.n ?? 0) + 1 }));
      setView('feed');
      lift('feed');
      return;
    }
    hideNow(feedLook);
    cancelAnimation(around);
    around.set(0);
    setStaged(id);
    setFocus((f) => ({ day: dayKey(post.createdAt), postId: id, centered: true, photo, n: (f?.n ?? 0) + 1 }));
    setOpening({ postId: id, to: null });
    // Where it's going, straight away, so the header's button turns with it (nothing can be touched meanwhile).
    setView('feed');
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
    setView('map');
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

  useImperativeHandle(ref, () => ({
    show: (to) => {
      // Switched by hand, the feed opens on the newest post (not a day last opened from the calendar), and the map as it opens.
      if (to === view || between) return;
      setStaged(null);
      setFeedBuilt(true);
      if (to === 'feed') setFocus((f) => ({ day: dayKey(), n: (f?.n ?? 0) + 1 }));
      else showMapAt({});
      setView(to);
      lift(to);
    },
    openPost: (id) => {
      const post = posts.find((p) => p.id === id);
      if (!post) return;
      setFeedBuilt(true);
      setFocus((f) => ({ day: dayKey(post.createdAt), postId: id, centered: true, photo: 0, n: (f?.n ?? 0) + 1 }));
      showNow(feedLook);
      hideNow(mapLook);
      setView('feed');
    },
    openDay: (day) => {
      setFeedBuilt(true);
      setFocus((f) => ({ day, n: (f?.n ?? 0) + 1 }));
      showNow(feedLook);
      hideNow(mapLook);
      setView('feed');
    },
  }));

  const wiring = useMemo<MapWiring>(
    () => ({ onOpenPost: openPost, openTo, onOpened: revealFeed, startAt: mapStart, onPlaced }),
    [openPost, openTo, revealFeed, mapStart, onPlaced],
  );

  return (
    <View style={{ flex: 1, overflow: 'hidden' }}>
      {/* Both are always there, laid over each other (the feed over the map); only the one showing can be touched, and
          neither while one's turning into the other. */}
      <Animated.View pointerEvents={view === 'map' && !between ? 'auto' : 'none'} style={[fill, mapStyle]}>
        {map(wiring)}
      </Animated.View>
      {feedBuilt ? (
        <Animated.View pointerEvents={view === 'feed' && !between ? 'auto' : 'none'} style={[fill, feedStyle]}>
          <Feed
            posts={posts}
            collections={collections}
            focus={focus}
            topInset={topInset + GAP}
            onFocusPhoto={onFocusPhoto}
            onTapPost={closePost}
            stage={stage}
            newPost={newPost}
            loadingMore={loadingMore}
            waiting={waiting}
            paged={paged}
          />
        </Animated.View>
      ) : null}
      {flipped && flippedPost?.kind === 'photo' ? <FlipPhoto post={flippedPost} photo={flipped.photo} onClose={() => setFlipped(null)} /> : null}
    </View>
  );
}

const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
