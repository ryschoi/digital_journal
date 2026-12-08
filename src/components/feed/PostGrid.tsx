import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { memo, useMemo } from "react";
import {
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
  useDerivedValue,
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
/** How much of its cell a tile fills at rest. */
const TILE_SHARE = 0.6;
/** Tiles are drawn this many times bigger than they are at rest and shrunk to fit, so what's inside stays sharp as one's enlarged. */
const GROW = 5.5;
/** How many times bigger than at rest the tile under a finger is shown. */
const PEEK = 14;
/** How much the other tiles dim while one's under a finger. */
const DIM = 0.4;
/** A touch is a tap, and opens the post it's on, if it moves less than this and lets go within this long. */
const TAP_SLOP = 10;
const TAP_MS = 300;
const FOCUS_IN = { duration: 120 };
/** How far clear of the finger the enlarged tile's bottom edge sits, and how near the screen's edges it can come. */
const LIFT_GAP = 24;
const EDGE_GAP = 8;

/** How much smaller tiles are than the biggest that would fit every post on one screen. */
const TILE_SCALE = 0.8;

/** How the posts lie: `cols` across, each `pitch` apart, a tile (`rest` wide at rest) in each cell, starting `left` and `top` from the grid's top left. */
type Lay = {
  cols: number;
  /** Down from one row to the next (and the size the lens works in). */
  pitch: number;
  /** Across from one column to the next: the columns spread over the whole width. */
  pitchX: number;
  rest: number;
  left: number;
  top: number;
};

/**
 * Tiles `TILE_SCALE` of the size of the largest that would fit every post in the room (tries each number of columns and keeps the
 * one whose cells come out biggest, capped so a handful of posts aren't huge), in one column fewer than that where every post
 * still fits on the screen (it never scrolls), the tiles shrinking to fit if they must.
 */
function layOut(count: number, width: number, height: number): Lay {
  if (count === 0 || width <= 0 || height <= 0)
    return {
      cols: 1,
      pitch: MAX_PITCH,
      pitchX: MAX_PITCH,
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
  const pitchX = width / cols;
  const pitch = Math.min(pitchX, height / Math.ceil(count / cols));
  return {
    cols,
    pitch,
    pitchX,
    rest: Math.min(fitted * TILE_SCALE, pitch) * TILE_SHARE,
    left: 0,
    top: 0,
  };
}

/**
 * One post as a tile: a photo's first picture, a song's cover, or a note's words. It's drawn at the size it'll be when
 * enlarged and shrunk to fit, so what's inside stays sharp as it grows rather than being a small thing stretched.
 */
const Tile = memo(function Tile({
  post,
  index,
  cx,
  cy,
  rest,
  focus,
  top,
  width,
}: {
  post: Post;
  /** Its place among the posts, to tell when it's the one under a finger. */
  index: number;
  /** Where its middle is at rest, from the grid's top left. */
  cx: number;
  cy: number;
  /** How wide it is at rest. */
  rest: number;
  /** Which tile is under a finger (-1 for none). */
  focus: SharedValue<number>;
  /** The highest it can reach, and the width of the screen: an enlarged tile stays within them. */
  top: number;
  width: number;
}) {
  const { colors, type } = useTheme();
  const big = rest * GROW;
  // A note's words are drawn at the caption size they're shown at when enlarged (the tile's drawn GROW / PEEK times bigger).
  const shrink = GROW / PEEK;
  const pad = big * 0.1;
  const lines = Math.max(1, Math.floor((big - pad * 2) / (type.postCaption.lineHeight * shrink)));
  // How far it's enlarged, and how far the others are dimmed, each easing in and out.
  const on = useDerivedValue(() => withTiming(focus.value === index ? 1 : 0, FOCUS_IN));
  const any = useDerivedValue(() => withTiming(focus.value >= 0 ? 1 : 0, FOCUS_IN));
  // Enlarged, it's lifted to sit above the finger (as far as the header and the screen's edges allow), not under it.
  const half = (rest * PEEK) / 2;
  const style = useAnimatedStyle(() => {
    const lift = Math.max(-(half + LIFT_GAP), top + EDGE_GAP + half - cy);
    const slide = Math.min(Math.max(0, EDGE_GAP + half - cx), width - EDGE_GAP - half - cx);
    return {
      opacity: 1 - DIM * any.value * (1 - on.value),
      zIndex: Math.round(on.value * 1000),
      transform: [
        { translateX: slide * on.value },
        { translateY: lift * on.value },
        { scale: (1 + (PEEK - 1) * on.value) / GROW },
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
          // The card's fill is see-through, so it's laid over the board's own colour: nothing shows through an enlarged tile.
          backgroundColor: colors.board,
        }}
      >
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.widgetFill }]} />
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
            numberOfLines={lines}
            style={[
              type.postCaption,
              {
                padding: pad,
                fontSize: type.postCaption.fontSize * shrink,
                lineHeight: type.postCaption.lineHeight * shrink,
                color: colors.onBoard,
              },
            ]}
          >
            {text}
          </RNText>
        ) : null}
      </View>
    </Animated.View>
  );
});


/**
 * Every post at once, each a small tile in a grid (newest first, left to right, top to bottom). Touch a tile to enlarge it
 * (the others dim), and drag to move on to the next; lift to let it go. Tap a tile to open it in the feed (`onOpen`).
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
  const originX = FEED_PAD + lay.left;
  const originY = areaTop + lay.top;

  // Which tile is under a finger (-1 for none), for a tick as it passes from one to the next.
  const focus = useSharedValue(-1);

  const indexAt = (x: number, y: number) => {
    "worklet";
    const col = Math.floor((x - originX) / lay.pitchX);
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
    if (i !== focus.value) {
      focus.set(i);
      if (i >= 0) runOnJS(tick)();
    }
  };

  const slide = usePanGesture({
    // Sideways drags are the grid's, not the pages': they turn from the header and the sides.
    block: pagerGesture ?? undefined,
    minDistance: 0,
    onBegin: (e) => {
      "worklet";
      follow(e.x, e.y);
    },
    onUpdate: (e) => {
      "worklet";
      follow(e.x, e.y);
    },
    onFinalize: () => {
      "worklet";
      focus.set(-1);
    },
  });

  // A tap, alongside: on a tile it opens it.
  const tap = useTapGesture({
    maxDistance: TAP_SLOP,
    maxDuration: TAP_MS,
    onDeactivate: (e) => {
      "worklet";
      if (e.canceled) return;
      const hit = indexAt(e.x, e.y);
      if (hit >= 0) runOnJS(open)(hit);
    },
  });
  const gesture = useSimultaneousGestures(slide, tap);

  return (
    <View style={{ flex: 1 }}>
      <GestureDetector gesture={gesture}>
        <View collapsable={false} style={{ flex: 1 }}>
          {posts.map((post, i) => (
            <Tile
              key={post.id}
              post={post}
              index={i}
              cx={originX + (i % lay.cols) * lay.pitchX + lay.pitchX / 2}
              cy={originY + Math.floor(i / lay.cols) * lay.pitch + lay.pitch / 2}
              rest={lay.rest}
              focus={focus}
              top={areaTop}
              width={width}
            />
          ))}
        </View>
      </GestureDetector>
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
