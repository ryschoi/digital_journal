import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { View, type ViewInstance } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FEED_PAD } from '@/components/BoardHeader';
import { CircleButton } from '@/components/feed/CircleButton';
import type { PostChoices } from '@/components/feed/postActions';
import { photoUri, PostView } from '@/components/feed/PostView';
import type { Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

/** Where a photo is on screen, from the top left of what this is laid over. */
export type ScreenRect = { x: number; y: number; width: number; height: number };

/** How long the board takes to cover the map around the photo, and to uncover it at the end. */
const CLEAR_MS = 150;
/** How long the photo glides from the map to its place in the post, and back. */
const OPEN_GLIDE_MS = 380;
const CLOSE_GLIDE_MS = 380;
/** How long everything else in the post (and the close button) takes to come in around the photo, and to go. */
const AROUND_MS = 180;
/** How tall the close button is (the large glass one on iOS), which the post starts below. */
const CLOSE_SIZE = 48;
/** How far the post's pulled down past its top, let go, to close it. */
const PULL_CLOSE = 80;
/**
 * Pulled down, the post shrinks into a card (see FullPost): pulled this far, it's as small as it gets, by this much, with
 * corners this round, and the board round it lets the map show through this much.
 */
const PULL_FULL = 220;
const CARD_SHRINK = 0.1;
const CARD_RADIUS = 28;
const CARD_SEE_MAP = 0.5;

/**
 * A photo's post in full, as it is in the feed, over everything, opened from the photo on the map (`from`) as the map opens
 * one in the feed: the board covers what's around the photo, then the photo alone glides to its place in the post, and
 * everything else in it (and the close button) fades in around it together. Closing goes the same way round in reverse,
 * back to `from`, and `onClosed` hears once it's gone: from the close button, or pulling it down past its top and letting go. Without `from` (or a photo to glide) it just fades in and out.
 */
export function FullPost({
  post,
  photo,
  from,
  width,
  choices,
  onClosed,
}: {
  post: Post;
  photo: number;
  from: ScreenRect | null;
  width: number;
  choices: PostChoices;
  onClosed: () => void;
}) {
  const { colors, shadow, space } = useTheme();
  const insets = useSafeAreaInsets();
  const picture = post.kind === 'photo' ? post.photos[photo] : undefined;
  const glides = from !== null && picture !== undefined;

  // The board over the map; the post (shown once the photo's arrived, right under the one gliding); what's around its photo.
  const board = useSharedValue(0);
  const content = useSharedValue(0);
  const rest = useSharedValue(0);
  // The photo gliding between the map and the post.
  const hero = useSharedValue(0);
  const hx = useSharedValue(from?.x ?? 0);
  const hy = useSharedValue(from?.y ?? 0);
  const hw = useSharedValue(from?.width ?? 0);
  const hh = useSharedValue(from?.height ?? 0);

  const root = useRef<ViewInstance>(null);
  const shown = useRef<ViewInstance | null>(null);
  const closing = useRef(false);

  // Where the post's photo is, from the top left of this.
  const measure = (then: (to: ScreenRect | null) => void) => {
    const el = shown.current;
    if (!root.current || !el) return then(null);
    root.current.measureInWindow((rx, ry) => el.measureInWindow((x, y, w, h) => then(w > 0 ? { x: x - rx, y: y - ry, width: w, height: h } : null)));
  };

  const bringOnRest = () => {
    rest.set(withTiming(1, { duration: AROUND_MS, easing: Easing.out(Easing.cubic) }));
  };
  const landed = () => {
    content.set(1);
    hero.set(0);
    bringOnRest();
  };

  // Opening, once the post's laid out (and its photo can be found).
  const opened = useRef(false);
  const open = () => {
    if (opened.current) return;
    opened.current = true;
    board.set(withTiming(1, { duration: CLEAR_MS }));
    if (!glides) {
      content.set(withTiming(1, { duration: CLEAR_MS }));
      return bringOnRest();
    }
    measure((to) => {
      if (!to) return landed();
      const glide = { duration: OPEN_GLIDE_MS, easing: Easing.inOut(Easing.cubic) };
      const after = (v: number, end?: () => void) =>
        withDelay(CLEAR_MS, withTiming(v, glide, (done) => {
          'worklet';
          if (done && end) runOnJS(end)();
        }));
      hero.set(1);
      hx.set(after(to.x));
      hy.set(after(to.y));
      hw.set(after(to.width));
      hh.set(after(to.height, landed));
    });
  };

  // `pulled`: let go after pulling it down, as a card (see PULL_FULL), which flies straight back to its photo on the map.
  const close = (pulled = false) => {
    if (closing.current) return;
    closing.current = true;
    const gone = () => onClosed();
    const uncover = () =>
      board.set(withTiming(0, { duration: CLEAR_MS }, (done) => {
        'worklet';
        if (done) runOnJS(gone)();
      }));
    const out = { duration: AROUND_MS, easing: Easing.in(Easing.quad) };
    if (!glides || !from) {
      rest.set(withTiming(0, out));
      content.set(withTiming(0, out));
      return uncover();
    }
    // Everything around the photo goes, then the photo glides back to the map, and the board uncovers it there.
    const back = () =>
      measure((at) => {
        if (at) {
          hx.set(at.x);
          hy.set(at.y);
          hw.set(at.width);
          hh.set(at.height);
        }
        hero.set(1);
        // Pulled, the card fades from around the photo as the photo flies off; otherwise it's already gone around it.
        content.set(pulled ? withTiming(0, { duration: CLEAR_MS }) : 0);
        const glide = { duration: CLOSE_GLIDE_MS, easing: Easing.inOut(Easing.cubic) };
        hx.set(withTiming(from.x, glide));
        hy.set(withTiming(from.y, glide));
        hw.set(withTiming(from.width, glide));
        hh.set(withTiming(from.height, glide, (done) => {
          'worklet';
          if (done) runOnJS(uncover)();
        }));
      });
    if (pulled) return back();
    rest.set(withTiming(0, out, (done) => {
      'worklet';
      if (done) runOnJS(back)();
    }));
  };

  // Still opened if laying out never says so.
  useEffect(() => {
    const later = setTimeout(open, 300);
    return () => clearTimeout(later);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pulled down past its top, it shrinks into a card with rounded corners, as the App Store's stories do, the map showing
  // round its edges; let go far enough and it closes from there, still that size (`held`), or it springs back.
  const pull = useSharedValue(0);
  const held = useSharedValue<number | null>(null);
  const scroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      pull.set(Math.max(0, -e.contentOffset.y));
    },
    onEndDrag: (e) => {
      if (-e.contentOffset.y <= PULL_CLOSE || held.value !== null) return;
      held.set(pull.value);
      runOnJS(close)(true);
    },
  });
  const pulledBy = () => {
    'worklet';
    return Math.min(1, (held.value ?? pull.value) / PULL_FULL);
  };
  const boardStyle = useAnimatedStyle(() => ({ opacity: board.value * (1 - CARD_SEE_MAP * pulledBy()) }));
  const contentStyle = useAnimatedStyle(() => {
    const p = pulledBy();
    return { opacity: content.value, borderRadius: CARD_RADIUS * p, transform: [{ scale: 1 - CARD_SHRINK * p }] };
  });
  const restStyle = useAnimatedStyle(() => ({ opacity: rest.value }));
  const heroStyle = useAnimatedStyle(() => ({
    opacity: hero.value,
    left: hx.value,
    top: hy.value,
    width: hw.value,
    height: hh.value,
  }));

  const closeTop = insets.top + space[6];
  return (
    <View ref={root} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.board }, boardStyle]} />
      <Animated.View style={[{ flex: 1, overflow: 'hidden', backgroundColor: colors.board, boxShadow: shadow.high }, contentStyle]}>
        <Animated.ScrollView
          onScroll={scroll}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingHorizontal: FEED_PAD,
            // Below the close button, so the photo's never under it.
            paddingTop: closeTop + CLOSE_SIZE + space[6],
            paddingBottom: insets.bottom + space[6],
          }}
          showsVerticalScrollIndicator={false}
          // Pulled down past its top and let go, it closes, back to the map; it can be pulled even when it all fits.
          alwaysBounceVertical
        >
          <View onLayout={() => requestAnimationFrame(open)}>
            <PostView
              post={post}
              width={width - FEED_PAD * 2}
              choices={choices}
              showPage={{ page: photo, n: 1 }}
              photoRef={(el) => void (shown.current = el)}
              rest={rest}
            />
          </View>
        </Animated.ScrollView>
        {/* On the card, so it shrinks with it. */}
        <Animated.View style={[{ position: 'absolute', top: closeTop, right: space[4] }, restStyle]}>
          <CircleButton systemImage="xmark" materialIcon="close" label="Close" onPress={() => close()} />
        </Animated.View>
      </Animated.View>
      {picture ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute' }, heroStyle]}>
          <Image source={{ uri: photoUri(picture) }} contentFit="cover" style={{ width: '100%', height: '100%' }} />
        </Animated.View>
      ) : null}
    </View>
  );
}
