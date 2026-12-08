import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { memo, useMemo } from "react";
import {
  ScrollView,
  StyleSheet,
  Text as RNText,
  useWindowDimensions,
  View,
} from "react-native";
import {
  GestureDetector,
  usePanGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BOTTOM_SPACE, FEED_PAD, GAP } from "@/components/BoardHeader";
import { PageSwipe, usePagerGesture } from "@/components/home/pager";
import { textOf, type Collection, type Post } from "@/posts/types";
import { useTheme } from "@/theme/useTheme";

import { NewPost } from "./NewPost";
import { photoUri } from "./PostView";
import { usePostActions } from "./usePostActions";

/** The most a tile's side can be at rest, so a few posts don't make a few huge tiles. */
const MAX_PITCH = 64;
/** Whether touching and dragging brings in the lens. Off, the grid stays flat: a tap opens a tile, and drags turn the pages. */
const LENS_ON = false;
/** How much of its cell a tile fills at rest; the rest is air, which is what the lens spends as tiles grow. */
const TILE_SHARE = 0.6;
/** How many times bigger the tile right under the finger gets than it is at rest. */
const GROW = 5.5;
/** How far the lens reaches, in tile pitches: the falloff's standard deviation, so neighbours swell a little too. */
const REACH = 1.25;
/** How much the tiles away from the lens dim while it's there. */
const DIM = 0.4;
/** A touch is a tap, and opens the post it's on, if it moves less than this and lets go within this long; otherwise it moves the lens. */
const TAP_SLOP = 10;
const TAP_MS = 300;
/** The least a tile's half-width is for a tap to land on it, so the small ones at rest aren't hard to hit. */
const MIN_HIT = 12;
/** How long the lens glides to a finger that's come down somewhere else and started to drag, rather than jumping. */
const GLIDE_MS = 140;
const SQRT_HALF_PI = Math.sqrt(Math.PI / 2);

/** The error function (Abramowitz and Stegun 7.1.26), for how far the lens pushes things out. */
function erf(x: number) {
  "worklet";
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-x * x);
  return x < 0 ? -y : y;
}

const LENS_IN = { duration: 140 };
const LENS_OUT = { duration: 240 };

/**
 * What the lens does to a tile `r` from its middle: `grown` is the bell of magnification (1 at the middle, less the further
 * off), and `push` is how much of the way to the middle's distance `r` the tile is moved out, so that what's grown never runs
 * into what's beside it. `amount` is how far the lens is in (0 to GROW - 1).
 */
function bulge(r: number, amount: number, sigma: number) {
  "worklet";
  const grown = Math.exp(-(r * r) / (2 * sigma * sigma));
  const push =
    r > 0.001
      ? (amount * sigma * SQRT_HALF_PI * erf(r / (sigma * Math.SQRT2))) / r
      : 0;
  return { grown, push };
}

/** How much smaller tiles are than the biggest that would fit every post on one screen. */
const TILE_SCALE = 0.8;

/** How the posts lie: `cols` across, each `pitch` apart, a tile (`rest` wide at rest) in each cell, starting `left` and `top` from the grid's top left. */
type Lay = {
  cols: number;
  pitch: number;
  rest: number;
  left: number;
  top: number;
};

/**
 * Tiles `TILE_SCALE` of the size of the largest that would fit every post in the room (tries each number of columns and keeps the
 * one whose cells come out biggest, capped so a handful of posts aren't huge), in one column fewer than that, so they're
 * spaced further apart and the grid runs on down, to scroll, when they don't all fit.
 */
function layOut(count: number, width: number, height: number): Lay {
  if (count === 0 || width <= 0 || height <= 0)
    return {
      cols: 1,
      pitch: MAX_PITCH,
      rest: MAX_PITCH * TILE_SHARE,
      left: 0,
      top: 0,
    };
  let best = { cols: 1, pitch: 0 };
  for (let cols = 1; cols <= count; cols++) {
    const pitch = Math.min(width / cols, height / Math.ceil(count / cols));
    if (pitch > best.pitch) best = { cols, pitch };
  }
  const fitted = Math.min(MAX_PITCH, best.pitch);
  const cols = Math.max(1, best.cols - 1);
  const pitch = Math.min(width / cols, MAX_PITCH * 2);
  return {
    cols,
    pitch,
    rest: fitted * TILE_SHARE * TILE_SCALE,
    left: (width - cols * pitch) / 2,
    top: 0,
  };
}

/**
 * One post as a tile: a photo's first picture, a song's cover, or a note's words. It's drawn at the size it'll be when
 * enlarged and shrunk to fit, so what's inside stays sharp as it grows rather than being a small thing stretched.
 */
