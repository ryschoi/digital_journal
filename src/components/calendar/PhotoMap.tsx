import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDecay,
  withDelay,
  withSequence,
  withTiming,
  FadeIn,
  FadeOut,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_SPACE, PAD } from '@/components/BoardHeader';
import { PostCaption } from '@/components/feed/PostView';
import { Text } from '@/components/ui';
import { dayKey } from '@/posts/days';
import type { Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { PageSwipe, usePagerGesture } from './pager';

/** How far in from either side, and down from the top, a swipe turns the page rather than moving the map, as with the iOS back swipe. */
const EDGE = 24;
const TOP_EDGE = 44;
/** How far above the usual bottom room the scroll bar sits (here, a little into it). Below it, above the tab bar, a swipe turns the page. */
const SWIPE_ROOM = -8;
/** A photo's longer side, before it grows or shrinks with its distance from the middle. */
const SMALLEST = 60;
const LARGEST = 100;
/** Photos in the middle of the screen are drawn this much bigger, and ones at the edges this much smaller. */
const MIDDLE_SCALE = 1.8;
const EDGE_SCALE = 0.8;
/** The least space between two photos, even both at their biggest; each photo adds up to `ROOMY` more of its own. */
const GAP = 12;
const ROOMY = 40;
/** Left to right, oldest to newest: how far each photo sits from the one before it on the same day, and how much further when it's from an earlier day (however many days earlier: days without photos take no room). */
const SAME_DAY_STEP = 36;
const DAY_STEP = 48;
/** How far above or below the middle a photo aims for, and the furthest it can go; a busy day spreads sideways instead. */
const SPREAD = 70;
const BAND = 130;
/** How often a photo starts a stack with the next one from the same day: one right above the other. */
const STACK = 0.6;
/** On screen, the space kept above the highest photo and below the lowest (with room for a caption above the date, which already has room); the map can't be dragged up or down any further. */
const TOP_SPACE = 40;
const BOTTOM_SPACE_BELOW = 40 + 3 * 16 + 4;
/** How far the map zooms in; it zooms out until every photo fits. */
const MAX_ZOOM = 2.5;
/** The scroll bar along the bottom, above the tab bar: the room its line takes, and the date above it; how thick its line is; and its handle's size. */
const SCRUB_BAR = 36;
const SCRUB_LABEL = 20;
const SCRUB_ROOM = SCRUB_BAR + SCRUB_LABEL;
const SCRUB_LINE = 2;
const SCRUB_HANDLE = 16;
const SCRUB_HANDLE_WIDTH = 6;
/** A photo drawn more than this much bigger than its map size is kept at full size, so it isn't blurry. */
const SHARP_FROM = 1.15;
/**
 * The bigger a photo's drawn, the more it shows beneath it, as in the feed: less
 * than `DATE_FROM` wide (the least that fits the date), nothing; then the date it
 * was posted; from `CAPTION_FROM`, about when it fills the screen, its post's
 * caption too, up to `CAPTION_LINES` long.
 */
const DATE_FROM = 90;
const CAPTION_FROM = 220;
const CAPTION_LINES = 3;
/** Room kept below each photo for its date: the caption's built-in space above it, and the date's height. */
const DATE_ROOM = 16 + 14;

/** A photo posted, and the post's caption. */
type MapItem = {
  key: string;
  day: string;
  createdAt: number;
  uri: string;
  aspect: number;
  note?: string;
};
/** A photo on the map: its centre (the map's middle is 0, 0) and size. */
type Placed = MapItem & { x: number; y: number; width: number; height: number };

/** "Oct 14", with the year if it isn't this one. */
const dateOf = (at: number) =>
  new Date(at).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: new Date(at).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });

/** Repeatable random numbers in [0, 1), the same for the same seed. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Lays the photos out in date order, left to right, the newest at the middle
 * and older ones to its left. How far along each one sits starts from its
 * date: close to the one before it on the same day, a little further on another
 * day, however long before; days without photos take no room. How high it sits is random, but kept close to the middle: it aims a
 * little above or below and takes the nearest free spot. When there's no room
 * that close, it moves further left until there is, so a day with more photos
 * takes up more of the map's width. Some photos from the same day stack, one
 * right above the other at the same spot along. Spots are kept free for each photo at its
 * biggest size, and for its date below it, so photos never overlap wherever
 * they're dragged. Every photo gets its own size, breathing room and height
 * from its id, so each looks placed by hand.
 */
