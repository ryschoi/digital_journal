import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { memo, useMemo, useState } from "react";
import {
  StyleSheet,
  Text as RNText,
  useWindowDimensions,
  View,
} from "react-native";
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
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
/** How many times bigger than at rest the tile under a finger is shown (in a grid; in a column it's as wide as there's room for). */
const PEEK = 14;
/** How much the other tiles dim while one's under a finger. */
const DIM = 0.4;
/** A touch is a tap, and opens the post it's on, if it moves less than this and lets go within this long. */
const TAP_SLOP = 10;
const TAP_MS = 300;
const FOCUS_IN = { duration: 120 };
/** How long the strip takes to catch up with the finger, so it glides rather than jumps. */
const SCRUB = { duration: 80 };
/** How far the fingers spread (or close) for the grid to have become the timeline (or back), as a share of where they began, and how long it takes to settle once let go. */
const PINCH_SPAN = 0.6;
const SETTLE = { duration: 240 };
/** On the way between the grid and the timeline, the most a tile waits before setting off (as a share of the move), and the furthest it swings out to the side. */
const SCATTER_DELAY = 0.45;
const SCATTER_SWING = 90;
/** How far clear of the finger the enlarged tile's bottom edge sits, and how near the screen's edges it can come. */
const LIFT_GAP = 24;
const EDGE_GAP = 8;
/** In a column, how far right of the line the strip of posts starts, how far apart its cards are, and how much of the room it takes up. */
const SIDE_GAP = 14;
const STRIP_GAP = 12;
const STRIP_SHARE = 0.3;
/** In a column, how many times bigger than at rest the post under a finger is shown, in the line. */
const MARK = 2;
/** In a column, how wide the line's own lane is, so its posts sit just in from the edge. */
const LANE = 28;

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
function layOut(count: number, width: number, height: number, column = false): Lay {
  // One vertical line down the left, every post in it, each only as big as the line's height allows.
  if (column && count > 0 && width > 0 && height > 0) {
    const pitch = Math.min(MAX_PITCH, height / count);
    return { cols: 1, pitch, pitchX: LANE, rest: pitch * TILE_SHARE, left: 0, top: 0 };
  }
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
 * A post's picture, a song's cover, or a note's words, on a card `size` across (a photo keeps its own shape, its longer side
 * as long as that; everything else is square). The card's fill is see-through, so it's laid over the board's own colour:
 * nothing shows through it.
 */
function Card({ post, size }: { post: Post; size: number }) {
  const { colors, type } = useTheme();
  const pad = size * 0.1;
  const lines = Math.max(1, Math.floor((size - pad * 2) / type.postCaption.lineHeight));
  const photo = post.kind === "photo" ? post.photos[0] : undefined;
  const cover =
    post.kind === "song"
      ? post.song.artworkUrl
      : photo
        ? photoUri(photo)
        : undefined;
  const text = textOf(post);
  const ratio = photo ? photo.width / photo.height : 1;
  const w = ratio >= 1 ? size : size * ratio;
  const h = ratio >= 1 ? size / ratio : size;
  return (
    <View style={{ width: w, height: h, overflow: "hidden", backgroundColor: colors.board }}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.widgetFill }]} />
      {cover ? (
        <Image source={{ uri: cover }} contentFit="cover" recyclingKey={post.id} style={StyleSheet.absoluteFill} />
      ) : null}
      {!cover && text ? (
        <RNText numberOfLines={lines} style={[type.postCaption, { padding: pad, color: colors.onBoard }]}>
          {text}
        </RNText>
      ) : null}
    </View>
  );
}