const Tile = memo(function Tile({
  post,
  cx,
  cy,
  pitch,
  rest,
  fx,
  fy,
  lens,
}: {
  post: Post;
  /** Where its middle is at rest, from the grid's top left. */
  cx: number;
  cy: number;
  pitch: number;
  /** How wide it is at rest. */
  rest: number;
  /** Where the lens is, and how much it's in (0 to 1). */
  fx: SharedValue<number>;
  fy: SharedValue<number>;
  lens: SharedValue<number>;
}) {
  const { colors } = useTheme();
  const big = rest * GROW;
  const sigma = pitch * REACH;
  const style = useAnimatedStyle(() => {
    const dx = cx - fx.value;
    const dy = cy - fy.value;
    const r = Math.hypot(dx, dy);
    // A bell of magnification: all of it under the finger, less the further off. Each tile is pushed out from the finger by
    // the total of the magnification between it and there (its integral), so what's grown never runs into what's beside it.
    const a = (GROW - 1) * lens.value;
    const { grown, push } = bulge(r, a, sigma);
    return {
      opacity: 1 - DIM * lens.value * (1 - grown),
      zIndex: Math.round(grown * 1000),
      transform: [
        { translateX: dx * push },
        { translateY: dy * push },
        { scale: (1 + a * grown) / GROW },
      ],
    };
  });

  const photo = post.kind === "photo" ? post.photos[0] : undefined;
  const cover =
    post.kind === "song"
      ? post.song.artworkUrl
      : photo
        ? photoUri(photo)
        : undefined;
  const text = textOf(post);
  // A photo keeps its own shape, its longer side filling the cell; everything else is square.
  const ratio = photo ? photo.width / photo.height : 1;
  const w = ratio >= 1 ? big : big * ratio;
  const h = ratio >= 1 ? big / ratio : big;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: cx - big / 2,
          top: cy - big / 2,
          width: big,
          height: big,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      <View
        style={{
          width: w,
          height: h,
          overflow: "hidden",
          backgroundColor: colors.widgetFill,
        }}
      >
        {cover ? (
          <Image
            source={{ uri: cover }}
            contentFit="cover"
            recyclingKey={post.id}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        {!cover && text ? (
          <RNText
            numberOfLines={7}
            style={{
              padding: big * 0.1,
              fontSize: big * 0.1,
              lineHeight: big * 0.13,
              color: colors.onBoard,
            }}
          >
            {text}
          </RNText>
        ) : null}
      </View>
    </Animated.View>
  );
});

/**
 * Every post at once, each a small tile in a grid (newest first, left to right, top to bottom). A lens sits over it: the tile
 * at its middle swells, pushing its neighbours aside (they swell a little too, less the further off). Touch to bring it in
 * under a finger, and drag to move it; it stays where it's left. Tap a tile to open it in the feed (`onOpen`), or tap
 * where there's none to put the lens away.
 */
export function PostGrid({
  posts,
  collections,
  topInset,
  onOpen,
  loadingMore,
}: {
  posts: Post[];
  collections: Collection[];
  /** How tall the header floating over it is. */
  topInset: number;
  onOpen: (postId: string) => void;
  loadingMore?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pagerGesture = usePagerGesture();
  const { colors, type } = useTheme();
  const { sheets, draft, setDraft, startBatch } = usePostActions({
    posts,
    collections,
  });

  const areaTop = topInset + GAP;
  const areaWidth = width - FEED_PAD * 2;
  const areaHeight = height - areaTop - insets.bottom - BOTTOM_SPACE;
  const lay = useMemo(
    () => layOut(posts.length, areaWidth, areaHeight),
    [posts.length, areaWidth, areaHeight],
  );
  const rows = Math.ceil(posts.length / lay.cols);
  const contentHeight =
    areaTop + rows * lay.pitch + insets.bottom + BOTTOM_SPACE;
  const originX = FEED_PAD + lay.left;
  const originY = areaTop + lay.top;

  const fx = useSharedValue(0);
  const fy = useSharedValue(0);
  const lens = useSharedValue(0);
  // Which tile it's over (-1 for none), for a tick as it passes from one to the next.
  const over = useSharedValue(-1);

  const indexAt = (x: number, y: number) => {
    "worklet";
    const col = Math.floor((x - originX) / lay.pitch);
    const row = Math.floor((y - originY) / lay.pitch);
    if (col < 0 || col >= lay.cols || row < 0) return -1;
    const i = row * lay.cols + col;
    return i < posts.length ? i : -1;
  };
  const tick = () => void Haptics.selectionAsync();
  const open = (i: number) => {
    const post = posts[i];
    if (post) onOpen(post.id);
  };
  const follow = (x: number, y: number) => {
    "worklet";
    const i = indexAt(x, y);
    if (i !== over.value) {
      over.set(i);
      if (i >= 0) runOnJS(tick)();
    }
  };
  // The tile showing at a point, as the lens has it now (grown and pushed about), the biggest if they overlap; -1 for none.
  const tileAt = (x: number, y: number) => {
    "worklet";
    const rest = lay.rest;
    const sigma = lay.pitch * REACH;
    const a = (GROW - 1) * lens.value;
    let hit = -1;
    let most = -1;
    for (let i = 0; i < posts.length; i++) {
      const cx = originX + (i % lay.cols) * lay.pitch + lay.pitch / 2;
      const cy = originY + Math.floor(i / lay.cols) * lay.pitch + lay.pitch / 2;
      const dx = cx - fx.value;
      const dy = cy - fy.value;
      const { grown, push } = bulge(Math.hypot(dx, dy), a, sigma);
      const half = Math.max(MIN_HIT, (rest * (1 + a * grown)) / 2);
      if (
        Math.abs(x - (cx + dx * push)) <= half &&
        Math.abs(y - (cy + dy * push)) <= half &&
        grown > most
      ) {
        hit = i;
        most = grown;
      }
    }
    return hit;
  };

  // Where the touch began, and which tile it was on, to tell a tap on it (opens it) from a drag (moves the lens).
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const pressed = useSharedValue(-1);
  const dragging = useSharedValue(false);
  const glideFrom = useSharedValue(0);

  const slide = usePanGesture({
    enabled: LENS_ON,
    // Sideways drags are the lens's, not the pages': they turn from the header and the sides.
    block: pagerGesture ?? undefined,
    minDistance: 0,
    onBegin: (e) => {
      "worklet";
      startX.set(e.x);
      startY.set(e.y);
      dragging.set(false);
      pressed.set(tileAt(e.x, e.y));
      over.set(-1);
      // With no lens out yet, it comes in under the finger.
      if (lens.value < 0.5) {
        fx.set(e.x);
        fy.set(e.y);
        lens.set(withTiming(1, LENS_IN));
      }
    },
    onUpdate: (e) => {
      "worklet";
      if (!dragging.value) {
        if (Math.hypot(e.x - startX.value, e.y - startY.value) <= TAP_SLOP)
          return;
        dragging.set(true);
        glideFrom.set(Date.now());
      }
      // Once it's a drag, the lens goes to the finger (gliding the first moments, if it was elsewhere), and follows it.
      const left = GLIDE_MS - (Date.now() - glideFrom.value);
      if (left > 0) {
        fx.set(withTiming(e.x, { duration: left }));
        fy.set(withTiming(e.y, { duration: left }));
      } else {
        fx.set(e.x);
        fy.set(e.y);
      }
      follow(e.x, e.y);
    },
    onFinalize: () => {
      "worklet";
      over.set(-1);
    },
  });

  // A tap, alongside the lens (which comes in on touch): on a tile (as it was when touched) it opens it; on nothing it puts the lens away.
  const tap = useTapGesture({
    maxDistance: TAP_SLOP,
    maxDuration: TAP_MS,
    onDeactivate: (e) => {
      "worklet";
      // Not if the lens was dragged at all, or the finger's slid off where it came down: that's moving the lens, not a tap.
      if (e.canceled) return;
      if (
        LENS_ON &&
        (dragging.value ||
          Math.hypot(e.x - startX.value, e.y - startY.value) > TAP_SLOP)
      )
        return;
      const hit = LENS_ON ? pressed.value : tileAt(e.x, e.y);
      if (hit >= 0) runOnJS(open)(hit);
      else lens.set(withTiming(0, LENS_OUT));
    },
  });
  const gesture = useSimultaneousGestures(slide, tap);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ height: contentHeight }}
        scrollEnabled={contentHeight > height}
      >
        <GestureDetector gesture={gesture}>
          <View collapsable={false} style={{ height: contentHeight }}>
            {posts.map((post, i) => (
              <Tile
                key={post.id}
                post={post}
                cx={originX + (i % lay.cols) * lay.pitch + lay.pitch / 2}
                cy={
                  originY + Math.floor(i / lay.cols) * lay.pitch + lay.pitch / 2
                }
                pitch={lay.pitch}
                rest={lay.rest}
                fx={fx}
                fy={fy}
                lens={lens}
              />
            ))}
          </View>
        </GestureDetector>
      </ScrollView>
      {/* The sides are left to turn the pages (the tiles don't reach them). */}
      {pagerGesture ? (
        <>
          <PageSwipe
            style={{
              position: "absolute",
              left: 0,
              top: areaTop,
              bottom: 0,
              width: FEED_PAD,
            }}
          />
          <PageSwipe
            style={{
              position: "absolute",
              right: 0,
              top: areaTop,
              bottom: 0,
              width: FEED_PAD,
            }}
          />
        </>
      ) : null}
      {posts.length === 0 && !loadingMore ? (
        <RNText
          style={[
            type.small,
            {
              position: "absolute",
              alignSelf: "center",
              top: areaTop + 40,
              color: colors.onBoardMuted,
            },
          ]}
        >
          No posts yet
        </RNText>
      ) : null}
      <NewPost
        setDraft={setDraft}
        startBatch={startBatch}
        writing={draft !== null}
      />
      {sheets}
    </View>
  );
}