function scatter(photos: MapItem[]): Placed[] {
  const placed: (Placed & { room: number })[] = [];
  // Whether the last photo kept a spot free for the next, right across the middle from it.
  let partnerSpot: { x: number; y: number } | null = null;
  photos.forEach((photo, i) => {
    const own = random(hash(photo.key));
    const long = SMALLEST + own() * (LARGEST - SMALLEST);
    const width = photo.aspect >= 1 ? long : long * photo.aspect;
    const height = photo.aspect >= 1 ? long / photo.aspect : long;
    const room = GAP + own() * ROOMY;

    const free = (x: number, y: number) =>
      placed.every(
        (q) =>
          Math.abs(x - q.x) >= ((width + q.width) * MIDDLE_SCALE) / 2 + Math.max(room, q.room) ||
          // Each photo's date hangs below it, unscaled.
          Math.abs(y - q.y) >= ((height + q.height) * MIDDLE_SCALE) / 2 + DATE_ROOM + Math.max(room, q.room),
      );
    // From `x`, the first free spot within the band, looking a little further up and down from `aim` each try; if it's full
    // there, step left and look again. `alsoFree` asks for another spot to be free too.
    const find = (start: number, aim: number, alsoFree?: (x: number, y: number) => boolean) => {
      for (let x = start; ; x -= 4) {
        for (let off = 0; off <= BAND * 2; off += 4) {
          for (const y of [aim + off, aim - off]) {
            if (Math.abs(y) <= BAND && free(x, y) && (!alsoFree || alsoFree(x, y))) return { x, y };
          }
        }
      }
    };

    // `photos` is newest first, so each one goes to the left of the one before it.
    const prev = placed.at(-1);
    const sameDay = prev?.day === photo.day;
    let spot: { x: number; y: number };
    if (!prev) {
      spot = { x: 0, y: 0 };
    } else if (sameDay && partnerSpot) {
      // Stacked right above or below the last one, in the spot it kept free.
      spot = find(partnerSpot.x, partnerSpot.y);
    } else {
      const start = prev.x - SAME_DAY_STEP - (sameDay ? 0 : DAY_STEP);
      // Some photos start a stack with the next one from the same day: one above the middle, one below, at the same spot
      // along. It goes where there's room for both, keeping the other spot for the next one.
      if (photos[i + 1]?.day === photo.day && own() < STACK) {
        const side = own() < 0.5 ? -1 : 1;
        const apart = height * MIDDLE_SCALE + DATE_ROOM + room;
        spot = find(start, (side * apart) / 2, (x, y) => free(x, y - side * apart));
        partnerSpot = { x: spot.x, y: spot.y - side * apart };
        placed.push({ ...photo, ...spot, width, height, room });
        return;
      }
      spot = find(start, (own() * 2 - 1) * SPREAD);
    }
    partnerSpot = null;
    placed.push({ ...photo, ...spot, width, height, room });
  });
  return placed;
}

/** How much bigger a photo is drawn, for how far its centre is from the middle of the screen. */
function scaleAt(distance: number, reach: number) {
  'worklet';
  return interpolate(distance, [0, reach], [MIDDLE_SCALE, EDGE_SCALE], Extrapolation.CLAMP);
}

/** Where on screen a photo's centre is drawn, how far that is from the middle, and how much it's scaled, zoom included. */
function drawn(photo: Placed, view: Camera, middle: { x: number; y: number }, reach: number) {
  'worklet';
  const x = middle.x + (view.x.value + photo.x) * view.zoom.value;
  const y = middle.y + (view.y.value + photo.y) * view.zoom.value;
  const distance = Math.hypot(x - middle.x, y - middle.y);
  return { x, y, distance, scale: scaleAt(distance, reach) * view.zoom.value };
}

/** The point of the map at the middle of the screen (negated, in the map's own units), and how far it's zoomed. */
type Camera = { x: SharedValue<number>; y: SharedValue<number>; zoom: SharedValue<number> };