/** A steady stand-in for a random number from 0 to 1, for post `i` and purpose `k`: the same each time, but not in any pattern. */
function scatter(i: number, k: number) {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Where a tile lies in a layout: its middle, and how wide it is at rest. */
type Spot = { x: number; y: number; rest: number };

/**
 * One post as a tile, in the grid or (`mix` from 0 to 1) in the line of the timeline, moving between them. It's drawn at the
 * size it's enlarged to (`big`) and shrunk to fit, so what's inside stays sharp as it grows. Under a finger it's enlarged:
 * in the grid, lifted to sit above the finger (as far as the header and the screen's edges allow); in the line, in place.
 * The others dim.
 */
const Tile = memo(function Tile({
  post,
  index,
  grid,
  line,
  big,
  mix,
  focus,
  top,
  width,
}: {
  post: Post;
  /** Its place among the posts, to tell when it's the one under a finger. */
  index: number;
  /** Where it lies in the grid, and in the line. */
  grid: Spot;
  line: Spot;
  /** How big it's drawn: the biggest it's enlarged to, in either. */
  big: number;
  /** How far the grid has become the line (0 to 1). */
  mix: SharedValue<number>;
  /** Which tile is under a finger (-1 for none). */
  focus: SharedValue<number>;
  /** The highest it can reach, and the width of the screen: an enlarged tile stays within them. */
  top: number;
  width: number;
}) {
  // How far it's enlarged, and how far the others are dimmed, each easing in and out.
  const on = useDerivedValue(() => withTiming(focus.value === index ? 1 : 0, FOCUS_IN));
  const any = useDerivedValue(() => withTiming(focus.value >= 0 ? 1 : 0, FOCUS_IN));
  const gridPeek = grid.rest * PEEK;
  const linePeek = line.rest * MARK;
  // Each tile's own way of getting there: how long it waits before setting off, and how far it swings out to the side on the
  // way, so they don't all move in step along straight lines.
  const delay = scatter(index, 1) * SCATTER_DELAY;
  const swingX = (scatter(index, 2) - 0.5) * 2 * SCATTER_SWING;
  const swingY = (scatter(index, 3) - 0.5) * 2 * SCATTER_SWING;
  const style = useAnimatedStyle(() => {
    // Its own share of the move, easing in and out.
    const raw = Math.min(1, Math.max(0, (mix.value - delay) / (1 - SCATTER_DELAY)));
    const m = raw * raw * (3 - 2 * raw);
    const arc = Math.sin(Math.PI * m);
    const half = gridPeek / 2;
    const lift = (1 - m) * Math.max(-(half + LIFT_GAP), top + EDGE_GAP + half - grid.y);
    const slide = (1 - m) * Math.min(Math.max(0, EDGE_GAP + half - grid.x), width - EDGE_GAP - half - grid.x);
    const rest = grid.rest + (line.rest - grid.rest) * m;
    const peek = gridPeek + (linePeek - gridPeek) * m;
    return {
      opacity: 1 - DIM * any.value * (1 - on.value),
      zIndex: Math.round(on.value * 1000),
      transform: [
        { translateX: (line.x - grid.x) * m + swingX * arc + slide * on.value },
        { translateY: (line.y - grid.y) * m + swingY * arc + lift * on.value },
        { scale: (rest + (peek - rest) * on.value) / big },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: grid.x - big / 2,
          top: grid.y - big / 2,
          width: big,
          height: big,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      <Card post={post} size={big} />
    </Animated.View>
  );
});

/** One card of the strip beside a column: `pos` is how far down the posts it's scrolled (a post's index, between them mid-scrub). */
const StripCard = memo(function StripCard({
  post,
  index,
  size,
  step,
  midY,
  left,
  pos,
  show,
}: {
  post: Post;
  index: number;
  size: number;
  /** How far apart the cards' middles are. */
  step: number;
  /** Where the middle of the card that's in focus sits, from the grid's top. */
  midY: number;
  left: number;
  pos: SharedValue<number>;
  show: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const away = Math.abs(index - pos.value);
    return {
      // The one in focus is full; the ones either side fade back.
      opacity: show.value * (1 - 0.6 * Math.min(1, away)),
      transform: [{ translateY: midY - size / 2 + (index - pos.value) * step }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left, top: 0, width: size, alignItems: "center" }, style]}>
      <Card post={post} size={size} />
    </Animated.View>
  );
});


/**
 * Every post at once, each a small tile in a grid (newest first, left to right, top to bottom). Touch a tile to enlarge it
 * (the others dim), and drag to move on to the next; lift to let it go. Tap a tile to open it in the feed (`onOpen`).
 * Pinch in and the posts scatter into a line down the left, the timeline, with the posts open beside it a few at once: the line is
 * like a scroll bar for them (they scroll as the finger moves along it, or drags them), and they stay up once it's let go. Pinch out to go back to the grid.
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

  // How many posts, for the touch handlers to use: they run on the UI thread, and reading `posts` there would copy every post over
  // to it each time the handlers are rebuilt (as they are whenever the strip moves on to another post).
  const count = posts.length;
  const areaTop = topInset + GAP;
  const areaWidth = width - FEED_PAD * 2;
  const areaHeight = height - areaTop - insets.bottom - BOTTOM_SPACE;
  const grid = useMemo(() => layOut(count, areaWidth, areaHeight), [count, areaWidth, areaHeight]);
  const line = useMemo(() => layOut(count, areaWidth, areaHeight, true), [count, areaWidth, areaHeight]);
  const originX = FEED_PAD;
  const originY = areaTop;
  const spotOf = (lay: Lay, i: number): Spot => ({
    x: originX + (i % lay.cols) * lay.pitchX + lay.pitchX / 2,
    y: originY + Math.floor(i / lay.cols) * lay.pitch + lay.pitch / 2,
    rest: lay.rest,
  });
  // How far the grid has become the timeline (0 to 1), and whether it's settled as the timeline.
  const mix = useSharedValue(0);
  const [timeline, setTimeline] = useState(false);
  const pinchFrom = useSharedValue(0);
  const past = useSharedValue(false);
  // Whether the touch that's down began on the strip beside the line (so it scrolls the strip, rather than moving along the line).
  const onStrip = useSharedValue(false);

  // Which tile is under a finger (-1 for none), for a tick as it passes from one to the next.
  const focus = useSharedValue(-1);
  // The last tile touched, for a tap in the timeline (where it may land on the strip, not the line).
  const last = useSharedValue(-1);
  // In the timeline, the posts beside the line, a few at once, scroll as the finger moves along it (or drags them), and stay up.
  // `pos` is how far down the posts it's scrolled (a post's index, between them mid-scrub); `shown` is the post it's on.
  const pos = useSharedValue(0);
  const show = useSharedValue(0);
  const [shown, setShown] = useState(-1);
  const stripLeft = originX + line.pitchX + SIDE_GAP;
  const stripSize = Math.max(line.rest, Math.min(width - FEED_PAD - stripLeft, areaHeight * STRIP_SHARE));
  const stripStep = stripSize + STRIP_GAP;
  const stripMid = areaTop + areaHeight / 2;
  const stripReach = Math.ceil(areaHeight / 2 / stripStep) + 1;
  // Drawn big enough for the biggest it's enlarged to, in either.
  const big = Math.max(grid.rest * PEEK, line.rest * MARK);

  const indexAt = (x: number, y: number) => {
    "worklet";
    if (mix.value > 0.5) {
      // In the line, any sideways position counts: dragging along it needn't stay on it.
      const row = Math.floor((y - originY) / line.pitch);
      return row >= 0 && row < count ? row : -1;
    }
    const col = Math.floor((x - originX) / grid.pitchX);
    const row = Math.floor((y - originY) / grid.pitch);
    if (col < 0 || col >= grid.cols || row < 0) return -1;
    const i = row * grid.cols + col;
    return i < count ? i : -1;
  };
  const tick = () => void Haptics.selectionAsync();
  const thud = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  const open = (i: number) => {
    const post = posts[i];
    if (post) onOpen(post.id);
  };
  const follow = (x: number, y: number, first = false) => {
    "worklet";
    // Not while it's moving between the two.
    if (mix.value > 0.02 && mix.value < 0.98) return;
    const i = indexAt(x, y);
    last.set(i);
    if (mix.value > 0.5) {
      // Where along the line the finger is, between posts as well as on them.
      const at = Math.min(Math.max((y - originY) / line.pitch - 0.5, 0), count - 1);
      pos.set(first ? at : withTiming(at, SCRUB));
    }
    if (i !== focus.value) {
      focus.set(i);
      if (i >= 0) {
        runOnJS(tick)();
        if (mix.value > 0.5) runOnJS(setShown)(i);
      }
    }
  };

  const slide = usePanGesture({
    // Sideways drags are the grid's, not the pages': they turn from the header and the sides.
    block: pagerGesture ?? undefined,
    // A second finger is a pinch's.
    maxPointers: 1,
    minDistance: 0,
    onBegin: (e) => {
      "worklet";
      onStrip.set(mix.value > 0.98 && e.x >= stripLeft - SIDE_GAP);
      if (onStrip.value) {
        cancelAnimation(pos);
        return;
      }
      follow(e.x, e.y, true);
    },
    onUpdate: (e) => {
      "worklet";
      if (!onStrip.value) return follow(e.x, e.y);
      // Dragging the strip scrolls it, a card's height for a card's step; the line's mark goes along with it.
      const at = Math.min(Math.max(pos.value - e.changeY / stripStep, 0), count - 1);
      pos.set(at);
      const i = Math.round(at);
      last.set(i);
      if (i !== focus.value) {
        focus.set(i);
        runOnJS(tick)();
        runOnJS(setShown)(i);
      }
    },
    onFinalize: () => {
      "worklet";
      // In the timeline, the post it's on stays marked, and the strip stays up; in the grid, letting go lets the tile go.
      if (mix.value < 0.5) focus.set(-1);
    },
  });

  // Pinching in turns the grid into the timeline as the fingers close, and pinching out turns it back; let go part way and it
  // settles on whichever it's nearer.
  const pinch = usePinchGesture({
    block: pagerGesture ?? undefined,
    onBegin: () => {
      "worklet";
      cancelAnimation(mix);
      pinchFrom.set(mix.value > 0.5 ? 1 : 0);
      // Which side of the halfway point the pinch is on, for a tick as it crosses (past it, letting go settles on the other layout).
      past.set(false);
      focus.set(-1);
      show.set(0);
    },
    onUpdate: (e) => {
      "worklet";
      mix.set(
        pinchFrom.value === 0
          ? Math.min(1, Math.max(0, (1 - e.scale) / PINCH_SPAN))
          : Math.min(1, Math.max(0, 1 - (e.scale - 1) / PINCH_SPAN)),
      );
      const over = pinchFrom.value === 0 ? mix.value > 0.5 : mix.value < 0.5;
      if (over !== past.value) {
        past.set(over);
        runOnJS(tick)();
      }
    },
    onFinalize: () => {
      "worklet";
      const to = mix.value > 0.5 ? 1 : 0;
      mix.set(withTiming(to, SETTLE));
      runOnJS(setTimeline)(to === 1);
      if (to === 1) {
        // The timeline comes up with its strip showing, on the post it was last on (the newest, the first time).
        const at = Math.min(Math.round(pos.value), Math.max(count - 1, 0));
        pos.set(at);
        focus.set(at);
        last.set(at);
        show.set(withTiming(1, FOCUS_IN));
        runOnJS(setShown)(at);
      }
      // A thud as it lands in the other layout.
      if (to !== pinchFrom.value) runOnJS(thud)();
    },
  });

  // A tap, alongside: on a tile it opens it.
  const tap = useTapGesture({
    maxDistance: TAP_SLOP,
    maxDuration: TAP_MS,
    onDeactivate: (e) => {
      "worklet";
      if (e.canceled) return;
      let hit = -1;
      if (mix.value <= 0.5) hit = indexAt(e.x, e.y);
      else if (e.x >= stripLeft - SIDE_GAP) {
        // On the strip: the card there, if the tap's on one rather than between them.
        const card = Math.min(Math.max(Math.round(pos.value + (e.y - stripMid) / stripStep), 0), count - 1);
        if (Math.abs(e.y - (stripMid + (card - pos.value) * stripStep)) <= stripSize / 2) hit = card;
      } else hit = last.value;
      if (hit >= 0) runOnJS(open)(hit);
    },
  });
  const gesture = useSimultaneousGestures(slide, tap, pinch);

  return (
    <View style={{ flex: 1 }}>
      <GestureDetector gesture={gesture}>
        <View collapsable={false} style={{ flex: 1 }}>
          {posts.map((post, i) => (
            <Tile
              key={post.id}
              post={post}
              index={i}
              grid={spotOf(grid, i)}
              line={spotOf(line, i)}
              big={big}
              mix={mix}
              focus={focus}
              top={areaTop}
              width={width}
            />
          ))}
          {timeline && shown >= 0
            ? posts.slice(Math.max(0, shown - stripReach), shown + stripReach + 1).map((post, k) => {
                const index = Math.max(0, shown - stripReach) + k;
                return (
                  <StripCard
                    key={post.id}
                    post={post}
                    index={index}
                    size={stripSize}
                    step={stripStep}
                    midY={stripMid}
                    left={stripLeft}
                    pos={pos}
                    show={show}
                  />
                );
              })
            : null}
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