/** A photo's date, and its caption if `withCaption`, laid out as in the feed (without ⋮), as wide as it's drawn and right under it, the same size however big it's drawn. */
function MapCaption({ photo, view, middle, reach, withCaption }: { photo: Placed; view: Camera; middle: { x: number; y: number }; reach: number; withCaption: boolean }) {
  const style = useAnimatedStyle(() => {
    const { x, y, scale } = drawn(photo, view, middle, reach);
    return {
      width: photo.width * scale,
      transform: [{ translateX: x - (photo.width * scale) / 2 }, { translateY: y + (photo.height * scale) / 2 }],
    };
  });
  return (
    <Animated.View pointerEvents="none" entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} style={[style, { position: 'absolute', left: 0, top: 0 }]}>
      {/* Just the date sits tighter, close under the photo and flush with its left edge. */}
      <PostCaption text={withCaption ? (photo.note?.trim() ?? '') : ''} time={dateOf(photo.createdAt)} lines={CAPTION_LINES} compact={!withCaption} />
    </Animated.View>
  );
}

function MapPhoto({ photo, view, middle, reach }: { photo: Placed; view: Camera; middle: { x: number; y: number }; reach: number }) {
  const { colors, shadow } = useTheme();
  // The image is shrunk to the size it's drawn at when it loads, so it blurs once it's drawn bigger. While it's drawn bigger
  // than its map size, it's kept at full size instead, so it stays sharp. Only then, as keeping every photo at full size would
  // take a lot of memory.
  const [sharp, setSharp] = useState(false);
  useAnimatedReaction(
    () => drawn(photo, view, middle, reach).scale > SHARP_FROM,
    (now, before) => {
      if (now !== before) runOnJS(setSharp)(now);
    },
  );
  const style = useAnimatedStyle(() => {
    const { x, y, scale } = drawn(photo, view, middle, reach);
    return {
      transform: [{ translateX: x - photo.width / 2 }, { translateY: y - photo.height / 2 }, { scale }],
    };
  });
  // What it shows beneath it, for how big it's drawn.
  const [shows, setShows] = useState<'nothing' | 'date' | 'caption'>('nothing');
  useAnimatedReaction(
    () => {
      const width = photo.width * drawn(photo, view, middle, reach).scale;
      return width >= CAPTION_FROM ? 'caption' : width >= DATE_FROM ? 'date' : 'nothing';
    },
    (now, before) => {
      if (now !== before) runOnJS(setShows)(now);
    },
  );
  return (
    <>
      <Animated.View
        style={[
          style,
          {
            position: 'absolute',
            left: 0,
            top: 0,
            width: photo.width,
            height: photo.height,
            backgroundColor: colors.widgetFill,
            boxShadow: shadow.high,
          },
        ]}
      >
        <Image source={{ uri: photo.uri }} contentFit="cover" allowDownscaling={!sharp} transition={150} style={StyleSheet.absoluteFill} />
      </Animated.View>
      {shows !== 'nothing' ? <MapCaption photo={photo} view={view} middle={middle} reach={reach} withCaption={shows === 'caption'} /> : null}
    </>
  );
}

/**
 * A thin line along the bottom, with a handle for where the
 * map is between its oldest photo (left) and newest (right), and above it the
 * date of the photo nearest the middle of the screen, while it's moving. Drag along it, or
 * tap it, to move the map there. Hidden while the whole map fits on screen, or a photo's been tapped to look at.
 */
function ScrubBar({
  view,
  photos,
  ends,
  fits,
  focused,
  width,
  onScrub,
}: {
  view: Camera;
  photos: Placed[];
  /** Whether a tap has zoomed in on a photo; the bar steps aside meanwhile. */
  focused: { readonly value: unknown };
  /** The map's sideways position with the oldest photo in the middle, and with the newest. */
  ends: { oldest: number; newest: number };
  /** Whether the whole map fits on screen at a zoom, so there's nowhere to move. */
  fits: (zoom: number) => boolean;
  width: number;
  onScrub: () => void;
}) {
  const { colors, type } = useTheme();
  const pagerGesture = usePagerGesture();
  const span = ends.oldest - ends.newest;
  // How far along the line the map is, 0 (oldest) to 1 (newest).
  const along = (x: number) => {
    'worklet';
    return span > 0 ? Math.min(1, Math.max(0, (ends.oldest - x) / span)) : 1;
  };
  const scrubTo = (at: number) => {
    'worklet';
    cancelAnimation(view.x);
    view.x.set(ends.oldest - Math.min(1, Math.max(0, at / width)) * span);
  };
  // While the bar's being dragged, a tick each time another photo reaches the middle, as the song covers do.
  const scrubbing = useSharedValue(false);
  const tick = () => void Haptics.selectionAsync();
  const scrub = usePanGesture({
    block: pagerGesture ?? undefined,
    hitSlop: { top: 8, bottom: 8, left: 12, right: 12 },
    // Straight to where it's touched, then follows the finger.
    onBegin: (e) => {
      'worklet';
      scrubbing.set(true);
      scrubTo(e.x);
      onScrub();
    },
    onUpdate: (e) => {
      'worklet';
      scrubTo(e.x);
    },
    onFinalize: () => {
      'worklet';
      scrubbing.set(false);
    },
  });
  // Out of the way while there's nowhere to move, or a photo's been tapped to look at, and not catching touches meanwhile.
  const [hidden, setHidden] = useState(false);
  useAnimatedReaction(
    () => fits(view.zoom.value) || focused.value !== null,
    (now, before) => {
      if (now !== before) runOnJS(setHidden)(now);
    },
  );
  const barStyle = useAnimatedStyle(() => ({ opacity: withTiming(fits(view.zoom.value) || focused.value !== null ? 0 : 1, { duration: 150 }) }));
  const handleStyle = useAnimatedStyle(() => ({ transform: [{ translateX: along(view.x.value) * width - SCRUB_HANDLE_WIDTH / 2 }] }));

  // Above the handle, the date of the photo nearest the middle of the screen.
  const [middlemost, setMiddlemost] = useState(0);
  const nearest = useSharedValue(0);
  useAnimatedReaction(
    () => {
      let nearest = 0;
      let distance = Infinity;
      photos.forEach((p, i) => {
        const d = Math.hypot(p.x + view.x.value, p.y + view.y.value);
        if (d < distance) {
          nearest = i;
          distance = d;
        }
      });
      return nearest;
    },
    (now, before) => {
      if (now === before) return;
      nearest.set(now);
      runOnJS(setMiddlemost)(now);
      if (before !== null && scrubbing.value) runOnJS(tick)();
    },
  );
  // It shows while the handle moves, and fades 2 seconds after it stops.
  const labelShown = useSharedValue(0);
  useAnimatedReaction(
    () => along(view.x.value),
    (now, before) => {
      if (before === null || now === before) return;
      labelShown.set(withSequence(withTiming(1, { duration: 120 }), withDelay(2000, withTiming(0, { duration: 300 }))));
    },
  );
  // Centred over the handle, but kept within the line's ends.
  const labelWidth = useSharedValue(0);
  // Not while the photo in the middle is big enough to show its own caption and date.
  const captioned = useDerivedValue(() => withTiming((photos[nearest.value]?.width ?? 0) * MIDDLE_SCALE * view.zoom.value >= CAPTION_FROM ? 0 : 1, { duration: 150 }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: labelShown.value * captioned.value,
    transform: [{ translateX: Math.min(width - labelWidth.value, Math.max(0, along(view.x.value) * width - labelWidth.value / 2)) }],
  }));
  const shown = photos[middlemost] ?? photos[0];

  return (
    <GestureDetector gesture={scrub}>
      {/* Taller than it looks, so it's easy to catch. */}
      <Animated.View pointerEvents={hidden ? 'none' : 'auto'} style={[barStyle, { width, height: SCRUB_ROOM }]}>
        <Animated.Text
          numberOfLines={1}
          onLayout={(e) => labelWidth.set(e.nativeEvent.layout.width)}
          style={[labelStyle, type.fanLabel, { position: 'absolute', left: 0, top: 0, color: colors.onBoardMuted }]}
        >
          {shown ? dateOf(shown.createdAt) : ''}
        </Animated.Text>
        <View style={{ marginTop: SCRUB_LABEL, height: SCRUB_BAR, justifyContent: 'center' }}>
          {/* Dimmer than the handle, so it stands out on it. */}
          <View style={{ height: SCRUB_LINE, borderRadius: SCRUB_LINE / 2, backgroundColor: colors.onBoardMuted, opacity: 0.6 }} />
          <Animated.View
            style={[
              handleStyle,
              { position: 'absolute', left: 0, top: (SCRUB_BAR - SCRUB_HANDLE) / 2, width: SCRUB_HANDLE_WIDTH, height: SCRUB_HANDLE, borderRadius: SCRUB_HANDLE_WIDTH / 2, backgroundColor: colors.onBoardMuted },
            ]}
          />
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * Every photo posted, scattered across a map that drags in any direction, in
 * date order left to right, opening on the newest in the middle. Photos grow as
 * they near the middle of the screen. Pinch to zoom in, or out as far as the
 * whole map; the further in, the more each photo shows beneath it: the date it
 * was posted, then its caption. Tap a photo to zoom in on it, and tap it again or off it to zoom back out. The
 * scroll bar along the bottom moves through it from oldest to newest.
 */
export function PhotoMap({ posts }: { posts: Post[] }) {
  const { colors, space } = useTheme();
  const pagerGesture = usePagerGesture();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  // `posts` is newest first.
  const placed = useMemo(
    () =>
      scatter(
        posts.flatMap((p) =>
          p.kind === 'photo'
            ? p.photos.map((photo, i) => ({
                key: `${p.id}-${i}`,
                day: dayKey(p.createdAt),
                createdAt: p.createdAt,
                note: p.note,
                uri: `data:image/jpeg;base64,${photo.jpeg}`,
                aspect: photo.width / photo.height,
              }))
            : [],
        ),
      ),
    [posts],
  );
  // The edges of every photo at its biggest, in the map's own units.
  const extent = useMemo(() => {
    const half = (p: Placed) => ({ w: (p.width * MIDDLE_SCALE) / 2, h: (p.height * MIDDLE_SCALE) / 2 + DATE_ROOM });
    return {
      left: Math.min(0, ...placed.map((p) => p.x - half(p).w)),
      right: Math.max(0, ...placed.map((p) => p.x + half(p).w)),
      top: Math.min(0, ...placed.map((p) => p.y - half(p).h)),
      bottom: Math.max(0, ...placed.map((p) => p.y + half(p).h)),
    };
  }, [placed]);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const zoom = useSharedValue(1);
  // Where the map was before a tap zoomed in on a photo, so a later tap can go back; whether it's been dragged since; and
  // which photo it's zoomed in on now. A pinch forgets it, as the zoom is then the person's own.
  const beforeTap = useSharedValue<{ x: number; y: number; zoom: number; moved: boolean; on: string } | null>(null);
  const view = { x, y, zoom };

  // The middle of the screen, above the tab bar, which the map runs under.
  const middle = size ? { x: size.width / 2, y: (size.height - insets.bottom - BOTTOM_SPACE - SWIPE_ROOM - SCRUB_ROOM) / 2 } : { x: 0, y: 0 };
  // Photos shrink back to their smallest by about a screen's width from the middle.
  const reach = size ? size.width * 0.8 : 1;
  // Zoomed all the way out, the whole map fits on screen, centred.
  const minZoom = size ? Math.min(1, (size.width - PAD * 2) / (extent.right - extent.left), (middle.y * 2 - PAD * 2) / (extent.bottom - extent.top)) : 1;
  const whole = { x: -(extent.left + extent.right) / 2, y: -(extent.top + extent.bottom) / 2 };
  // Whether the whole map fits across the screen at a zoom, so there's nowhere to move it sideways.
  const fits = (z: number) => {
    'worklet';
    return (extent.right - extent.left) * z <= middle.x * 2;
  };
  // The photos at either end, newest on the right.
  const newest = placed[0]?.x ?? 0;
  const oldest = placed.at(-1)?.x ?? 0;
  // How far the map can be dragged, at a zoom; it stops dead there. Sideways: until the oldest or newest photo is in the middle
  // of the screen. Up and down: only until the screen's edges reach a little past the highest and lowest photos, so there's never
  // just empty board on screen. Either way, if it all fits, it stays centred.
  const boundsAt = (z: number) => {
    'worklet';
    const lowest = -extent.bottom - BOTTOM_SPACE_BELOW / z + middle.y / z;
    const highest = -extent.top + TOP_SPACE / z - middle.y / z;
    const centred = (min: number, max: number) => [(min + max) / 2, (min + max) / 2] as [number, number];
    return {
      x: fits(z) ? centred(-extent.right, -extent.left) : ([-newest, -oldest] as [number, number]),
      y: lowest <= highest ? ([lowest, highest] as [number, number]) : centred(lowest, highest),
    };
  };
  const clamp = (v: number, [min, max]: [number, number]) => {
    'worklet';
    return Math.min(max, Math.max(min, v));
  };
  const clampX = (v: number, z: number) => {
    'worklet';
    return clamp(v, boundsAt(z).x);
  };
  const clampY = (v: number, z: number) => {
    'worklet';
    return clamp(v, boundsAt(z).y);
  };
  // Moving the map with the scroll bar counts as dragging it, for zooming back out after a tap.
  const scrubbed = () => {
    'worklet';
    if (beforeTap.value && !beforeTap.value.moved) beforeTap.set({ ...beforeTap.value, moved: true });
  };

  // Start inside the window, and stay in it when the photos or screen change.
  const [lowestX, highestX] = boundsAt(1).x;
  const [lowestY, highestY] = boundsAt(1).y;
  useEffect(() => {
    x.set((v) => Math.min(highestX, Math.max(lowestX, v)));
    y.set((v) => Math.min(highestY, Math.max(lowestY, v)));
  }, [lowestX, highestX, lowestY, highestY, x, y]);

  const pan = usePanGesture({
    // Sideways drags move the map, not to the next page.
    block: pagerGesture ?? undefined,
    onBegin: () => {
      'worklet';
      // Catch the map mid-glide.
      cancelAnimation(x);
      cancelAnimation(y);
    },
    onUpdate: (e) => {
      'worklet';
      // Step by step, so a pinch can move the map at the same time; it stops dead at the edges.
      x.set(clampX(x.value + e.changeX / zoom.value, zoom.value));
      if (beforeTap.value && !beforeTap.value.moved) beforeTap.set({ ...beforeTap.value, moved: true });
      y.set(clampY(y.value + e.changeY / zoom.value, zoom.value));
    },
    onDeactivate: (e) => {
      'worklet';
      const b = boundsAt(zoom.value);
      x.set(withDecay({ velocity: e.velocityX / zoom.value, clamp: b.x }));
      y.set(withDecay({ velocity: e.velocityY / zoom.value, clamp: b.y }));
    },
  });

  const pinch = usePinchGesture({
    block: pagerGesture ?? undefined,
    onBegin: () => {
      'worklet';
      cancelAnimation(zoom);
      beforeTap.set(null);
    },
    onUpdate: (e) => {
      'worklet';
      // Past either end it zooms less, then springs back.
      const before = zoom.value;
      const wanted = before * e.scaleChange;
      const after = wanted < minZoom ? minZoom - (minZoom - wanted) * 0.35 : wanted > MAX_ZOOM ? MAX_ZOOM + (wanted - MAX_ZOOM) * 0.35 : wanted;
      // Keep the point between the fingers where it is.
      const fx = e.focalX - middle.x;
      const fy = e.focalY - middle.y;
      x.set(clampX(x.value + fx / after - fx / before, after));
      y.set(clampY(y.value + fy / after - fy / before, after));
      zoom.set(after);
    },
    onDeactivate: () => {
      'worklet';
      const settle = { duration: 250 };
      // Near the furthest out, settle on the whole map, centred.
      if (zoom.value < minZoom * 1.1) {
        zoom.set(withTiming(minZoom, settle));
        x.set(withTiming(whole.x, settle));
        y.set(withTiming(whole.y, settle));
      } else if (zoom.value > MAX_ZOOM) {
        zoom.set(withTiming(MAX_ZOOM, settle));
        x.set(withTiming(clampX(x.value, MAX_ZOOM), settle));
        y.set(withTiming(clampY(y.value, MAX_ZOOM), settle));
      }
    },
  });

  const tap = useTapGesture({
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) return;
      const glide = { duration: 350 };
      // The photo under the finger, as drawn.
      const hit = placed.find((p) => {
        const d = drawn(p, view, middle, reach);
        return Math.abs(e.x - d.x) <= (p.width * d.scale) / 2 && Math.abs(e.y - d.y) <= (p.height * d.scale) / 2;
      });
      // After a tap zoomed in, tapping that photo again or off the photos zooms back out: to where the map was, or, if it's been
      // dragged since, just to the zoom it was at.
      const back = beforeTap.value;
      if (!hit || hit.key === back?.on) {
        if (!back) return;
        beforeTap.set(null);
        cancelAnimation(x);
        cancelAnimation(y);
        cancelAnimation(zoom);
        zoom.set(withTiming(back.zoom, glide));
        x.set(withTiming(clampX(back.moved ? x.value : back.x, back.zoom), glide));
        y.set(withTiming(clampY(back.moved ? y.value : back.y, back.zoom), glide));
        return;
      }
      // Glide to it, in the middle and zoomed in until it about fills the screen, with room for its caption below,
      // and at least far enough in that its caption shows.
      const fit = Math.min((middle.x * 2 - PAD * 2) / (hit.width * MIDDLE_SCALE), (middle.y * 2 - PAD * 2 - BOTTOM_SPACE_BELOW * 2) / (hit.height * MIDDLE_SCALE));
      // `fit` is about there already; the caption's width is the floor for small photos that would otherwise stop short of it.
      const to = Math.min(MAX_ZOOM, Math.max(CAPTION_FROM / (hit.width * MIDDLE_SCALE), fit));
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(zoom);
      // Tapping from one photo to the next still goes back, in the end, to where the map was before the first.
      beforeTap.set(back ? { ...back, on: hit.key } : { x: x.value, y: y.value, zoom: zoom.value, moved: false, on: hit.key });
      zoom.set(withTiming(to, glide));
      x.set(withTiming(clampX(-hit.x, to), glide));
      y.set(withTiming(clampY(-hit.y, to), glide));
    },
  });

  const move = useSimultaneousGestures(pan, pinch);
  const gesture = useExclusiveGestures(move, tap);

  return (
    <View style={{ flex: 1 }}>

      <View style={{ flex: 1, overflow: 'hidden' }} onLayout={(e) => setSize(e.nativeEvent.layout)}>
        {placed.length === 0 ? (
          <Text
            style={{
              color: colors.onBoardMuted,
              textAlign: 'center',
              paddingHorizontal: PAD,
              paddingTop: space[6],
            }}
          >
            Photos you post will scatter here.
          </Text>
        ) : size ? (
          <GestureDetector gesture={gesture}>
            <View style={StyleSheet.absoluteFill}>
              {placed.map((p) => (
                <MapPhoto key={p.key} photo={p} view={view} middle={middle} reach={reach} />
              ))}
            </View>
          </GestureDetector>
        ) : null}

        {/* Out of the map's reach, so a sideways swipe that starts at either side, along the top, or below the scroll bar turns the page. */}
        {size && placed.length > 0 ? (
          <>
            <PageSwipe style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: EDGE }} />
            <PageSwipe style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: EDGE }} />
            <PageSwipe style={{ position: 'absolute', left: 0, right: 0, top: 0, height: TOP_EDGE }} />
            <PageSwipe style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: insets.bottom + BOTTOM_SPACE + SWIPE_ROOM }} />
          </>
        ) : null}

        {size && placed.length > 1 ? (
          <View style={{ position: 'absolute', left: PAD, right: PAD, bottom: insets.bottom + BOTTOM_SPACE + SWIPE_ROOM }}>
            <ScrubBar view={view} photos={placed} ends={{ oldest: -oldest, newest: -newest }} fits={fits} focused={beforeTap} width={size.width - PAD * 2} onScrub={scrubbed} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
