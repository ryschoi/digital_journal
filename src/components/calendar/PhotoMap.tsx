import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { memo, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import Svg, { Circle, ClipPath, Defs, G, Image as SvgImage, Path, Rect } from 'react-native-svg';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, useLongPressGesture, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDecay,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  FadeIn,
  FadeOut,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_SPACE, clearMiddleOf, FEED_PAD, GAP as FEED_GAP, PAD } from '@/components/BoardHeader';
import { showActionSheet, type PostChoices } from '@/components/feed/postActions';
import { aroundPhotosGuess, PHOTO_RADIUS, PhotosTopline, photosHeight, photoUri, PostCaption, whenOf } from '@/components/feed/PostView';
import { LoadingMore } from '@/components/feed/LoadingMore';
import { NewPost } from '@/components/feed/NewPost';
import { usePostActions } from '@/components/feed/usePostActions';
import { Text } from '@/components/ui';
import { hasHue, HUES, measureOld, paletteOf, type Hue } from '@/posts/colors';
import { useThumbUri } from '@/posts/thumbs';
import { dayKey } from '@/posts/days';
import { spreadSongs } from '@/posts/spreadSongs';
import type { PreviewState } from '@/posts/usePreview';
import { textOf, type Collection, type Photo, type PhotoPost, type Post } from '@/posts/types';
import { type as typeScale } from '@/theme/typography';
import { useTheme } from '@/theme/useTheme';

import { alongPosts, BAR_BOTTOM, BAR_DROP, EdgeScrollBar, postMarks, scrolledFor, type ScrollMark } from '@/components/ScrollBar';

import { dateOf } from './Scrubber';

import { CIRCLE, Fan, NEW_POST_GAP, type FanOption } from '@/components/feed/AddFan';
import { GlassButton } from '@/components/feed/Glass';
import { PRESSED_OPACITY, TEXT_HIT_SLOP } from '@/theme/controls';
import { Icon } from '@/components/feed/Icon';
import { CHIP_HEIGHT, THUMB } from '@/components/feed/SongChip';
import type { SongInfo } from '@/posts/song';
import { useHomeLock } from '@/components/home/Home';
import { logTook } from '@/lib/perfLog';
import { PageSwipe, usePagerGesture } from '@/components/home/pager';

/**
 * Which way the map moves for a drag: 1, the map follows the finger, as in Apple Maps (swipe down and the photos move down, so
 * you see more of what's above); -1, the opposite.
 */
const DRAG = 1;

/** How far in from either side (while zoomed in), and down from the top, a swipe turns the page rather than moving the map, as with the iOS back swipe. */
const EDGE = 24;
const TOP_EDGE = 44;
/** How far past where it opens the map is zoomed before it drags sideways too. */
const ZOOMED_IN = 1.05;
/** How far above the usual bottom room the map's clear part ends (here, a little into it). Below it, a swipe turns the page. */
const SWIPE_ROOM = -8;
/** A photo's longer side, before it grows or shrinks with its distance from the middle. */
const SMALLEST = 60;
const LARGEST = 100;
/** Photos in the middle of the screen are drawn this much bigger, and ones at the edges this much smaller. */
const MIDDLE_SCALE = 2.1;
/**
 * A collection's map, where what matters is the things together rather than when: a round cluster spiralling out from the
 * newest in the middle, closer together, and growing less towards the middle (so they can sit closer without ever
 * overlapping as they're dragged through it).
 */
const CLUSTER = { grow: 1.35, gap: 6, roomy: 10, dateRoom: 16 + 14 };
/** A closer-packed cluster (the Posts page): the same room for each at its biggest and its date, so none overlap, but less between them. */
const TIGHT_CLUSTER = { ...CLUSTER, gap: 2, roomy: 3 };
/** Each step out along the cluster's spiral: how much further from the middle, and how far round (the golden angle). */
const SPIRAL_STEP = 6;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/**
 * Placing each photo in the cluster, the free spots it chooses between (the one nearest the photo before it): up to this much
 * further out than the first free one, and at most this many spots along the spiral.
 */
const NEAR_BAND = 100;
const NEAR_TRIES = 1500;
/**
 * The tour (see PostMapHandle): how wide each photo's drawn as it's visited (wide enough for its caption, see
 * `CAPTION_FROM`), and never more than this much of the way to showing as its post; how long it glides from one to the next;
 * how long it stays on each, and longer for each letter of its caption, up to a most; and how much further in it eases
 * while it stays.
 */
const TOUR_WIDTH = 250;
const TOUR_SHORT_OF_POST = 0.7;
const TOUR_GLIDE_MS = 1400;
const TOUR_LOOK_MS = 3500;
const TOUR_READ_MS_PER_CHAR = 45;
const TOUR_READ_MAX_MS = 6000;
const TOUR_LINGER = 0.07;
/**
 * A photo tapped on a collection's map is zoomed in closer than the tour goes: about this wide, and this much of the way to
 * showing as its post (never all the way, which would show it as its post, with its menu).
 */
const TAP_WIDTH = 320;
const TAP_SHORT_OF_POST = 0.9;
/** How much of the screen, from the left, a tap off the photos goes back rather than on. */
const BACK_ZONE = 1 / 3;
/** How long a tap takes to glide to a photo, easing out of where it was and into the photo, rather than snapping there. */
const FOCUS_GLIDE_MS = 900;
/**
 * A long glide to a photo pulls back on the way (see `flyTo`): from this many screen widths away; by this much more for
 * each screen width further; and it takes this much longer for each, up to this much longer in all.
 */
const FLY_FROM = 0.6;
const FLY_DIP = 0.5;
const FLY_SLOWER = 0.2;
const FLY_SLOWER_MAX = 0.6;
/** On a collection's map, a pinch that ends at less than this much of the zoom it began at goes back out to all of it. */
const PINCH_OUT = 0.9;
/** How much the photos around the one in focus still show, faded back (see Camera's `spotlight`), and how long they take to. */
const FADED = 0.45;
/** How much of their size they keep as well, so more of the map shows around (and between) them. */
const SHRUNK = 0.5;
/** The song above a collection's focused photo has 4pt of padding at its left (as in the feed); pulled back by that, its cover lines up with the photo's left edge. */
const TOPLINE_SHIFT = -4;
const FADE_MS = 700;
/** Reducing movement, going from one photo to the next dissolves: the photos fade out this fast, then back in this fast around the next one. */
const SWITCH_OUT_MS = 220;
const SWITCH_IN_MS = 500;

/** Moving a map (see PostMap) from outside it. */
export type PostMapHandle = {
  /** Starts the tour, or carries it on from the photo it stopped at. */
  play: () => void;
  pause: () => void;
  /** Backs out from a photo tapped to show as its post. */
  zoomOut: () => void;
};
const EDGE_SCALE = 0.8;
/** The least space between two photos, even both at their biggest; each photo adds up to `ROOMY` more of its own. */
const GAP = 12;
const ROOMY = 40;
/** Between photos down the map (newest first): how far each photo sits from the one before it on the same day, and how much further when it's from an earlier day (however many days earlier: days without photos take no room). */
const SAME_DAY_STEP = 36;
const DAY_STEP = 48;
/** The timeline's spacing (see above), and closer together, for when it's only showing some of the photos (one colour, say). */
const ROOMY_SPACING = { gap: GAP, roomy: ROOMY, sameDay: SAME_DAY_STEP, day: DAY_STEP };
const TIGHT_SPACING = { gap: 6, roomy: 12, sameDay: 16, day: 16 };
type Spacing = typeof ROOMY_SPACING;
/**
 * How far left or right of the middle a photo aims for (at least SPREAD, up to BAND), and the furthest it can go; a busy day
 * spreads up and down instead. Each aims for the other side from the one before it, mostly (SWITCH_SIDE of the time), so
 * the map zig-zags across the screen rather than running down the middle.
 */
const SPREAD = 40;
const BAND = 130;
const SWITCH_SIDE = 0.75;
/** How often a photo starts a pair with the next one from the same day: side by side. */
const STACK = 0.6;
/** On screen, the space kept beside the leftmost and rightmost photos; the map can't be dragged sideways any further. */
const SIDE_SPACE = 24;
/** Room kept on screen below a photo zoomed in on, for a caption above its date (which already has room). */
const BOTTOM_SPACE_BELOW = 40 + 3 * 16 + 4;
/** How far the map zooms in; it zooms out until every photo fits. */
const MAX_ZOOM = 4;
/** A tapped photo fills the screen's width, less this either side. */
const TAP_MARGIN = 16;
/** A photo drawn more than this much bigger than its map size is kept at full size, so it isn't blurry. */
const SHARP_FROM = 1.15;
/**
 * How far off screen a photo can be and still be kept at full size (so it's sharp as it comes on); and how much further
 * down the screen goes below twice the middle of its clear part (the bottom room it runs on under).
 */
const SHARP_MARGIN = 80;
const SHARP_BELOW = 160;
/**
 * The bigger a photo's drawn, the more it shows beneath it, as in the feed: less
 * than `DATE_FROM` wide (the least that fits the date), nothing; then the date it
 * was posted; from `CAPTION_FROM`, about when it fills the screen, its post's
 * caption too, up to `CAPTION_LINES` long.
 */
const DATE_FROM = 90;
const CAPTION_FROM = 220;
/** What `built` is once the map's all built up. */
const BUILT = 1e9;
/** A collection's map builds up photo by photo as it opens: this long for each, though no longer than BUILD_MAX_MS altogether. */
const BUILD_MS_EACH = 110;
const BUILD_MAX_MS = 3000;
/** On a collection's map, within this much of the zoom that fits the whole cluster counts as zoomed right out. */
const FIT_NEAR = 1.2;
const CAPTION_LINES = 3;
/** Room kept below each photo for its date: the caption's built-in space above it, and the date's height. */
const DATE_ROOM = 16 + 14;

/** What's drawn for an item on the map: a picture (a photo, or a song's cover), or a note's words on a card. */
type Look =
  | { kind: 'image'; uri: string; photo: Photo }
  | { kind: 'note'; text: string }
  | { kind: 'song'; uri?: string; title: string }
  | { kind: 'chip'; song: SongInfo };
/** A photo posted (or, showing every kind, a song's cover or a note), and the words shown under it. */
type MapItem = {
  key: string;
  postId: string;
  day: string;
  createdAt: number;
  look: Look;
  aspect: number;
  note?: string;
};
/** A song chip on the map is laid out this wide, then shrunk or grown to its size, so its title is cut off at the same place at any size. */
const CHIP_WIDTH = 195;

/** How wide it is on the map: near its own size, so its title stays sharp and readable (photos are 60-100). */
const CHIP_MAP_WIDTH = 97;
const CHIP_ASPECT = CHIP_WIDTH / CHIP_HEIGHT;
/** How wide its title's space is, at the chip's natural size: its width less the padding, cover and gap. */
const CHIP_TITLE_ROOM = CHIP_WIDTH - (10 * 2 + THUMB + 6);
/** A longer title slides along (see MapChip): how long it takes per px it has to go, and how long it rests before each go. */
const CHIP_SLIDE_MS_PER_PX = 30;
/** The space between the end of a title and its start coming round again. */
const CHIP_SLIDE_GAP = 24;
const CHIP_SLIDE_PAUSE_MS = 1200;
/** A song's disc: the hole through it, and its edges, as parts of its width. */
const DISC_HOLE = 0.1;
const DISC_EDGE = 0.012;
/** Room round a disc's canvas, so nothing at its edge is cut off. */
const DISC_BLEED = 2;
/** A note is laid out this wide for its words to wrap the same at any size, then drawn as big as it is on the map. */
const NOTE_WIDTH = 220;
// A note's words are set in the caption's size (as under a photo), on the map at any zoom; its box is NOTE_WIDTH wide when it's
// zoomed in on, for the words to wrap as they do at that size.
const NOTE_LINE_HEIGHT = typeScale.postCaption.lineHeight as number;
/** A note's space on the map is always portrait, narrower than wide, whatever its words: the same shape unfocused and focused (when it only grows taller). */
const NOTE_ASPECT = 0.75;
const noteAspect = (_text: string) => NOTE_ASPECT;
/**
 * In focus, a note shows up to this many lines, its box growing taller to fit them.
 */
const NOTE_LINES_FOCUSED = 30;
/** Not in focus, a note is cut off at this many times the height of its space on the map. */
const NOTE_CUTOFF = 2;

/**
 * What goes on the map from `posts` (newest first): every photo (and, with `notes`, every note's words); with `everything`, a song's cover (a song without one
 * shows its title on a card) and a note's words too.
 */
function itemsOf(posts: Post[], everything: boolean, keep?: (photo: Photo) => boolean, songs = false, notes = false): MapItem[] {
  return posts.flatMap((p): MapItem[] => {
    const base = { postId: p.id, day: dayKey(p.createdAt), createdAt: p.createdAt };
    if (p.kind === 'photo')
      return p.photos.flatMap((photo, i): MapItem[] =>
        keep && !keep(photo) ? [] : [{ ...base, key: `${p.id}-${i}`, note: p.note, look: { kind: 'image', uri: photoUri(photo), photo }, aspect: photo.width / photo.height }],
      );
    // Just the songs, as chips (the song chip's design), when the photos are on the map on their own.
    if (!everything && songs && !keep) {
      if (p.kind === 'song') return [{ ...base, key: p.id, note: p.note, look: { kind: 'chip', song: p.song }, aspect: CHIP_ASPECT }];
      return p.kind === 'note' ? [{ ...base, key: p.id, look: { kind: 'note', text: textOf(p).trim() }, aspect: noteAspect(textOf(p).trim()) }] : [];
    }
    // Just the notes, with the photos (a collection's map): their words, as on the Posts map's everything view.
    if (!everything && notes && p.kind === 'note') {
      const text = textOf(p).trim();
      return text ? [{ ...base, key: p.id, look: { kind: 'note', text }, aspect: noteAspect(text) }] : [];
    }
    if (!everything) return [];
    if (p.kind === 'song') {
      const title = [p.song.title, p.song.artist].filter(Boolean).join(' · ');
      const note = [title, p.note?.trim()].filter(Boolean).join('\n');
      return [
        p.song.artworkUrl
          ? { ...base, key: p.id, note, look: { kind: 'song', uri: p.song.artworkUrl, title }, aspect: 1 }
          : { ...base, key: p.id, note: p.note, look: { kind: 'song', title }, aspect: 1 },
      ];
    }
    return [{ ...base, key: p.id, look: { kind: 'note', text: textOf(p).trim() }, aspect: noteAspect(textOf(p).trim()) }];
  });
}
/**
 * A photo on the map: its centre (the map's middle is 0, 0) and size. `postZoom` is how far in the map is zoomed for it to
 * show as its post (see PostMap), once the screen's size is known.
 */
type Placed = MapItem & {
  x: number;
  y: number;
  width: number;
  height: number;
  postZoom?: number;
  feedY?: number;
  /** On a collection's map: which it is to be placed (0 the first, in the middle), the order it builds up in on opening. */
  order?: number;
  /**
   * Where it is in the single column (see `stack`), before it's lined up with where the map was (Camera's `stackShift`), and
   * how much it's scaled there, so all are as wide.
   */
  sx?: number;
  sy?: number;
  sscale?: number;
};

/**
 * The Posts map can line its photos up in a single column down the left, newest first, all as wide, with the songs and
 * notes from around then beside them on the right in place of the scroll bar's label (swiped out from the scroll bar). How
 * much of the screen's width the column takes, and its room from the left edge; the room between its photos, and between
 * them and the words beside them; the room kept clear for the scroll bar; and how far a swipe goes to line them all up.
 */
const STACK_WIDTH = 0.46;
/** Whether the photos can be lined up in a column at all. (Set false to hide it.) */
const STACK_VIEW = false;
const STACK_LEFT = 16;
const STACK_GAP = 10;
const STACK_WORDS_GAP = 16;
const STACK_BAR_ROOM = 36;
const STACK_SWIPE = 140;
/** How far either side of the words' left edge a swipe can start, to put the photos back (see `unstack`). */
const STACK_EDGE_REACH = 28;
const STACK_SETTLE = { duration: 300, easing: Easing.out(Easing.cubic) };
/** The words beside the column: how many lines of a note show, how far above its time's place each starts, and the room between them. */
const STACK_NOTE_LINES = 4;
const STACK_WORDS_LIFT = 10;
const STACK_WORDS_APART = 12;

/** A song or note beside the column of photos, where it is down the column (before it's lined up with the map). */
type StackWordsItem = { key: string; kind: 'song' | 'note'; label: string; date: string; top: number };

/** "Loading older posts", on the map `below` (down the map) the oldest photo shown, moving with it. */
function MapLoadingMore({ view, middle, below }: { view: Camera; middle: { x: number; y: number }; below: number }) {
  const style = useAnimatedStyle(() => ({
    opacity: view.others.value,
    transform: [{ translateX: view.x.value * view.zoom.value }, { translateY: middle.y + (view.y.value + below) * view.zoom.value }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[style, { position: 'absolute', left: 0, right: 0, top: 0 }]}>
      <LoadingMore />
    </Animated.View>
  );
}

/** A song or a note beside the column, shown as far as the photos are lined up (and with the others). */
function StackWord({ item, view, middle, left, width }: { item: StackWordsItem; view: Camera; middle: { x: number; y: number }; left: number; width: number }) {
  const { colors, type } = useTheme();
  const style = useAnimatedStyle(() => ({
    opacity: view.stacked.value * view.others.value,
    transform: [{ translateY: middle.y + (view.y.value + item.top + view.stackShift.value) * view.zoom.value }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[style, { position: 'absolute', left, top: 0, width, gap: 2 }]}>
      {item.kind === 'song' ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4 }}>
          <Icon ios="music.note" material="music_note" size={11} color={colors.onBoard} />
          <RNText numberOfLines={2} style={[type.widgetText, { flexShrink: 1, color: colors.onBoard }]}>
            {item.label}
          </RNText>
        </View>
      ) : (
        <RNText numberOfLines={STACK_NOTE_LINES} style={[type.postCaption, { color: colors.onBoard }]}>
          {item.label}
        </RNText>
      )}
      <RNText style={[type.widgetCaption, { color: colors.onBoardMuted }]}>{item.date}</RNText>
    </Animated.View>
  );
}

/**
 * The photos lined up in a single column, newest first, all `width` wide (`sscale`), one under the next: `sx` the column's
 * middle, `sy` down from the newest at 0.
 */
function stack(placed: Placed[], sx: number, width: number): Placed[] {
  let y = 0;
  return placed.map((p, i) => {
    if (i > 0) y += (placed[i - 1].height * (width / placed[i - 1].width) + p.height * (width / p.width)) / 2 + STACK_GAP;
    return { ...p, sx, sy: y, sscale: width / p.width };
  });
}

/**
 * What the map's worklets need of a photo: where it is and how big, never its picture. Whatever a worklet uses is copied to
 * the UI thread, again each time it's made anew (each time what has it draws again), and a photo's picture is hundreds of
 * KB of base64: handed over with every photo, over and over, they ran the UI thread out of memory and closed the app.
 */
type Geo = Pick<Placed, 'key' | 'postId' | 'createdAt' | 'x' | 'y' | 'width' | 'height' | 'postZoom' | 'feedY' | 'order' | 'sx' | 'sy' | 'sscale'> & {
  /** A note's words rather than a picture. */
  isNote: boolean;
};
const geoOf = (p: Placed): Geo => ({
  key: p.key,
  postId: p.postId,
  createdAt: p.createdAt,
  x: p.x,
  y: p.y,
  width: p.width,
  height: p.height,
  postZoom: p.postZoom,
  feedY: p.feedY,
  order: p.order,
  sx: p.sx,
  sy: p.sy,
  sscale: p.sscale,
  isNote: p.look.kind === 'note',
});

/** Which of its post's photos a photo on the map is, from its key (see `itemsOf`). */
const photoIndexOf = (key: string, postId: string) => Number(key.slice(postId.length + 1)) || 0;

/** Where a post's photo is in the feed, from its top left (which is the map's too), for opening it there. */
export type OpenTo = { postId: string; x: number; y: number; width: number };
/**
 * Where the map is when it's shown again (`n` counts them): coming back from a post tapped in the feed, with its photo
 * exactly where it was there (`from`), to glide back out from as the feed fades away (`photo` is which of its photos was
 * showing); for a post without a photo on the map, on the photo nearest it in time; or, without a post (from the header),
 * as it opens, with the newest at the top.
 */
export type StartAt = { n: number; postId?: string; photo?: number; from?: { x: number; y: number; width: number } | null };
/**
 * Opening a post from the map goes in this order: the other photos fade away as the tapped one glides to where it is in
 * the feed; once it's there, everything else in the feed fades in around it at once (see Home). Going back is the same
 * the other way round: everything around it in the feed fades away, the photo glides back out, and the other photos
 * fade back in around it as it settles.
 *
 * How long everything around the photo in the feed takes to fade in or away.
 */
export const AROUND_MS = 180;
/** How long the other photos take to fade away as one's opened, and back in as it's gone back to. */
const OTHERS_OUT_MS = 150;
const OTHERS_IN_MS = 200;
/** How long the photo glides to where it is in the feed, easing out; and the least it takes to finish once that's known. */
const OPEN_GLIDE_MS = 320;
const OPEN_SETTLE_MS = 150;
/** How long it glides back out, going back. */
const CLOSE_GLIDE_MS = 380;
/**
 * A photo under a finger shrinks a little, to show it can be tapped: once the finger's rested on it a moment (not at once,
 * so dragging the map doesn't set it off), or, for a quick tap, as it's let go. Then it springs back.
 */
const PRESSED = 0.96;
const PRESS_AFTER_MS = 70;
const PRESS_IN = { duration: 140, easing: Easing.out(Easing.quad) };
const PRESS_OUT = { duration: 220, easing: Easing.out(Easing.cubic) };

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

type Spot = { x: number; y: number; width: number; height: number; room: number };
/** How big a square of the map each bucket of `Spots` covers: about as far as two photos at their biggest keep apart. */
const SPOTS_CELL = 256;

/**
 * The photos placed so far, sorted into squares of the map by where they are, so asking whether a spot is free looks only at
 * the ones near enough to be in its way rather than at every one. The answer is exactly what asking every one would give:
 * any further away than the biggest gap a photo could need is never in the way. (Asking every one made laying out a map
 * take seconds with a few hundred photos.)
 */
class Spots<T extends Spot> {
  private cells = new Map<number, Map<number, T[]>>();
  private widest = 0;
  private tallest = 0;
  private roomiest = 0;

  add(q: T) {
    const cx = Math.floor(q.x / SPOTS_CELL);
    const cy = Math.floor(q.y / SPOTS_CELL);
    let column = this.cells.get(cx);
    if (!column) this.cells.set(cx, (column = new Map()));
    const cell = column.get(cy);
    if (cell) cell.push(q);
    else column.set(cy, [q]);
    this.widest = Math.max(this.widest, q.width);
    this.tallest = Math.max(this.tallest, q.height);
    this.roomiest = Math.max(this.roomiest, q.room);
  }

  /**
   * Whether a photo `width` × `height` with `room` round it can go at (`x`, `y`): `clear` says whether one already placed is
   * out of its way, needing at most `grow` times their sizes apart, plus their room, plus `below` more up and down.
   */
  free(x: number, y: number, width: number, height: number, room: number, grow: number, below: number, clear: (q: T) => boolean) {
    // Anything further than this either way is clear whatever its size and room.
    const reachX = ((width + this.widest) * grow) / 2 + Math.max(room, this.roomiest);
    const reachY = ((height + this.tallest) * grow) / 2 + below + Math.max(room, this.roomiest);
    // The square the spot's in first: what's in the way is most often there.
    const hx = Math.floor(x / SPOTS_CELL);
    const hy = Math.floor(y / SPOTS_CELL);
    const home = this.cells.get(hx)?.get(hy);
    if (home) for (const q of home) if (!clear(q)) return false;
    for (let cx = Math.floor((x - reachX) / SPOTS_CELL); cx <= Math.floor((x + reachX) / SPOTS_CELL); cx++) {
      const column = this.cells.get(cx);
      if (!column) continue;
      for (let cy = Math.floor((y - reachY) / SPOTS_CELL); cy <= Math.floor((y + reachY) / SPOTS_CELL); cy++) {
        if (cx === hx && cy === hy) continue;
        const cell = column.get(cy);
        if (cell) for (const q of cell) if (!clear(q)) return false;
      }
    }
    return true;
  }
}

/**
 * Lays the photos out in date order, newest first top to bottom, as in the feed: the newest at the top
 * and older ones below it. How far down each one sits starts from its
 * date: close to the one before it on the same day, a little further on another
 * day, however long before; days without photos take no room. How far across it sits is random, but kept close to the middle: it aims a
 * little left or right and takes the nearest free spot. When there's no room
 * that close, it moves further down until there is, so a day with more photos
 * takes up more of the map's height. Some photos from the same day pair up,
 * side by side at the same height. Spots are kept free for each photo at its
 * biggest size, and for its date below it, so photos never overlap wherever
 * they're dragged. Every photo gets its own size, breathing room and spot across
 * from its id, so each looks placed by hand.
 */
function scatter(photos: MapItem[], spacing: Spacing = ROOMY_SPACING): Placed[] {
  const placed: (Placed & { room: number })[] = [];
  const spots = new Spots<Placed & { room: number }>();
  // Whether the last photo kept a spot free for the next, right across the middle from it.
  let partnerSpot: { x: number; y: number } | null = null;
  // Which side of the middle the last one aimed for (see SWITCH_SIDE).
  let side = photos[0] && random(hash(photos[0].key) ^ 0x5bd1e995)() < 0.5 ? -1 : 1;
  photos.forEach((photo, i) => {
    const own = random(hash(photo.key));
    const long = SMALLEST + own() * (LARGEST - SMALLEST);
    const chip = photo.look.kind === 'chip';
    const width = chip ? CHIP_MAP_WIDTH : photo.aspect >= 1 ? long : long * photo.aspect;
    const height = chip ? CHIP_MAP_WIDTH / CHIP_ASPECT : photo.aspect >= 1 ? long / photo.aspect : long;
    const room = spacing.gap + own() * spacing.roomy;

    const free = (x: number, y: number) =>
      spots.free(
        x,
        y,
        width,
        height,
        room,
        MIDDLE_SCALE,
        DATE_ROOM,
        (q) =>
          Math.abs(x - q.x) >= ((width + q.width) * MIDDLE_SCALE) / 2 + Math.max(room, q.room) ||
          // Each photo's date hangs below it, unscaled.
          Math.abs(y - q.y) >= ((height + q.height) * MIDDLE_SCALE) / 2 + DATE_ROOM + Math.max(room, q.room),
      );
    const place = (spot: { x: number; y: number }) => {
      const q = { ...photo, ...spot, width, height, room };
      placed.push(q);
      spots.add(q);
    };
    // From `y`, the first free spot within the band, looking a little further left and right of `aim` each try; if it's full
    // there, step up and look again. `alsoFree` asks for another spot to be free too.
    const find = (start: number, aim: number, alsoFree?: (x: number, y: number) => boolean) => {
      for (let y = start; ; y -= 4) {
        for (let off = 0; off <= BAND * 2; off += 4) {
          for (const x of [aim + off, aim - off]) {
            if (Math.abs(x) <= BAND && free(x, y) && (!alsoFree || alsoFree(x, y))) return { x, y };
          }
        }
      }
    };

    // `photos` is newest first, so each one goes above the one before it.
    const prev = placed.at(-1);
    const sameDay = prev?.day === photo.day;
    let spot: { x: number; y: number };
    // Off to one side, mostly the other from the one before.
    const aside = () => {
      if (own() < SWITCH_SIDE) side = -side;
      return side * (SPREAD + own() * (BAND - SPREAD));
    };
    if (!prev) {
      spot = { x: aside(), y: 0 };
    } else if (sameDay && partnerSpot) {
      // Right beside the last one, in the spot it kept free.
      spot = find(partnerSpot.y, partnerSpot.x);
    } else {
      const start = prev.y - spacing.sameDay - (sameDay ? 0 : spacing.day);
      // Some photos start a pair with the next one from the same day: one left of the middle, one right, at the same
      // height. It goes where there's room for both, keeping the other spot for the next one.
      if (photos[i + 1]?.day === photo.day && own() < STACK) {
        const side = own() < 0.5 ? -1 : 1;
        const apart = width * MIDDLE_SCALE + room;
        spot = find(start, (side * apart) / 2, (x, y) => free(x - side * apart, y));
        partnerSpot = { x: spot.x - side * apart, y: spot.y };
        place(spot);
        return;
      }
      spot = find(start, aside());
    }
    partnerSpot = null;
    place(spot);
  });
  // Laid out going up, then turned over so the newest is at the top. Every spot is as free above as below (including for
  // each photo's date), so none overlap the other way up either.
  return placed.map((p) => ({ ...p, y: -p.y }));
}

/**
 * Where each item goes on the map, laid out round (a cluster) or down the page (scattered). The last few layouts are kept,
 * so opening a collection again, or the journal reloading with the same photos (after a sync, say), doesn't lay it all out
 * again: only what's in each item is brought up to date. Kept in memory only, and only where things go (no content).
 */
const LAYOUTS_KEPT = 6;
const layouts = new Map<string, (Placed & { room?: number })[]>();
function layOut(items: MapItem[], round: boolean | 'tight' | undefined, kept: boolean): Placed[] {
  const how = round ? (round === 'tight' ? 'cluster tight' : 'cluster') : kept ? 'scatter tight' : 'scatter';
  // Everything the layouts read from each item.
  const key = `${how}\n${items.map((i) => `${i.key} ${i.day} ${i.aspect} ${i.look.kind}`).join('\n')}`;
  const known = layouts.get(key);
  if (known) {
    // Most recently used last, so the oldest goes first.
    layouts.delete(key);
    layouts.set(key, known);
    return known.map((p, i) => ({ ...items[i], x: p.x, y: p.y, width: p.width, height: p.height, room: p.room, ...(p.order === undefined ? null : { order: p.order }) }));
  }
  const began = __DEV__ ? performance.now() : 0;
  const placed = round ? cluster(items, round === 'tight' ? TIGHT_CLUSTER : CLUSTER) : scatter(items, kept ? TIGHT_SPACING : ROOMY_SPACING);
  if (__DEV__) logTook(`map layout (${how}, ${items.length} items)`, began);
  layouts.set(key, placed);
  if (layouts.size > LAYOUTS_KEPT) layouts.delete(layouts.keys().next().value!);
  return placed;
}

/** How big a square each mark of `Crowded` covers. */
const CROWDED_CELL = 8;

/**
 * Where on the map nothing more can go: squares so close to a photo already placed that even the smallest of the ones still
 * to place would be in its way anywhere in them. Spots there are passed over without asking `Spots`, and as nothing's ever
 * taken away, they stay that way. Without it, each photo in a big cluster looked again, one by one, at every spot already
 * filled between the middle and where it went.
 */
class Crowded {
  private cells = new Set<number>();
  private narrowest: number;
  private shortest: number;
  private tightest: number;

  constructor(
    sizes: { width: number; height: number; room: number }[],
    private grow: number,
    private below: number,
  ) {
    this.narrowest = Math.min(...sizes.map((s) => s.width));
    this.shortest = Math.min(...sizes.map((s) => s.height));
    this.tightest = Math.min(...sizes.map((s) => s.room));
  }

  private static key(cx: number, cy: number) {
    return (cx + 1e5) * 2e5 + (cy + 1e5);
  }

  has(x: number, y: number) {
    return this.cells.has(Crowded.key(Math.floor(x / CROWDED_CELL), Math.floor(y / CROWDED_CELL)));
  }

  /** Marks the squares wholly inside the space `q` keeps clear round it from even the smallest photo. */
  add(q: Spot) {
    const room = Math.max(this.tightest, q.room);
    // Strictly inside: `Spots` counts a spot exactly this far away as free.
    const reachX = ((this.narrowest + q.width) * this.grow) / 2 + room;
    const reachY = ((this.shortest + q.height) * this.grow) / 2 + this.below + room;
    const fromX = Math.ceil((q.x - reachX) / CROWDED_CELL) + 1;
    const toX = Math.floor((q.x + reachX) / CROWDED_CELL) - 2;
    const fromY = Math.ceil((q.y - reachY) / CROWDED_CELL) + 1;
    const toY = Math.floor((q.y + reachY) / CROWDED_CELL) - 2;
    for (let cx = fromX; cx <= toX; cx++) for (let cy = fromY; cy <= toY; cy++) this.cells.add(Crowded.key(cx, cy));
    this.growCore();
  }

  /** Every spot closer to the middle (0, 0) than this is crowded. */
  core = 0;

  /**
   * Grows `core` a square's width at a time, for as long as every square whose middle is near enough to the middle (within
   * `core` plus a square's diagonal, so the whole of each square any spot within `core` is in) is crowded. Squares
   * nearer in were checked already, and stay crowded.
   */
  private growCore() {
    const pad = CROWDED_CELL * Math.SQRT2;
    for (;;) {
      const inner = this.core + pad;
      const outer = this.core + CROWDED_CELL + pad;
      const span = Math.ceil(outer / CROWDED_CELL);
      for (let cx = -span - 1; cx <= span; cx++) {
        const mx = Math.abs((cx + 0.5) * CROWDED_CELL);
        if (mx >= outer) continue;
        const hiY = Math.sqrt(outer * outer - mx * mx);
        const loY = mx < inner ? Math.sqrt(inner * inner - mx * mx) : 0;
        for (let t = 0; ; t++) {
          const my = (t + 0.5) * CROWDED_CELL;
          if (my >= hiY) break;
          if (my < loY) continue;
          if (!this.cells.has(Crowded.key(cx, t)) || !this.cells.has(Crowded.key(cx, -t - 1))) return;
        }
      }
      this.core += CROWDED_CELL;
    }
  }
}

/**
 * Lays the items out in a round cluster: the newest in the middle, each one after in a free spot along a spiral out from it
 * (of those about as far out as the first free one, the nearest the one before it), so they pack together in a rough
 * circle, older ones further out, and ones posted around the same time beside each other. Spots are kept free for each at its
 * biggest, and for its date below it, as on the timeline.
 */
function cluster(items: MapItem[], spacing: typeof CLUSTER = CLUSTER): Placed[] {
  const placed: (Placed & { room: number })[] = [];
  const spots = new Spots<Placed & { room: number }>();
  // Each one's size and room (from its own random numbers, which go on to pick its spiral's angle below).
  const sized = items.map((item) => {
    const own = random(hash(item.key));
    const long = SMALLEST + own() * (LARGEST - SMALLEST);
    const chip = item.look.kind === 'chip';
    const width = chip ? CHIP_MAP_WIDTH : item.aspect >= 1 ? long : long * item.aspect;
    const height = chip ? CHIP_MAP_WIDTH / CHIP_ASPECT : item.aspect >= 1 ? long / item.aspect : long;
    const room = spacing.gap + own() * spacing.roomy;
    return { own, width, height, room };
  });
  const full = new Crowded(sized, spacing.grow, spacing.dateRoom);
  let lastK = 0;
  items.forEach((item, i) => {
    const { own, width, height, room } = sized[i];
    const free = (x: number, y: number) =>
      spots.free(
        x,
        y,
        width,
        height,
        room,
        spacing.grow,
        spacing.dateRoom,
        (q) =>
          Math.abs(x - q.x) >= ((width + q.width) * spacing.grow) / 2 + Math.max(room, q.room) ||
          Math.abs(y - q.y) >= ((height + q.height) * spacing.grow) / 2 + spacing.dateRoom + Math.max(room, q.room),
      );
    // Each starts its spiral at its own angle, so the cluster doesn't look wound up.
    const turn = own() * Math.PI * 2;
    const at = (k: number) => {
      const r = SPIRAL_STEP * Math.sqrt(k);
      return { r, x: r * Math.cos(turn + k * GOLDEN_ANGLE), y: r * Math.sin(turn + k * GOLDEN_ANGLE) };
    };
    // Later ones only go further out, so each looks from about where the last one landed, rather than from the middle.
    // Spots nearer the middle than the crowded core would all be passed over below anyway.
    let k = Math.max(Math.floor(lastK / 2), Math.floor((full.core / SPIRAL_STEP) ** 2));
    let best = at(k);
    while (full.has(best.x, best.y) || !free(best.x, best.y)) best = at(++k);
    // Of the free spots about as far out as the first one, the one nearest the photo before it, so ones posted around the
    // same time sit together (and stepping through them in order goes to the next one along), while the cluster still fills
    // out ring by ring, newest in the middle.
    const before = placed.at(-1);
    if (before) {
      const away = (s: { x: number; y: number }) => Math.hypot(s.x - before.x, s.y - before.y);
      // Only as far out as the first free one, plus a little: measured from it, so the band never creeps outwards.
      const outmost = best.r + NEAR_BAND;
      let nearest = away(best);
      for (let j = k + 1, tried = 0, s = at(j); s.r <= outmost && tried < NEAR_TRIES; s = at(++j), tried++) {
        const d = away(s);
        if (d < nearest && !full.has(s.x, s.y) && free(s.x, s.y)) {
          best = s;
          nearest = d;
        }
      }
    }
    const q = { ...item, x: best.x, y: best.y, width, height, room, order: placed.length };
    placed.push(q);
    spots.add(q);
    full.add(q);
    // The ring carries on from the first free spot, as before, so the cluster fills out at the same pace.
    lastK = k;
  });
  return placed;
}

/** Where a photo is on the map, between where it's scattered and where it is in the single column (see Camera's `stacked`). */
// Defined before what uses it (`drawn`): worklets aren't hoisted.
function placeOf(photo: Geo, view: Camera) {
  'worklet';
  const t = view.stacked.value;
  if (t <= 0 || photo.sx === undefined || photo.sy === undefined) return { x: photo.x, y: photo.y };
  return { x: photo.x + (photo.sx - photo.x) * t, y: photo.y + (photo.sy + view.stackShift.value - photo.y) * t };
}

/** How much bigger a photo is drawn, for how far its centre is from the middle of the screen; `grow` is how much bigger at the middle. */
function scaleAt(distance: number, reach: number, grow: number) {
  'worklet';
  return interpolate(distance, [0, reach], [grow, EDGE_SCALE], Extrapolation.CLAMP);
}

/** Photos stop growing near the middle from this far towards the zoom where they show as posts, and have stopped by it. */
const STEADY_FROM = 0.75;

/** How far a photo's zoomed in towards showing as its post: 0 until `STEADY_FROM` of the way there, then 1 once it's there. */
// Defined before what uses it: worklets aren't hoisted.
function towardsPost(photo: Geo, zoom: number) {
  'worklet';
  return photo.postZoom ? interpolate(zoom, [photo.postZoom * STEADY_FROM, photo.postZoom], [0, 1], Extrapolation.CLAMP) : 0;
}

/**
 * Where on screen a photo's centre is drawn, how far that is from the middle, and how much it's scaled, zoom included.
 * Zoomed in to where it shows as its post, it's drawn as big as it is in the middle wherever it is, so it doesn't shrink
 * as it's dragged away; it eases into that on the way in.
 */
function drawn(photo: Geo, view: Camera, middle: { x: number; y: number }, reach: number) {
  'worklet';
  const zoom = view.zoom.value;
  const at = placeOf(photo, view);
  const x = middle.x + (view.x.value + at.x) * zoom;
  const y = middle.y + (view.y.value + at.y) * zoom;
  const distance = Math.hypot(x - middle.x, y - middle.y);
  const near = scaleAt(distance, reach, view.grow);
  const steady = towardsPost(photo, zoom);
  const scattered = near + (view.grow - near) * steady;
  // Lined up in the column, all as wide.
  const t = view.stacked.value;
  const scale = t > 0 && photo.sscale !== undefined ? scattered + (photo.sscale - scattered) * t : scattered;
  return { x, y, distance, scale: scale * zoom };
}

/** Whether a photo is zoomed in as far as it shows as its post, and on screen. */
function atPostLevel(photo: Geo, view: Camera, middle: { x: number; y: number }, reach: number) {
  'worklet';
  if (!photo.postZoom || view.zoom.value < photo.postZoom - 0.001) return false;
  const { x, y, scale } = drawn(photo, view, middle, reach);
  return Math.abs(x - middle.x) < middle.x + (photo.width * scale) / 2 && Math.abs(y - middle.y) < middle.y * 2 + (photo.height * scale) / 2;
}

/** The point of the map at the middle of the screen (negated, in the map's own units), and how far it's zoomed. */
/**
 * Where the map's looking, and how big photos grow in the middle. `others` is how much the photos show other than `lone`
 * (one being opened in the feed, or gone back to), 0 to 1.
 */
type Camera = {
  x: SharedValue<number>;
  y: SharedValue<number>;
  zoom: SharedValue<number>;
  grow: number;
  others: SharedValue<number>;
  lone: SharedValue<string | null>;
  /** The photo under a finger, and how big it's drawn for that (see PRESSED). */
  pressed: SharedValue<string | null>;
  press: SharedValue<number>;
  /**
   * How far the photos are lined up in their single column, 0 (the map) to 1 (see `stack`), and how far down the column's
   * moved so the photo in the middle stays put as they line up.
   */
  stacked: SharedValue<number>;
  stackShift: SharedValue<number>;
  /** The photo in focus, if one is (the tour's, or one tapped to show as its post); the others fade back around it. */
  spotlight: SharedValue<string | null>;
  /** Whether movement is reduced: the photos only fade in and out, never grow or shrink as the one in focus changes. */
  still: SharedValue<boolean>;
  /** On a collection's map, as it opens: how many photos have been built up so far, in order (a photo's `order` below it is in, fading and growing in as it passes). Huge once it's done. */
  built: SharedValue<number>;
  /** On a collection's map: the zoom with the whole cluster in view. At about that, no dates show. 0 elsewhere (never that far out). */
  fit: SharedValue<number>;
};


/** How much of its size a photo (or note) keeps, for how far it's faded back (see FADED, SHRUNK). */
const shrinkOf = (fade: number) => {
  'worklet';
  return 1 - (1 - SHRUNK) * ((1 - fade) / (1 - FADED));
};

/**
 * How tall a note's box is on screen, so its date can sit right under its words: its words (`lines` of them, as they wrap at NOTE_WIDTH, measured)
 * drawn `k` times the caption's size, but no taller than its own space on the map (`ownPx`) until it's brought into focus
 * (`grown`, 0 to 1), when it takes all the lines it needs, up to NOTE_LINES_FOCUSED.
 */
const noteHeightPx = (lines: number, k: number, ownPx: number, grown: number) => {
  'worklet';
  const fullPx = Math.min(NOTE_LINES_FOCUSED, lines) * NOTE_LINE_HEIGHT * k;
  const fitPx = Math.min(ownPx * NOTE_CUTOFF, fullPx);
  return fitPx + (fullPx - fitPx) * grown;
};
/** How much smaller than the caption's size a note's words are drawn (never bigger), for the width its space is drawn at. */
const noteScale = (widthPx: number) => {
  'worklet';
  return Math.min(1, widthPx / NOTE_WIDTH);
};

/** How far a photo's built up, as a collection's map opens (0 not yet, 1 in place). */
const revealOf = (photo: Geo, view: Camera) => {
  'worklet';
  return Math.min(1, Math.max(0, view.built.value - (photo.order ?? 0)));
};

/** How much a photo (and its date) shows, for the others fading while one's opened or gone back to. */
const showing = (photo: Geo, view: Camera) => {
  'worklet';
  return (view.lone.value === photo.key ? 1 : view.others.value) * revealOf(photo, view);
};

/** A photo's date, and its caption if `withCaption`, laid out as in the feed (without ⋮), as wide as it's drawn and right under it, the same size however big it's drawn. */
function MapCaption({
  photo: full,
  view,
  middle,
  reach,
  withCaption,
  fade,
  box,
  grown,
  noteLines,
}: {
  photo: Placed;
  view: Camera;
  middle: { x: number; y: number };
  reach: number;
  withCaption: boolean;
  /** Where its photo's middle is drawn, and how much it's scaled (see MapPhoto's `box`). */
  box: SharedValue<{ x: number; y: number; s: number; k: number }>;
  /** How much it shows while another photo's in focus, with its photo. */
  fade: SharedValue<number>;
  /** For a note: how far it's grown taller in focus (0 to 1), and its words, which this goes right below. */
  grown?: SharedValue<number>;
  noteLines?: SharedValue<number>;
}) {
  // Its worklets only get where it is (see Geo).
  const photo = useMemo(() => geoOf(full), [full]);
  // It fades in as it appears, and is hidden whenever the others are (opening a photo in the feed), even if it appears
  // meanwhile. (Faded in by its style, not an entering animation: that would show it whatever its style says.)
  const appear = useSharedValue(0);
  useEffect(() => {
    appear.set(withTiming(1, { duration: 150 }));
  }, [appear]);
  const style = useAnimatedStyle(() => {
    // Right under where its photo (or note) is drawn, as wide as it is.
    const { x, y, s } = box.value;
    const width = photo.width * s;
    const height = grown && noteLines ? noteHeightPx(noteLines.value, noteScale(width), photo.height * s, grown.value) : photo.height * s;
    return {
      width,
      transform: [{ translateX: x - width / 2 }, { translateY: y + height / 2 }],
    };
  });
  // With the others, even under the one on its own: only the photo itself moves alone. Not in the column, where they're
  // all as wide and the words beside them say when. Set on a view inside, as the fade out as it goes sets the outer one's.
  const shows = useAnimatedStyle(() => ({ opacity: appear.value * fade.value * view.others.value * revealOf(photo, view) * (1 - view.stacked.value) }));
  return (
    <Animated.View pointerEvents="none" exiting={FadeOut.duration(150)} style={[style, { position: 'absolute', left: 0, top: 0 }]}>
      <Animated.View style={shows}>
        {/* Flush with the photo's left edge; just the date sits tighter, close under it. */}
        <PostCaption text={withCaption ? (full.note?.trim() ?? '') : ''} time={dateOf(photo.createdAt)} lines={CAPTION_LINES} compact={!withCaption} flush />
      </Animated.View>
    </Animated.View>
  );
}

/**
 * `asPost`: shown as its post, so FocusedPost shows what's around it instead of MapCaption. `isPost` (a photo post's photo):
 * its corners round off into the feed's as it's zoomed in towards that. `onPostLevel` hears when it's zoomed in far enough
 * to show as its post, and when it's not any more.
 */
/** Drawn again only when what it's handed changes; the camera moving it doesn't need React at all. */
const MapPhoto = memo(function MapPhoto({
  photo: full,
  view,
  middle,
  reach,
  asPost,
  isPost,
  onPostLevel,
}: {
  photo: Placed;
  view: Camera;
  middle: { x: number; y: number };
  reach: number;
  asPost: boolean;
  isPost: boolean;
  onPostLevel: (key: string, at: boolean) => void;
}) {
  // Its worklets only get where it is (see Geo); its picture's drawn from `full`.
  const photo = useMemo(() => geoOf(full), [full]);
  useAnimatedReaction(
    () => atPostLevel(photo, view, middle, reach),
    (now, before) => {
      if (now !== (before ?? false)) runOnJS(onPostLevel)(photo.key, now);
    },
  );
  const { colors, shadow } = useTheme();
  // The image is shrunk to the size it's drawn at when it loads, so it blurs once it's drawn bigger. While it's drawn bigger
  // than its map size, it's kept at full size instead, so it stays sharp. Only then, as keeping every photo at full size would
  // take a lot of memory.
  const [sharp, setSharp] = useState(false);
  // Drawn small, it's the photo's thumbnail (made for it, for photos posted before they were saved with one); full size only when sharp.
  const thumb = useThumbUri(full.look.kind === 'image' ? full.look.photo : undefined);
  // Only while it's on screen and seen, though: zooming in (as a tap does, gliding a photo to the feed) draws every photo on
  // the map bigger, and keeping them all at full size at once, most of them off screen or faded away, takes more memory
  // than the phone will give (it closes the app).
  useAnimatedReaction(
    () => {
      const d = drawn(photo, view, middle, reach);
      if (d.scale <= SHARP_FROM) return false;
      // Faded away (another being opened in the feed, or gone back to).
      if (view.lone.value !== null && view.lone.value !== photo.key && view.others.value < 0.05) return false;
      const halfW = (photo.width * d.scale) / 2 + SHARP_MARGIN;
      const halfH = (photo.height * d.scale) / 2 + SHARP_MARGIN;
      return d.x + halfW > 0 && d.x - halfW < middle.x * 2 && d.y + halfH > 0 && d.y - halfH < middle.y * 2 + SHARP_BELOW;
    },
    (now, before) => {
      if (now !== before) runOnJS(setSharp)(now);
    },
  );
  // Faded back while another photo's in focus, so the one being looked at stands out from the ones around it, which still
  // show where it is among them.
  const fade = useSharedValue(1);
  useAnimatedReaction(
    () => view.spotlight.value !== null && view.spotlight.value !== photo.key,
    (now, before) => {
      if (now !== before) fade.set(withTiming(now ? FADED : 1, { duration: FADE_MS }));
    },
  );
  // Where its middle is drawn and how much it's scaled, fading back shrinking it too (about its middle), to show more around the
  // one in focus. Worked out once, for its date or words to go by the same: under it, however small it's drawn.
  const box = useDerivedValue(() => {
    const { x, y, scale } = drawn(photo, view, middle, reach);
    const press = view.pressed.value === photo.key ? view.press.value : 1;
    // For a note's words: how much smaller than the caption's size (never bigger), as the map's so far out its space is narrow.
    const k = Math.min(1, (photo.width * scale) / NOTE_WIDTH);
    return { x, y, s: scale * press * (view.still.value ? 1 : shrinkOf(fade.value)), k };
  });
  const style = useAnimatedStyle(() => ({
    opacity: showing(photo, view) * fade.value,
    transform: [{ translateX: box.value.x - photo.width / 2 }, { translateY: box.value.y - photo.height / 2 }, { scale: box.value.s * (0.8 + 0.2 * revealOf(photo, view)) }],
  }));
  // Its corners round off as it grows towards showing as its post, as if it's being shaped into the feed's, and are the feed's
  // by then. On screen, that is: it's scaled, so its own radius is divided by how much.
  const corners = useAnimatedStyle(() => ({
    borderRadius: isPost ? (PHOTO_RADIUS * towardsPost(photo, view.zoom.value)) / drawn(photo, view, middle, reach).scale : 0,
  }));
  // What it shows beneath it, for how big it's drawn.
  const [shows, setShows] = useState<'nothing' | 'date' | 'caption'>('nothing');
  useAnimatedReaction(
    () => {
      // Zoomed right out, with the whole cluster in view, no dates (nor captions).
      if (view.zoom.value <= view.fit.value * FIT_NEAR) return 'nothing';
      const width = photo.width * drawn(photo, view, middle, reach).scale;
      return width >= CAPTION_FROM ? 'caption' : width >= DATE_FROM ? 'date' : 'nothing';
    },
    (now, before) => {
      if (now !== before) runOnJS(setShows)(now);
    },
  );
  // A note in focus grows taller to show all of its words (up to NOTE_LINES_FOCUSED lines, at the caption's line height), and its
  // date goes below that.
  const noteGrown = useSharedValue(0);
  // For a note: how many lines its words take at NOTE_WIDTH, measured by the note itself.
  const noteLineCount = useSharedValue(1);
  useAnimatedReaction(
    () => view.spotlight.value === photo.key,
    (now, before) => {
      if (now !== before) noteGrown.set(withTiming(now ? 1 : 0, { duration: FADE_MS }));
    },
  );
  if (full.look.kind === 'chip' || full.look.kind === 'note')
    return (
      <>
        {full.look.kind === 'chip' ? (
          <MapChip item={full as ChipItem} view={view} middle={middle} reach={reach} fade={fade} />
        ) : (
          <MapNote item={full as NoteItem} view={view} fade={fade} box={box} grown={noteGrown} lines={noteLineCount} />
        )}
        {shows !== 'nothing' && !asPost ? <MapCaption photo={full} view={view} middle={middle} reach={reach} withCaption={shows === 'caption'} fade={fade} box={box} grown={noteGrown} noteLines={full.look.kind === 'note' ? noteLineCount : undefined} /> : null}
      </>
    );
  return (
    <>
      <Animated.View
        style={[
          style,
          corners,
          {
            position: 'absolute',
            left: 0,
            top: 0,
            width: photo.width,
            height: photo.height,
            backgroundColor: colors.widgetFill,
            boxShadow: shadow.high,
          },
          // A song's a disc, so its shadow's round, and the hole through it shows what's behind.
          full.look.kind === 'song' ? { borderRadius: photo.width / 2, backgroundColor: 'transparent' } : null,
        ]}
      >
        {full.look.kind === 'image' ? (
          // Clipped inside, rather than on the card itself, which would cut off its shadow.
          <Animated.View style={[StyleSheet.absoluteFill, corners, { overflow: 'hidden' }]}>
            <Image
              source={{ uri: sharp || !thumb ? full.look.uri : thumb }}
              // Going sharp, the thumbnail stays until the full photo's ready.
              placeholder={thumb ? { uri: thumb } : undefined}
              placeholderContentFit="cover"
              contentFit="cover"
              allowDownscaling={!sharp}
              transition={150}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        ) : full.look.kind === 'song' ? (
          <SongDisc uri={full.look.uri} size={photo.width} />
        ) : null}
      </Animated.View>
      {shows !== 'nothing' && !asPost ? <MapCaption photo={full} view={view} middle={middle} reach={reach} withCaption={shows === 'caption'} fade={fade} box={box} /> : null}
    </>
  );
});

/**
 * A photo zoomed in on, shown as its post is in the feed: its song (and where it was taken) above it, and under it the
 * caption, when it was posted (the date as well as the time, as there's no day header here) and ⋮ for its menu
 * (`choices`; left out without them). Follows the photo as the map moves. Over the map rather than in it, so its song and ⋮
 * take their own taps instead of the map's. `height` is the map's.
 */
function FocusedPost({
  photo: full,
  post,
  view,
  middle,
  reach,
  height,
  choices,
  preview,
  only,
}: {
  photo: Placed;
  post: PhotoPost & { createdAt: number };
  /** How its song's preview is going, shown by the song. */
  preview?: PreviewState | null;
  /** Just what's above the photo, without the caption below it. */
  only?: 'topline';
  view: Camera;
  middle: { x: number; y: number };
  reach: number;
  height: number;
  choices?: PostChoices;
}) {
  // Its worklets only get where the photo is (see Geo).
  const photo = useMemo(() => geoOf(full), [full]);
  // Sat on the photo's top edge, 6pt above it, as in the feed.
  const above = useAnimatedStyle(() => {
    const { x, y, scale } = drawn(photo, view, middle, reach);
    const width = photo.width * scale;
    return { left: x - width / 2, width, bottom: height - (y - (photo.height * scale) / 2) + 6 };
  });
  const below = useAnimatedStyle(() => {
    const { x, y, scale } = drawn(photo, view, middle, reach);
    const width = photo.width * scale;
    return { width, transform: [{ translateX: x - width / 2 }, { translateY: y + (photo.height * scale) / 2 }] };
  });
  // Faded back with its photo while another's in focus (see MapPhoto), its song above and caption below too. On views
  // inside, as the outer ones fade in and out as they come and go.
  const fade = useSharedValue(1);
  useAnimatedReaction(
    () => view.spotlight.value !== null && view.spotlight.value !== photo.key,
    (now, before) => {
      // Coming on while another's in focus, it starts faded rather than fading.
      if (before === null) fade.set(now ? FADED : 1);
      else if (now !== before) fade.set(withTiming(now ? FADED : 1, { duration: FADE_MS }));
    },
  );
  const faded = useAnimatedStyle(() => ({ opacity: fade.value }));
  return (
    <>
      <Animated.View pointerEvents="box-none" entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)} style={[above, { position: 'absolute' }]}>
        <Animated.View pointerEvents="box-none" style={faded}>
          {/* A collection's, which is just the song and place, lines up with the photo's left edge. */}
          <View style={only ? { marginLeft: TOPLINE_SHIFT } : null}>
            <PhotosTopline post={post} preview={preview} />
          </View>
        </Animated.View>
      </Animated.View>
      {only ? null : <Animated.View
        pointerEvents="box-none"
        entering={FadeIn.duration(200)}
        exiting={FadeOut.duration(150)}
        style={[below, { position: 'absolute', left: 0, top: 0 }]}
      >
        <Animated.View pointerEvents="box-none" style={faded}>
          <PostCaption
            text={textOf(post)}
            time={whenOf(post.createdAt)}
            lines={CAPTION_LINES}
            onMore={choices ? () => showActionSheet(choices) : undefined}
          />
        </Animated.View>
      </Animated.View>}
    </>
  );
}

/**
 * A song as a CD: its cover printed on a disc, with a hole through the middle (what's behind shows through it), and the solid edge around the outside and the hole. The cover's colours are
 * left as they are. Without art, a plain disc. Kept from redrawing as the map moves, so the art never reloads and flickers.
 */
const SongDisc = memo(function SongDisc({ uri, size }: { uri?: string; size: number }) {
  const { colors } = useTheme();
  // An id for its clip, its own, as every disc on the map draws its own.
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const href = useMemo(() => (uri ? { uri } : null), [uri]);
  const c = size / 2;
  const hole = size * DISC_HOLE;
  const edge = Math.max(0.5, size * DISC_EDGE);
  // The disc, less the hole: two circles, the inner one cut out.
  const disc = `M ${c} 0 A ${c} ${c} 0 1 1 ${c} ${size} A ${c} ${c} 0 1 1 ${c} 0 Z M ${c} ${c - hole} A ${hole} ${hole} 0 1 0 ${c} ${c + hole} A ${hole} ${hole} 0 1 0 ${c} ${c - hole} Z`;
  return (
    // A little bigger than the disc on every side, so its edge isn't clipped where the canvas rounds to whole pixels.
    <Svg
      width={size + DISC_BLEED * 2}
      height={size + DISC_BLEED * 2}
      viewBox={`${-DISC_BLEED} ${-DISC_BLEED} ${size + DISC_BLEED * 2} ${size + DISC_BLEED * 2}`}
      style={{ position: 'absolute', left: -DISC_BLEED, top: -DISC_BLEED }}
    >
      <Defs>
        <ClipPath id={`disc${id}`}>
          <Path d={disc} clipRule="evenodd" />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#disc${id})`}>
        {href ? (
          <SvgImage href={href} width={size} height={size} preserveAspectRatio="xMidYMid slice" />
        ) : (
          <Rect width={size} height={size} fill={colors.widgetFill} />
        )}
      </G>
      <Circle cx={c} cy={c} r={c - edge / 2} fill="none" stroke={colors.coverOutlineSolid} strokeWidth={edge} />
      <Circle cx={c} cy={c} r={hole + edge / 2} fill="none" stroke={colors.coverOutlineSolid} strokeWidth={edge} />
    </Svg>
  );
});

/**
 * A song as the song chip (a pill: its cover, then its name), drawn at exactly the size it is on screen: its width, height,
 * cover, text and corners are each resized by the map's zoom, never scaled up or down as a picture would be, which blurs it
 * (as it does anything inside the card a photo sits on). Beside its photo's card, as MapCaption is, rather than in it.
 */
type ChipItem = Placed & { look: { kind: 'chip'; song: SongInfo } };
function MapChip({ item, view, middle, reach, fade }: { item: ChipItem; view: Camera; middle: { x: number; y: number }; reach: number; fade: SharedValue<number> }) {
  const { colors, type, shadow } = useTheme();
  const photo = useMemo(() => geoOf(item), [item]);
  const song = item.look.song;
  // How much bigger than its natural size (laid out at CHIP_WIDTH) it's drawn.
  const k = (s: number) => {
    'worklet';
    return (photo.width * s) / CHIP_WIDTH;
  };
  const [natural, setNatural] = useState(0);
  const naturalSV = useSharedValue(0);
  const slide = useSharedValue(0);
  const box = useAnimatedStyle(() => {
    const { x, y, scale } = drawn(photo, view, middle, reach);
    const press = view.pressed.value === photo.key ? view.press.value : 1;
    const s = scale * press;
    // As wide as its title needs (until measured, the full width), and no wider than CHIP_WIDTH.
    const width = (naturalSV.value > 0 ? Math.min(CHIP_WIDTH, naturalSV.value + CHIP_WIDTH - CHIP_TITLE_ROOM) : CHIP_WIDTH) * k(s);
    return {
      opacity: showing(photo, view) * fade.value,
      width,
      height: photo.height * s,
      borderRadius: (photo.height * s) / 2,
      paddingHorizontal: 10 * k(s),
      // Left-aligned in its slot, over the same left edge as its date.
      transform: [{ translateX: x - (photo.width * s) / 2 }, { translateY: y - (photo.height * s) / 2 }],
    };
  });
  const cover = useAnimatedStyle(() => {
    const s = drawn(photo, view, middle, reach).scale;
    return { width: THUMB * k(s), height: THUMB * k(s), borderRadius: 6 * k(s), marginRight: 6 * k(s) };
  });
  // A title too long for the chip slides along it to the end and back, as a song's name does in Spotify. Its natural width is
  // measured once, from an unseen copy; the slide's length follows from how much of it is out of sight at the size drawn.
  useEffect(() => {
    naturalSV.set(natural);
    cancelAnimation(slide);
    slide.set(0);
    if (natural - CHIP_TITLE_ROOM <= 0) return;
    // One way only: it goes its own length and the gap on, by when a second copy (after the gap) is where it started.
    const run = { duration: (natural + CHIP_SLIDE_GAP) * CHIP_SLIDE_MS_PER_PX, easing: Easing.linear };
    slide.set(withRepeat(withSequence(withDelay(CHIP_SLIDE_PAUSE_MS, withTiming(1, run)), withTiming(0, { duration: 0 })), -1));
    return () => cancelAnimation(slide);
  }, [natural, naturalSV, slide]);
  const title = useAnimatedStyle(() => {
    const s = drawn(photo, view, middle, reach).scale;
    return { height: THUMB * k(s), flex: 1 };
  });
  const text = useAnimatedStyle(() => {
    const s = drawn(photo, view, middle, reach).scale;
    const width = naturalSV.value * k(s);
    return {
      fontSize: 13 * k(s),
      lineHeight: THUMB * k(s),
      // Wide enough that it never wraps or is cut short with …, whatever its measured width: the chip clips it.
      width: 4000,
      transform: [{ translateX: -slide.value * (width + CHIP_SLIDE_GAP * k(s)) }],
    };
  });
  // The second copy, one title and gap after the first, which comes round to where the first started.
  const again = useAnimatedStyle(() => {
    const s = drawn(photo, view, middle, reach).scale;
    const width = naturalSV.value * k(s);
    return { left: width + CHIP_SLIDE_GAP * k(s) };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        box,
        { position: 'absolute', left: 0, top: 0, flexDirection: 'row', alignItems: 'center', borderCurve: 'continuous', backgroundColor: colors.widgetFill, boxShadow: shadow.high },
      ]}
    >
      <Animated.View style={[cover, { overflow: 'hidden', borderCurve: 'continuous', backgroundColor: colors.widgetFill }]}>
        {song.artworkUrl ? <Image source={{ uri: song.artworkUrl }} contentFit="cover" allowDownscaling={false} style={StyleSheet.absoluteFill} /> : null}
      </Animated.View>
      <Animated.View style={[title, { overflow: 'hidden' }]}>
        <Animated.Text style={[type.widgetText, text, { position: 'absolute', left: 0, top: 0, color: colors.onBoard }]}>
          {song.title}
        </Animated.Text>
        {natural > CHIP_TITLE_ROOM ? (
          <Animated.Text style={[type.widgetText, text, again, { position: 'absolute', top: 0, color: colors.onBoard }]}>
            {song.title}
          </Animated.Text>
        ) : null}
      </Animated.View>
      {/* The title unseen at its natural size, to measure how wide it is. */}
      <RNText
        onTextLayout={(e) => setNatural(Math.ceil(e.nativeEvent.lines[0]?.width ?? 0))}
        style={[type.widgetText, { position: 'absolute', opacity: 0, width: 2000, left: 0, top: 0 }]}
      >
        {song.title}
      </RNText>
    </Animated.View>
  );
}

type NoteItem = Placed & { look: { kind: 'note'; text: string } };
/**
 * A note's words, in the space a photo takes with its date below (no card). The space is resized by the map's zoom like a photo's,
 * but the words are the caption's size however far in it's zoomed (smaller only with the whole cluster in view), cut off by the
 * space's edge, until it's in focus and grows to show them all (zoomed in on, the space is NOTE_WIDTH wide).
 */
function MapNote({ item, view, fade, box, grown, lines }: { item: NoteItem; view: Camera; fade: SharedValue<number>; box: SharedValue<{ x: number; y: number; s: number; k: number }>; grown: SharedValue<number>; lines: SharedValue<number> }) {
  const { colors, type } = useTheme();
  const photo = useMemo(() => geoOf(item), [item]);
  // The box is its place on the map, resized by the map's zoom like a photo; cut off by its edge, until it's in focus, when it grows
  // to show all the words.
  const card = useAnimatedStyle(() => {
    const { x, y, s } = box.value;
    const width = photo.width * s;
    const height = noteHeightPx(lines.value, noteScale(width), photo.height * s, grown.value);
    return {
      opacity: showing(photo, view) * fade.value,
      width,
      height,
      transform: [{ translateX: x - width / 2 }, { translateY: y - height / 2 }],
    };
  });
  // The words are laid out at NOTE_WIDTH in the caption's size, so they wrap the same at any zoom, and the whole is drawn smaller
  // when the map's so far out that the note's space is narrower than that. Never bigger.
  const words = useAnimatedStyle(() => ({ transform: [{ scale: noteScale(photo.width * box.value.s) }] }));
  return (
    <Animated.View pointerEvents="none" style={[card, { position: 'absolute', left: 0, top: 0, overflow: 'hidden' }]}>
      {/* Its height, laid out at NOTE_WIDTH, tells how many lines the words take (whatever the box is cut off at). Absolute, so the box's height never squeezes it (that cut it to one line). */}
      <Animated.View
        onLayout={(e) => lines.set(Math.max(1, Math.round(e.nativeEvent.layout.height / NOTE_LINE_HEIGHT)))}
        style={[{ position: 'absolute', left: 0, top: 0, width: NOTE_WIDTH, transformOrigin: 'top left' }, words]}
      >
        <RNText
          numberOfLines={NOTE_LINES_FOCUSED}
          onTextLayout={(e) => lines.set(Math.max(1, e.nativeEvent.lines.length))}
          style={[type.postCaption, { color: colors.onBoard }]}
        >
          {item.look.text}
        </RNText>
      </Animated.View>
    </Animated.View>
  );
}

/**
 * The map's scroll bar, down its right edge as in the feed: newest at the top, oldest at the bottom, with the date of the
 * photo nearest the middle of the screen beside its handle while it moves. Hidden while the whole map fits on screen, or a
 * photo's been tapped to look at. `height` is the map's; `top` and `bottom` the room kept clear above and below it.
 */
function ScrubBar({
  view,
  photos,
  targets,
  fits,
  focused,
  height,
  top,
  bottom,
  onScrub,
  marks,
  onSideways,
  more,
}: {
  view: Camera;
  /** Where each photo is (not its picture: see Geo). */
  photos: Geo[];
  /** How far down the map (as it's scrolled, `-view.y`) each post is, in order: where the bar is is which post it's at. */
  targets: number[];
  /** What's marked along the bar: the songs and notes, which aren't on the map (see EdgeScrollBar). */
  marks?: ScrollMark[];
  /** A swipe sideways from the bar (see EdgeScrollBar). */
  onSideways?: { update: (dx: number) => void; end: (dx: number, velocityX: number) => void };
  /** How many more are still to come (see EdgeScrollBar). */
  more?: number;
  /** Whether a tap has zoomed in on a photo; the bar steps aside meanwhile. */
  focused: { readonly value: unknown };
  /** Whether the whole map fits on screen at a zoom, top to bottom, so there's nowhere to move. */
  fits: (zoom: number) => boolean;
  height: number;
  top: number;
  bottom: number;
  /** As a drag on the bar starts. A worklet. */
  onScrub: () => void;
}) {
  // Which post it's at, 0 (newest) to 1 (oldest), between the places of the posts either side, as the feed's bar is.
  const along = useDerivedValue(() => alongPosts(targets, -view.y.value));
  const scrubTo = (at: number) => {
    'worklet';
    cancelAnimation(view.y);
    view.y.set(-scrolledFor(targets, at));
  };
  // While the bar's being dragged, a tick each time another photo reaches the middle, as the song covers do. With dots on
  // the bar, it ticks at each of those instead (see EdgeScrollBar).
  const dotted = (marks?.length ?? 0) > 0;
  const scrubbing = useSharedValue(false);
  const tick = () => void Haptics.selectionAsync();
  const hidden = useDerivedValue(() => fits(view.zoom.value) || focused.value !== null);

  // Above the handle, the date of the photo nearest the middle of the screen.
  const [middlemost, setMiddlemost] = useState(0);
  const nearest = useSharedValue(0);
  useAnimatedReaction(
    () => {
      let nearest = 0;
      let distance = Infinity;
      photos.forEach((p, i) => {
        const at = placeOf(p, view);
        const d = Math.hypot(at.x + view.x.value, at.y + view.y.value);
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
      if (before !== null && scrubbing.value && !dotted) runOnJS(tick)();
    },
  );
  // Not while the photo in the middle is big enough to show its own caption and date.
  const captioned = useDerivedValue(() => withTiming((photos[nearest.value]?.width ?? 0) * view.grow * view.zoom.value >= CAPTION_FROM ? 0 : 1, { duration: 150 }));
  // Nor with the photos lined up in their column, where the words beside them take its place.
  const labelShows = useDerivedValue(() => captioned.value * (1 - view.stacked.value));
  const shown = photos[middlemost] ?? photos[0];

  return (
    <EdgeScrollBar
      along={along}
      scrubTo={scrubTo}
      label={shown ? dateOf(shown.createdAt) : ''}
      height={height}
      top={top}
      bottom={bottom}
      hidden={hidden}
      labelShows={labelShows}
      onBegin={() => {
        'worklet';
        scrubbing.set(true);
        onScrub();
      }}
      onFinalize={() => {
        'worklet';
        scrubbing.set(false);
      }}
      marks={marks}
      onSideways={onSideways}
      more={more}
    />
  );
}

/** Every photo posted, on the map (see PostMap). */
/** Whether the colour button shows. (Set false to hide them; new photos still have their colours stored.) */
const COLOR_FILTERS = false;

/** `onOpenPost`, `openTo` and `onOpened`: opening a tapped photo's post in the feed (see PostMap). */
export const PhotoMap = memo(function PhotoMap({
  posts,
  collections,
  topInset = 0,
  onOpenPost,
  openTo,
  onOpened,
  startAt,
  onPlaced,
  loadingMore,
  waiting,
}: {
  posts: Post[];
  collections: Collection[];
  topInset?: number;
  loadingMore?: boolean;
  waiting?: number;
  onOpenPost?: (postId: string, photo: number) => void;
  openTo?: OpenTo | null;
  onOpened?: () => void;
  startAt?: StartAt | null;
  onPlaced?: () => void;
}) {
  const [hue, setHue] = useState<Hue | null>(null);
  // Its + posts from here, in the post sheet (`sheets`), as the feed's does.
  const { choicesFor, sheets, draft, setDraft, startBatch } = usePostActions({ posts, collections });
  const { version, measuring } = useMeasured(posts, COLOR_FILTERS);
  const keep = useMemo(() => {
    if (!hue) return undefined;
    // New results as they're measured.
    void version;
    return (photo: Photo) => {
      const palette = paletteOf(photo);
      return palette !== undefined && hasHue(palette, hue);
    };
  }, [hue, version]);
  const showFilters = COLOR_FILTERS && posts.some((p) => p.kind === 'photo');
  const label = HUE_LOOKS.find((l) => l.hue === hue)?.label.toLowerCase();
  return (
    <View style={{ flex: 1 }}>
      {/* A new map for each colour, so it opens again on the newest of them. */}
      <PostMap
        key={hue ?? 'all'}
        posts={posts}
        keep={keep}
        songs
        topInset={topInset}
        choicesFor={choicesFor}
        onOpenPost={onOpenPost}
        openTo={openTo}
        onOpened={onOpened}
        startAt={startAt}
        onPlaced={onPlaced}
        loadingMore={loadingMore}
        waiting={waiting}
        empty={!hue ? 'Loading...' : measuring ? `Looking for ${label}…` : `No ${label} photos yet.`}
      />
      {/* The colour button takes the +'s place while it's there. Not faded with the map's photos: it's the same + as the
          feed's, in the same place, so it stays put as one turns into the other. */}
      {showFilters ? <ColorFilters hue={hue} onHue={setHue} /> : <NewPost setDraft={setDraft} startBatch={startBatch} writing={draft !== null} />}
      {sheets}
    </View>
  );
});

/** How many old photos are measured at once, and how long after opening it starts (so it doesn't slow the app's start). */
const MEASURE_AT_ONCE = 4;
const MEASURE_AFTER_MS = 1500;

/**
 * Measures the colours of photos posted before they were stored with them, a few at a time, in the background. `version` goes
 * up as more are done; `measuring` is whether any are left. Not while `enabled` is false.
 */
function useMeasured(posts: Post[], enabled: boolean) {
  const [version, setVersion] = useState(0);
  const todo = useMemo(() => !enabled ? [] : posts.flatMap((p) => (p.kind === 'photo' ? p.photos : [])).filter((photo) => !paletteOf(photo)), [posts, enabled]);
  useEffect(() => {
    if (!todo.length) return;
    let stopped = false;
    const start = setTimeout(async () => {
      for (let i = 0; i < todo.length && !stopped; i += MEASURE_AT_ONCE) {
        await Promise.all(todo.slice(i, i + MEASURE_AT_ONCE).map((photo) => measureOld(photo, photoUri(photo))));
        if (!stopped) setVersion((v) => v + 1);
      }
    }, MEASURE_AFTER_MS);
    return () => {
      stopped = true;
      clearTimeout(start);
    };
  }, [todo]);
  return { version, measuring: todo.some((photo) => !paletteOf(photo)) };
}

type HueLook = { hue: Hue; label: string; fill: (c: ReturnType<typeof useTheme>['colors']) => string };
/** Each circle runs between the two colours it stands for; white and black are split down the middle. */
const HUE_LOOKS: HueLook[] = [
  { hue: 'red', label: 'Red and orange', fill: (c) => `linear-gradient(135deg, ${c.swatchRed}, ${c.swatchOrange})` },
  { hue: 'yellow', label: 'Yellow', fill: (c) => `linear-gradient(135deg, ${c.swatchYellow}, ${c.swatchYellow})` },
  { hue: 'green', label: 'Green', fill: (c) => `linear-gradient(135deg, ${c.swatchGreen}, ${c.swatchGreen})` },
  { hue: 'blue', label: 'Blue', fill: (c) => `linear-gradient(135deg, ${c.swatchBlue}, ${c.swatchBlue})` },
  { hue: 'purple', label: 'Purple and pink', fill: (c) => `linear-gradient(135deg, ${c.swatchPurple}, ${c.swatchPink})` },
  { hue: 'mono', label: 'White and black', fill: (c) => `linear-gradient(135deg, ${c.swatchWhite} 50%, ${c.swatchBlack} 50%)` },
];
if (HUE_LOOKS.length !== HUES.length) throw new Error('Every colour needs a circle.');

/** The colours of the wheel on the colour button and the fan's "all" card, clockwise from the top. */
const WHEEL = ['swatchRed', 'swatchOrange', 'swatchYellow', 'swatchGreen', 'swatchBlue', 'swatchPurple', 'swatchPink'] as const;

/** A colour wheel: a slice of each colour, edged faintly so it reads against the photos. */
function ColorWheel({ size }: { size: number }) {
  const { colors } = useTheme();
  const r = size / 2;
  const at = (turn: number) => {
    const a = turn * Math.PI * 2 - Math.PI / 2;
    return `${r + r * Math.cos(a)} ${r + r * Math.sin(a)}`;
  };
  return (
    <View style={{ width: size, height: size, borderRadius: r, overflow: 'hidden', borderWidth: 1, borderColor: colors.boardScrim }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        {WHEEL.map((name, i) => (
          <Path key={name} d={`M ${r} ${r} L ${at(i / WHEEL.length)} A ${r} ${r} 0 0 1 ${at((i + 1) / WHEEL.length)} Z`} fill={colors[name]} />
        ))}
      </Svg>
    </View>
  );
}

/** A colour's circle, filled as its look says, edged faintly. */
function Swatch({ look, size }: { look: HueLook; size: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: colors.boardScrim, backgroundImage: look.fill(colors) }}
    />
  );
}

/** The colour button's size, the same as the feed's +. */
const COLOR_BUTTON = 36;
type ColorKey = Hue | 'all';

/**
 * One round button where the feed's + is: a colour wheel, or the colour chosen. Tap it and the colours fan out above it,
 * as the feed's + does (the wheel, for every photo, then each colour); tap one to show only photos with a lot of it.
 */
function ColorFilters({ hue, onHue }: { hue: Hue | null; onHue: (hue: Hue | null) => void }) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  // The fan spins with a sideways swipe, so the pages stay put while it's open.
  useHomeLock(open);
  const chosen = HUE_LOOKS.find((l) => l.hue === hue);
  const options: FanOption<ColorKey>[] = [
    { key: 'all', label: 'All colors', face: () => <ColorWheel size={CIRCLE} /> },
    ...HUE_LOOKS.map((look) => ({ key: look.hue, label: look.label, face: () => <Swatch look={look} size={CIRCLE} /> })),
  ];
  return (
    <>
      <Fan
        options={options}
        opensOn={hue ?? 'all'}
        visible={open}
        onChoose={(key) => {
          setOpen(false);
          onHue(key === 'all' ? null : key);
        }}
        onClose={() => setOpen(false)}
      />
      {/* Above the fan, so it can close it again. */}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + NEW_POST_GAP, alignItems: 'center' }}>
        {open ? (
          <GlassButton ios="xmark" material="close" onPress={() => setOpen(false)} accessibilityLabel="Close" />
        ) : (
          <Pressable
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={chosen ? `Colour: ${chosen.label}. Choose another` : 'Show photos by colour'}
            hitSlop={TEXT_HIT_SLOP}
            style={({ pressed }) => ({ opacity: pressed ? PRESSED_OPACITY : 1 })}
          >
            {chosen ? <Swatch look={chosen} size={COLOR_BUTTON} /> : <ColorWheel size={COLOR_BUTTON} />}
          </Pressable>
        )}
      </View>
    </>
  );
}

/** How far down the photos (`yOf`, newest first) something posted at `t` would be, between those posted just before and after. */
function yAtTime(photos: Placed[], yOf: (p: Placed) => number, t: number) {
  const i = photos.findIndex((p) => p.createdAt <= t);
  if (i === 0) return yOf(photos[0]);
  if (i < 0) return yOf(photos[photos.length - 1]);
  const later = photos[i - 1];
  const earlier = photos[i];
  const between = later.createdAt === earlier.createdAt ? 0 : (later.createdAt - t) / (later.createdAt - earlier.createdAt);
  return yOf(later) + between * (yOf(earlier) - yOf(later));
}

const songWords = (song: { title: string; artist?: string }) => [song.title, song.artist].filter(Boolean).join(' · ');

/**
 * Every photo in `posts`, scattered down a map that drags up and down (and, zoomed in, sideways too), in
 * date order, newest first top to bottom as in the feed, opening on the newest at the top. With `everything`, songs' covers and notes' words too. Photos grow as
 * they near the middle of the screen. Pinch to zoom in, or out as far as the
 * whole map; the further in, the more each photo shows beneath it: the date it
 * was posted, then its caption. Tap a photo to zoom in on it, and tap it again or off it to zoom back out. The
 * scroll bar down the right edge moves through it from newest to oldest. `onHold` hears which post was held, if
 * it's given; `empty` is what shows when there's nothing to put on it. A photo post's photo zoomed in on by a tap shows
 * as its post does in the feed (see FocusedPost), with its menu if `choicesFor` is given. With `onOpenPost`, a tap on a photo
 * post's photo asks for it to be opened in the feed instead; once `openTo` says where its photo is there, the map glides the
 * photo to exactly that spot and size, and `onOpened` hears it's arrived.
 */
export function PostMap({
  posts,
  everything = false,
  songs = false,
  notes = false,
  empty,
  onHold,
  scrollBar = true,
  round = false,
  topInset = 0,
  keep,
  choicesFor,
  onOpenPost,
  openTo,
  onOpened,
  startAt,
  onPlaced,
  loadingMore = false,
  waiting = 0,
  onTouring,
  tourSpeed = 1,
  reduceMovement = false,
  onFocus,
  onFocusPost,
  preview = null,
  stepThrough = false,
  ref,
}: {
  posts: Post[];
  everything?: boolean;
  /** Song posts (each as a song chip) and notes (their words on a card) too, among the photos. (`everything` draws songs as discs.) */
  songs?: boolean;
  /** Notes' words too, among the photos (a collection's map). */
  notes?: boolean;
  /** Which photos to show, if not all of them. */
  keep?: (photo: Photo) => boolean;
  /** A round cluster with the newest in the middle (see `cluster`), rather than a timeline top to bottom; `tight` packs it closer. */
  round?: boolean | 'tight';
  empty: string;
  onHold?: (postId: string) => void;
  /** Whether the scroll bar shows down the right edge. */
  scrollBar?: boolean;
  /** How much of the top of the map is under something (a floating header): it runs on under there, but it's centred, and drags, as if it started below it. */
  topInset?: number;
  /** A post's menu, for the ⋮ of a photo zoomed in on. */
  choicesFor?: (post: Post) => PostChoices;
  /** Hears which photo post's photo was tapped (and which of its photos it is), to open it in the feed. */
  onOpenPost?: (postId: string, photo: number) => void;
  /** Where that photo is in the feed, from the map's top left, once it's known. */
  openTo?: OpenTo | null;
  /** Hears the photo's glided there, for the feed to take over around it. */
  onOpened?: () => void;
  /** Where it starts, coming back from the feed (see StartAt). */
  startAt?: StartAt | null;
  /** Hears it's started with the photo where it was in the feed, so the feed can fade away. */
  onPlaced?: () => void;
  /** Whether older posts are still being read (on opening); it says so below the oldest photo. */
  loadingMore?: boolean;
  /** Hears the tour (see PostMapHandle) start or stop: stopped by `pause`, by touching the map, or by reaching the end. */
  onTouring?: (touring: boolean) => void;
  /** How fast the tour goes from photo to photo: 1 is as designed, 2 stays on each photo half as long, 0.5 twice as long. The glide between them takes the same time. */
  tourSpeed?: number;
  /** Tours (and steps) through the photos in the order they sit along the cluster's spiral, so each next one is the one beside it, and the camera doesn't travel: the view switches to it in place. */
  reduceMovement?: boolean;
  /** Hears a photo's been tapped to show as its post, and that it's been left again. */
  onFocus?: (focused: boolean) => void;
  /** Hears which post's photo is in focus (tapped, or the tour's), and which photo of the map it is, or null once none is. Unlike the fade, it holds through a drag. */
  onFocusPost?: (postId: string | null, key: string | null) => void;
  /** How the focused photo's song preview is going (see usePreview), shown by its song above the photo. */
  preview?: PreviewState | null;
  /**
   * Makes the map step through its photos (a collection's): a tap zooms in on a photo (the rest fade back around it), more taps
   * go on to the photos faded around it or, off them, to the next (right of the screen) or last (left third), and a tap on the one
   * zoomed in on opens its post in the feed (see `onOpenPost`). Nothing zooms back out by itself, and coming back from the
   * feed it lands zoomed in on that photo again, the rest faded.
   */
  stepThrough?: boolean;
  ref?: Ref<PostMapHandle>;
  /** How many more entries are still being read meanwhile, for the scroll bar to have dots for them already. */
  waiting?: number;
}) {
  const { colors, space } = useTheme();
  const pagerGesture = usePagerGesture();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  // `posts` is newest first.
  // Only some of the photos showing, they're drawn closer together.
  const placed = useMemo(
    () => layOut(itemsOf(posts, everything, keep, songs, notes), round, !!keep),
    [posts, everything, round, keep, songs, notes],
  );
  const grow = round ? CLUSTER.grow : MIDDLE_SCALE;
  // The edges of every photo at its biggest, in the map's own units.
  const extent = useMemo(() => {
    const half = (p: Placed) => ({ w: (p.width * grow) / 2, h: (p.height * grow) / 2 + DATE_ROOM });
    return {
      // Sideways, a song chip doesn't count: they stay within where the photos reach.
      left: Math.min(0, ...placed.filter((p) => p.look.kind !== 'chip').map((p) => p.x - half(p).w)),
      right: Math.max(0, ...placed.filter((p) => p.look.kind !== 'chip').map((p) => p.x + half(p).w)),
      top: Math.min(0, ...placed.map((p) => p.y - half(p).h)),
      bottom: Math.max(0, ...placed.map((p) => p.y + half(p).h)),
    };
  }, [placed, grow]);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const zoom = useSharedValue(1);
  // Where the map was before a tap zoomed in on a photo, so a later tap can go back; whether it's been dragged since; and
  // which photo it's zoomed in on now. A pinch forgets it, as the zoom is then the person's own.
  const beforeTap = useSharedValue<{ x: number; y: number; zoom: number; moved: boolean; on: string } | null>(null);
  // The same objects each render, so the photos handed them aren't drawn again for nothing.
  const others = useSharedValue(1);
  // Whether movement's reduced, where the camera and the photos (on the UI thread) need it.
  const still = useSharedValue(reduceMovement);
  useEffect(() => {
    still.set(reduceMovement);
  }, [reduceMovement, still]);
  const lone = useSharedValue<string | null>(null);
  const pressed = useSharedValue<string | null>(null);
  const press = useSharedValue(1);
  // Whether the touch on it became a tap, which springs it back itself.
  const tapped = useSharedValue(false);
  const stacked = useSharedValue(0);
  const stackShift = useSharedValue(0);
  // The tour (see PostMapHandle): whether it's going, and the photo it's at.
  const touring = useSharedValue(false);
  const tourKey = useSharedValue<string | null>(null);
  // When the camera's last glide (to the photo in focus) gets there, by the clock: its song waits for that (see tellFocusPost).
  const glideEnds = useSharedValue(0);
  // Only a collection's map fades back the photos around the one in focus.
  const stepwise = stepThrough;
  // Whether the map's been dragged since a photo was last brought into focus: the others show fully again then, until another
  // (or the same) is tapped into focus.
  const roaming = useSharedValue(false);
  const spotlight = useDerivedValue(() =>
    !stepwise ? null : touring.value ? tourKey.value : roaming.value ? null : (beforeTap.value?.on ?? null),
  );
  const fit = useSharedValue(0);
  const built = useSharedValue(round ? 0 : BUILT);
  const view = useMemo(
    () => ({ x, y, zoom, grow, others, lone, pressed, press, stacked, stackShift, spotlight, still, fit, built }),
    [x, y, zoom, grow, others, lone, pressed, press, stacked, stackShift, spotlight, still, fit, built],
  );

  // The photos on screen zoomed in at least as far as a tap takes them, which show as their posts do in the feed. They only
  // get there once a tap's glide has finished, so what's around them fades in where it belongs; zooming in further keeps
  // it, and zooming back out past there fades it away.
  const [asPosts, setAsPosts] = useState<ReadonlySet<string>>(new Set());
  // The photo coming back from the feed, gliding out from where it was there; it doesn't show as its post on the way.
  const closing = useSharedValue<string | null>(null);
  const onPostLevel = useCallback((key: string, at: boolean) => {
    if (at && closing.value === key) return;
    setAsPosts((now) => {
      if (now.has(key) === at) return now;
      const next = new Set(now);
      if (at) next.add(key);
      else next.delete(key);
      return next;
    });
  }, [closing]);
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  // Only photo posts show as posts; a song's cover or a note on a collection's map stays as it is.
  const isPhotoPost = (p: Placed) => byId.get(p.postId)?.kind === 'photo';
  // Which photos a tap opens in the feed (see `onOpenPost`).
  const opens = useMemo(
    () => (onOpenPost ? new Set(placed.filter((p) => byId.get(p.postId)?.kind === 'photo').map((p) => p.key)) : new Set<string>()),
    [placed, byId, onOpenPost],
  );
  // A song or a note has no photo to glide to the feed's: a tap on it just opens its post in the feed (see MapFeed's `openPost`).
  const plainOpens = useMemo(
    () => (onOpenPost ? new Set(placed.filter((p) => byId.get(p.postId)?.kind !== 'photo').map((p) => p.key)) : new Set<string>()),
    [placed, byId, onOpenPost],
  );
  const openPlain = (postId: string) => onOpenPost?.(postId, 0);
  // The photo being opened in the feed, which glides to where it is there once that's known. It's over once the map's shown
  // again (another `startAt`).
  const [openingFrom, setOpeningFrom] = useState<{ key: string; n: number } | null>(null);
  const openingKey = openingFrom && openingFrom.n === (startAt?.n ?? 0) ? openingFrom.key : null;
  const opening = useSharedValue<string | null>(null);
  const openedAt = useRef(0);
  const startOpening = (key: string, postId: string) => {
    openedAt.current = Date.now();
    setOpeningFrom({ key, n: startAt?.n ?? 0 });
    onOpenPost?.(postId, photoIndexOf(key, postId));
  };
  // Aside for the scroll bar: zoomed in on a photo, or opening or closing one.
  const aside = useDerivedValue(() => beforeTap.value ?? opening.value ?? closing.value);

  // How tall the part of the map that's in the clear is, between `topInset` and the room kept at the bottom (which the map runs under), and
  // its middle.
  const span = size ? size.height - insets.bottom - BOTTOM_SPACE - SWIPE_ROOM - topInset : 0;
  const middleX = size ? size.width / 2 : 0;
  const middleY = size ? topInset + span / 2 : 0;
  const middle = useMemo(() => ({ x: middleX, y: middleY }), [middleX, middleY]);
  // Photos shrink back to their smallest by about a screen's width from the middle.
  const reach = size ? size.width * 0.8 : 1;
  // How far in each photo shows as its post: where a tap takes it, in the middle and about filling the screen, with room for
  // its caption below, and at least far enough in that its caption shows (the floor for small photos that would otherwise
  // stop short of it).
  // Where a photo's middle will be in the feed, opened from here: its post centred in what's clear there (the newest can't
  // be brought further down than the top), guessed from what's around its photos.
  const feedYGuess = (p: Placed) => {
    const post = byId.get(p.postId);
    if (!size || post?.kind !== 'photo') return undefined;
    const feedWidth = size.width - FEED_PAD * 2;
    const { above, below } = aroundPhotosGuess(post, feedWidth);
    const feedTop = topInset + FEED_GAP;
    const centred = clearMiddleOf(feedTop, size.height, insets.bottom) + (above - below) / 2;
    const atTop = feedTop + above + photosHeight(post.photos, feedWidth) / 2;
    return posts[0]?.id === post.id ? Math.max(centred, atTop) : centred;
  };
  const onMapBase = useMemo(
    () =>
      !size
        ? placed
        : placed.map((p) => {
            // One opened in the feed shows as its post at the feed's width, which is where it glides to; `feedY` is a guess at
            // how far down its middle will be there, to set off towards before the feed says exactly.
            if (opens.has(p.key)) return { ...p, postZoom: (size.width - FEED_PAD * 2) / (p.width * grow), feedY: feedYGuess(p) };
            const fit = Math.min((size.width - TAP_MARGIN * 2) / (p.width * grow), (span - PAD * 2 - BOTTOM_SPACE_BELOW * 2) / (p.height * grow));
            return { ...p, postZoom: Math.min(MAX_ZOOM, Math.max(CAPTION_FROM / (p.width * grow), fit)) };
          }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [placed, size, span, grow, opens],
  );
  // The Posts map's photos, also lined up in a single column (see `stack`), its middle `STACK_AT` across the screen.
  const stackable = STACK_VIEW && onOpenPost !== undefined && !round && !everything && !keep;
  const onMap = useMemo(
    () => {
      if (!stackable || !size) return onMapBase;
      const width = STACK_WIDTH * size.width;
      return stack(onMapBase, STACK_LEFT + width / 2 - size.width / 2, width);
    },
    [stackable, size, onMapBase],
  );
  // What the gestures' worklets get of the photos: where each is, not its picture (see Geo).
  const onMapGeo = useMemo(() => onMap.map(geoOf), [onMap]);
  const stackNewest = 0;
  const stackOldest = onMap.at(-1)?.sy ?? 0;
  // Whether they're lined up now. It's over once the map's shown again (another `startAt`), which starts it scattered.
  const [stackedAt, setStackedAt] = useState<number | null>(null);
  const stackMode = stackedAt !== null && stackedAt === (startAt?.n ?? 0);
  const arrivedN = startAt?.n ?? 0;
  const setStackMode = (on: boolean) => setStackedAt(on ? arrivedN : null);
  // Not turned to the next page while they're lined up: a swipe right puts them back.
  useHomeLock(stackMode);
  // The songs and notes beside the column, on the right: each level with the photos from around when it was posted, moved
  // down as far as it takes not to overlap the one above.
  const wordsLeft = size ? STACK_LEFT + STACK_WIDTH * size.width + STACK_WORDS_GAP : 0;
  const wordsWidth = size ? size.width - STACK_BAR_ROOM - wordsLeft : 0;
  const stackWords = useMemo(() => {
    if (!stackable || !size || onMap.length === 0) return [];
    const perLine = Math.max(1, Math.floor(wordsWidth / 6.2));
    let floor = -Infinity;
    return posts.flatMap((p) => {
      if (p.kind !== 'song' && p.kind !== 'note') return [];
      const label = p.kind === 'song' ? songWords(p.song) : textOf(p).trim();
      const lines = Math.min(p.kind === 'song' ? 2 : STACK_NOTE_LINES, Math.max(1, Math.ceil(label.length / perLine)));
      const height = lines * 16 + 2 + 14;
      const top = Math.max(yAtTime(onMap, (q) => q.sy ?? q.y, p.createdAt) - STACK_WORDS_LIFT, floor);
      floor = top + height + STACK_WORDS_APART;
      return [{ key: p.id, kind: p.kind, label, date: dateOf(p.createdAt), top }];
    });
  }, [stackable, size, onMap, posts, wordsWidth]);
  // Zoomed all the way out, the whole map fits on screen, centred.
  const minZoom = size ? Math.min(1, (size.width - PAD * 2) / (extent.right - extent.left), (span - PAD * 2) / (extent.bottom - extent.top)) : 1;
  const whole = { x: -(extent.left + extent.right) / 2, y: -(extent.top + extent.bottom) / 2 };
  // Whether the whole map fits on screen top to bottom at a zoom, so there's nowhere to move it up or down.
  const fits = (z: number, lined?: number) => {
    'worklet';
    // Lined up (or lining up), it's a column to scroll down.
    if ((lined ?? stacked.value) > 0) return false;
    return (extent.bottom - extent.top) * z <= span;
  };
  // The photos at either end, newest at the top.
  const newest = placed[0]?.y ?? 0;
  const oldest = placed.at(-1)?.y ?? 0;
  // Every post marked on the scroll bar: a photo post where its (first) photo is; a song or a note, which aren't on the map,
  // where it would be, as far down as its time is between the photos posted just before and after it (or at the end, past
  // the first or last).
  // The scroll bar by post, as the feed's is: a dot for every post, evenly down it, and where each is on the map (a photo
  // post at its photo; a song or a note, which aren't on it, where the photos from around then are).
  const marks = useMemo(() => (everything || round || keep || posts.length < 2 ? undefined : postMarks(posts.length)), [posts.length, everything, round, keep]);
  const postTargets = useMemo(() => {
    if (!marks || placed.length === 0) return [];
    const photoY = new Map<string, number>();
    placed.forEach((p) => {
      if (!photoY.has(p.postId)) photoY.set(p.postId, p.y);
    });
    // Never back up the map from one post to the next, so the bar only ever moves one way.
    const targets: number[] = [];
    posts.forEach((p, i) => {
      const y = photoY.get(p.id) ?? yAtTime(placed, (q) => q.y, p.createdAt);
      targets.push(i === 0 ? y : Math.max(targets[i - 1], y));
    });
    return targets;
  }, [marks, posts, placed]);
  // Dots already for the posts still being read.
  const moreMarks = waiting;
  // How far the map can be dragged, at a zoom; it stops dead there. Up and down: until the oldest or newest photo is in the
  // middle of the screen. Sideways: only until the screen's edges reach a little past the leftmost and rightmost photos, so
  // there's never just empty board on screen. Either way, if it all fits, it stays centred.
  const boundsAt = (z: number, lined?: number) => {
    'worklet';
    // Up and down, between the ends as scattered and as lined up, as far as they're lined up.
    const t = lined ?? stacked.value;
    // Not read unless it's needed (not while it's drawn, which asks for it scattered).
    const shift = t > 0 ? stackShift.value : 0;
    const top = newest + (stackNewest + shift - newest) * t;
    const bottom = oldest + (stackOldest + shift - oldest) * t;
    const leftmost = -extent.right - SIDE_SPACE / z + middle.x / z;
    const rightmost = -extent.left + SIDE_SPACE / z - middle.x / z;
    const centred = (min: number, max: number) => [(min + max) / 2, (min + max) / 2] as [number, number];
    const across = leftmost <= rightmost ? ([leftmost, rightmost] as [number, number]) : centred(leftmost, rightmost);
    const bounds = {
      // Lined up in the column, it doesn't move sideways at all: it narrows to where the column sits (0) as they line up.
      x: t > 0 ? ([across[0] * (1 - t), across[1] * (1 - t)] as [number, number]) : across,
      y: fits(z, t)
        ? centred(-extent.bottom, -extent.top)
        : round
          ? // As sideways: until the screen's edges reach a little past the top and bottom of the cluster.
            ([-extent.bottom - SIDE_SPACE / z + span / 2 / z, -extent.top + SIDE_SPACE / z - span / 2 / z] as [number, number])
          : ([Math.min(-top, -bottom), Math.max(-top, -bottom)] as [number, number]),
    };
    if (!stepwise) return bounds;
    // A collection's map goes at least far enough to put any of its photos in the middle, so one zoomed in on, even right at
    // the edge, is always there, all of it on screen.
    const wider = (b: [number, number], min: number, max: number) => [Math.min(b[0], min), Math.max(b[1], max)] as [number, number];
    return { x: wider(bounds.x, -extent.right, -extent.left), y: wider(bounds.y, -extent.bottom, -extent.top) };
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

  // A cluster opens on the whole of it across the screen (or as it is, if that's smaller), centred.
  const fitAcross = size ? Math.min(1, Math.max(minZoom, (size.width - PAD * 2) / (extent.right - extent.left))) : 1;
  // Which photos are on it. `placed` is rebuilt whenever the posts come in again (a sync, an edit, a label arriving) even with
  // the same photos, and pulling the camera back out each time threw away the photo being looked at.
  const photoKeys = useMemo(() => placed.map((p) => p.key).join('|'), [placed]);
  useEffect(() => {
    fit.set(round ? fitAcross : 0);
  }, [fit, round, fitAcross]);
  // A collection's map builds up photo by photo, in the order they're placed (from the middle out), the first time it's laid out.
  const builtUp = useRef(false);
  useEffect(() => {
    if (!round || !size || placed.length === 0 || builtUp.current) return;
    builtUp.current = true;
    built.set(0);
    built.set(withTiming(placed.length + 1, { duration: Math.min(BUILD_MAX_MS, placed.length * BUILD_MS_EACH + 400), easing: Easing.linear }, (done) => {
      if (done) built.set(BUILT);
    }));
  }, [round, size, placed, built]);
  // Touring or tapping a photo doesn't wait for it: the rest is in at once.
  useAnimatedReaction(
    () => touring.value || beforeTap.value !== null,
    (now) => {
      if (now && built.value < BUILT) {
        cancelAnimation(built);
        built.set(BUILT);
      }
    },
  );
  useEffect(() => {
    if (!round || !size) return;
    zoom.set(fitAcross);
    x.set(whole.x);
    y.set(whole.y);
    // Once, when it's first laid out on screen, and again if photos come or go.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, size !== null, photoKeys]);

  // The tour (see PostMapHandle): the camera goes to each photo in turn, oldest first, close enough in for its date and
  // caption to show under it but not so close it shows as its post, with the ones around it still in view. It glides there,
  // then eases in a little further while it stays, for longer the more there is to read. Touching the map stops it where it
  // is, still zoomed in on that photo (as if it were tapped); playing again carries on from there, or from the start if it was
  // the last. At the end it stays on the last photo; it never pulls back out by itself.
  const tour = useRef<{ timer?: ReturnType<typeof setTimeout> }>({});
  useEffect(() => () => clearTimeout(tour.current.timer), []);
  // Where the map was when the tour started, which zooming back out from it goes to.
  const tourBase = useSharedValue<{ x: number; y: number; zoom: number } | null>(null);
  // Oldest first, and a post's photos first to last. A collection's has its photos with songs spread out among the rest, so
  // the music changes less often as it's stepped or toured through (see spreadSongs); where they sit on the map is unchanged.
  const tourOrder = useMemo(() => {
    // Reducing movement, it's the spiral's own order (from the middle out), so the next photo is always the one beside it.
    if (stepThrough && reduceMovement) return [...onMap].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const oldestFirst = [...onMap].sort((a, b) => a.createdAt - b.createdAt || photoIndexOf(a.key, a.postId) - photoIndexOf(b.key, b.postId));
    if (!stepThrough) return oldestFirst;
    return spreadSongs(oldestFirst, (postId) => {
      const post = byId.get(postId);
      return post?.kind === 'photo' ? post.song?.url : undefined;
    });
  }, [onMap, stepThrough, reduceMovement, byId]);
  const tourGeo = useMemo(() => tourOrder.map(geoOf), [tourOrder]);
  // How far in a photo is zoomed in on, by the tour, or (closer) by a tap.
  const focusZoom = (p: Geo, tapped = false) => {
    'worklet';
    // A note is zoomed in on only as far as its words are the caption's size (it's NOTE_WIDTH wide then), not blown up like a photo.
    const wide = p.isNote ? NOTE_WIDTH : tapped ? TAP_WIDTH : TOUR_WIDTH;
    const short = tapped ? TAP_SHORT_OF_POST : TOUR_SHORT_OF_POST;
    return Math.min(MAX_ZOOM, wide / (p.width * grow), (p.postZoom ?? MAX_ZOOM) * short);
  };
  const heardTouring = useRef(onTouring);
  useLayoutEffect(() => {
    heardTouring.current = onTouring;
  });
  const endTour = useCallback(() => {
    clearTimeout(tour.current.timer);
    heardTouring.current?.(false);
  }, []);
  // The tour stops where it is, zoomed in on the photo it's at.
  const settleTour = () => {
    'worklet';
    touring.set(false);
    roaming.set(false);
    cancelAnimation(x);
    cancelAnimation(y);
    cancelAnimation(zoom);
    const from = tourBase.value;
    if (from && tourKey.value) beforeTap.set({ ...from, moved: false, on: tourKey.value });
  };
  // Glides the camera to a photo, zoomed in to `to`, over `ms` at least. The further it is across the screen, the more it
  // pulls back on the way (never past the whole cluster) and the longer it takes, so a long jump rises up, crosses over and
  // comes back down, rather than sweeping everything past close up. Then, if `linger`, eases on in that much further over
  // that long. Hands back how long the glide takes.
  const flyTo = (p: Geo, to: number, ms: number, linger?: { by: number; ms: number }, pullBack = true, cut = false) => {
    'worklet';
    // Reducing movement, the camera doesn't travel and doesn't change its zoom from photo to photo: once it's in close (it goes
    // there, once, from the whole map) it stays at that zoom, and the photo in focus switches in place, the view just shifting to centre it.
    if (cut) {
      const z = zoom.value > fitAcross * 1.05 ? zoom.value : to;
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(zoom);
      // The photos fade out, the view moves while none shows, and they fade back in around the next one: a dissolve, not a move.
      const away = { duration: SWITCH_OUT_MS, easing: Easing.out(Easing.quad) };
      lone.set(null);
      cancelAnimation(others);
      others.set(withSequence(withTiming(0, away), withTiming(1, { duration: SWITCH_IN_MS, easing: Easing.inOut(Easing.quad) })));
      x.set(withDelay(SWITCH_OUT_MS, withTiming(clampX(-p.x, z), { duration: 0 })));
      y.set(withDelay(SWITCH_OUT_MS, withTiming(clampY(-p.y, z), { duration: 0 })));
      zoom.set(withDelay(SWITCH_OUT_MS, withTiming(z, { duration: 0 })));
      return SWITCH_IN_MS;
    }
    const tx = clampX(-p.x, to);
    const ty = clampY(-p.y, to);
    const from = zoom.value;
    const near = Math.min(from, to);
    // How many screen widths away it is, at the closer of the two zooms, past where a jump starts to pull back.
    const far = Math.max(0, (Math.hypot(tx - x.value, ty - y.value) * near) / (middle.x * 2) - FLY_FROM);
    const duration = ms * (pullBack ? 1 + Math.min(FLY_SLOWER_MAX, FLY_SLOWER * far) : 1);
    glideEnds.set(Date.now() + duration);
    const low = pullBack ? Math.max(fitAcross, near / (1 + FLY_DIP * far)) : near;
    const glide = { duration, easing: Easing.inOut(Easing.cubic) };
    x.set(withTiming(tx, glide));
    y.set(withTiming(ty, glide));
    const half = { duration: duration / 2, easing: Easing.inOut(Easing.quad) };
    const settle = linger ? withTiming(to * (1 + linger.by), { duration: linger.ms, easing: Easing.linear }) : null;
    if (low < near - 0.001) {
      zoom.set(
        settle
          ? withSequence(withTiming(low, half), withTiming(to, half), settle)
          : withSequence(withTiming(low, half), withTiming(to, half)),
      );
    } else {
      zoom.set(settle ? withSequence(withTiming(to, glide), settle) : withTiming(to, glide));
    }
    return duration;
  };
  // What the tour reads as it goes, which can change while it's going: its speed and order (each photo is a fresh look at these).
  const tourNow = useRef({ speed: tourSpeed, reduce: reduceMovement, order: tourOrder });
  useLayoutEffect(() => {
    tourNow.current = { speed: tourSpeed, reduce: reduceMovement, order: tourOrder };
  });
  const visit = (i: number) => {
    const { speed, reduce, order } = tourNow.current;
    const p = order[i];
    if (!p) {
      // Past the last: round to the first again, until it's paused.
      if (i > 0) return visit(0);
      settleTour();
      return endTour();
    }
    // A note is read in full on the map, so its words give the time, as a photo's caption does.
    const words = p.look.kind === 'note' ? p.look.text : (p.note ?? '');
    const stay = (TOUR_LOOK_MS + Math.min(TOUR_READ_MAX_MS, words.trim().length * TOUR_READ_MS_PER_CHAR)) / speed;
    // Eases on in a little while it stays, except a note, which doesn't grow while it's read. The glide's set going before
    // the photo's marked as the one the tour's at, so its song knows how long to wait for it (see tellFocusPost).
    const glide = flyTo(geoOf(p), focusZoom(geoOf(p)), TOUR_GLIDE_MS, p.look.kind === 'note' || reduce ? undefined : { by: TOUR_LINGER, ms: stay }, !reduce, reduce);
    tourKey.set(p.key);
    void Haptics.selectionAsync();
    tour.current.timer = setTimeout(() => visit(i + 1), glide + stay);
  };
  // Carries the tour on from photo `i`, wherever it was (a tap moved it).
  const tourTo = (i: number) => {
    clearTimeout(tour.current.timer);
    visit(i);
  };
  // Switching to or from reduced movement mid-tour changes what comes next: it goes on from the photo it's at, in the new order.
  const wasReduced = useRef(reduceMovement);
  useEffect(() => {
    if (wasReduced.current === reduceMovement) return;
    wasReduced.current = reduceMovement;
    if (!touring.value) return;
    const at = tourOrder.findIndex((p) => p.key === tourKey.value);
    if (at >= 0) tourTo(at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduceMovement]);
  // Back out from a photo zoomed in on: to where the map was, or, if it's been dragged since, just to the zoom it was at.
  const zoomOut = () => {
    const back = beforeTap.value;
    if (!back) return;
    beforeTap.set(null);
    cancelAnimation(x);
    cancelAnimation(y);
    cancelAnimation(zoom);
    const glide = { duration: 350 };
    zoom.set(withTiming(back.zoom, glide));
    x.set(withTiming(clampX(back.moved ? x.value : back.x, back.zoom), glide));
    y.set(withTiming(clampY(back.moved ? y.value : back.y, back.zoom), glide));
  };
  useImperativeHandle(ref, () => ({
    play: () => {
      if (tourOrder.length === 0 || touring.value) return;
      const back = beforeTap.value;
      const at = back ? tourOrder.findIndex((p) => p.key === back.on) : -1;
      tourBase.set(back ? { x: back.x, y: back.y, zoom: back.zoom } : { x: x.value, y: y.value, zoom: zoom.value });
      beforeTap.set(null);
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(zoom);
      const from = at >= 0 && at < tourOrder.length - 1 ? at : 0;
      // Where it starts, before it's touring, so the photo in focus never reads as the one the last tour stopped at meanwhile.
      tourKey.set(tourOrder[from].key);
      touring.set(true);
      heardTouring.current?.(true);
      visit(from);
    },
    pause: () => {
      if (!touring.value) return;
      settleTour();
      endTour();
    },
    zoomOut,
  }));
  // Whether a photo's been tapped to show as its post.
  useAnimatedReaction(
    () => beforeTap.value !== null,
    (now, before) => {
      if (onFocus && now !== (before ?? false)) runOnJS(onFocus)(now);
    },
  );

  const heardFocusPost = useRef(onFocusPost);
  const placedRef = useRef(placed);
  useEffect(() => {
    heardFocusPost.current = onFocusPost;
    placedRef.current = placed;
  });
  // The photo in focus, for its song to show above it (a collection's map, where a tap opens the feed instead).
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // The photo in focus as far as its song goes: the same, once the camera's got to it. A tap or the tour marks a photo as in
  // focus as the camera sets off for it, but its song (see usePreview) waits until it's there, so the song that comes in is
  // always the one of the photo on screen, not the next one's while the last is still showing. Nothing in focus is told at once.
  const [heardKey, setHeardKey] = useState<string | null>(null);
  const songWait = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(songWait.current), []);
  const tellFocusPost = (key: string | null, wait: number) => {
    setFocusKey(key);
    clearTimeout(songWait.current);
    const hear = () => {
      setHeardKey(key);
      heardFocusPost.current?.(key === null ? null : (placedRef.current.find((p) => p.key === key)?.postId ?? null), key);
    };
    if (key === null || wait <= 0) hear();
    else songWait.current = setTimeout(hear, wait);
  };
  useAnimatedReaction(
    () => (touring.value ? tourKey.value : (beforeTap.value?.on ?? null)),
    (now, before) => {
      if (now !== before) runOnJS(tellFocusPost)(now, glideEnds.value - Date.now());
    },
  );

  // A timeline opens with the newest photo at the top of the screen, just under the header (it can still be pulled down to
  // the middle).
  const topY = () => {
    const first = placed[0];
    return first ? Math.max(-oldest, Math.min(0, topInset + PAD + (first.height * grow) / 2 - middle.y - first.y)) : 0;
  };
  useEffect(() => {
    if (round || !size || !placed[0] || startAt?.postId) return;
    y.set(topY());
    // Once, when it's first laid out on screen, and again when there's a newer photo (one just posted). Not as older ones
    // arrive while the journal's still being read on opening, which would pull it back up if it's been scrolled meanwhile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, size !== null, placed[0]?.key]);

  // Start inside the window, and stay in it when the photos or screen change.
  const [lowestX, highestX] = boundsAt(1, 0).x;
  const [lowestY, highestY] = boundsAt(1, 0).y;
  useEffect(() => {
    x.set((v) => Math.min(highestX, Math.max(lowestX, v)));
    y.set((v) => Math.min(highestY, Math.max(lowestY, v)));
  }, [lowestX, highestX, lowestY, highestY, x, y]);

  // Coming back from the feed: the post's (first) photo starts exactly where it was there, as wide and with its middle on
  // its middle there (zoomed in to where it shows as its post, it's drawn `grow` times its size), and once the feed's faded
  // away it glides back out to the map as it opens, still in the middle. A post with no photo here starts on the photo
  // nearest it in time.
  const arrived = useRef(0);
  useEffect(() => {
    if (!startAt || !size || arrived.current === startAt.n) return;
    arrived.current = startAt.n;
    cancelAnimation(x);
    cancelAnimation(y);
    cancelAnimation(zoom);
    beforeTap.set(null);
    opening.set(null);
    cancelAnimation(others);
    others.set(1);
    lone.set(null);
    // Shown again, it's scattered (see `stackMode`).
    cancelAnimation(stacked);
    stacked.set(0);
    stackShift.set(0);
    const post = startAt.postId ? byId.get(startAt.postId) : undefined;
    // From the header: as it opens.
    if (!post) {
      if (round) return;
      zoom.set(1);
      x.set(clampX(0, 1));
      y.set(topY());
      return;
    }
    const p = startAt.from
      ? (onMap.find((q) => q.key === `${startAt.postId}-${startAt.photo}`) ?? onMap.find((q) => q.postId === startAt.postId))
      : undefined;
    if (p && startAt.from) {
      const from = startAt.from;
      const at = from.width / (p.width * grow);
      const cx = from.x + from.width / 2;
      const cy = from.y + (p.height * grow * at) / 2;
      const glide = { duration: CLOSE_GLIDE_MS, easing: Easing.inOut(Easing.cubic) };
      // Once everything around it in the feed has faded away, it glides back out.
      const out = (start: number, end: number, then?: (done?: boolean) => void) =>
        withSequence(withTiming(start, { duration: 0 }), withDelay(AROUND_MS, withTiming(end, glide, then)));
      closing.set(p.key);
      // On its own until it's nearly settled, then the others fade back in around it.
      lone.set(p.key);
      others.set(
        withSequence(
          withTiming(0, { duration: 0 }),
          withDelay(AROUND_MS + CLOSE_GLIDE_MS - OTHERS_IN_MS, withTiming(1, { duration: OTHERS_IN_MS })),
        ),
      );
      // A collection's map comes back zoomed in on it, in focus, the others faded around it, as it was left (and zooming out
      // from there goes to the whole of it). Otherwise, to the map as it opens.
      const end = stepwise ? focusZoom(geoOf(p), true) : 1;
      if (stepwise) {
        roaming.set(false);
        beforeTap.set({ x: whole.x, y: whole.y, zoom: fitAcross, moved: false, on: p.key });
      }
      zoom.set(out(at, end));
      x.set(out((cx - middle.x) / at - p.x, clampX(-p.x, end)));
      y.set(
        // A worklet, as it's run on the UI thread when the glide ends: handed through `out`, it isn't made one by itself.
        out((cy - middle.y) / at - p.y, clampY(-p.y, end), (done) => {
          'worklet';
          if (done) closing.set(null);
        }),
      );
      onPlaced?.();
      return;
    }
    const nearest = onMap.reduce<Placed | undefined>(
      (best, q) => (!best || Math.abs(q.createdAt - post.createdAt) < Math.abs(best.createdAt - post.createdAt) ? q : best),
      undefined,
    );
    zoom.set(1);
    if (nearest) {
      x.set(clampX(-nearest.x, 1));
      y.set(clampY(-nearest.y, 1));
    }
    // Once each time it's shown again, as soon as it's laid out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAt, size]);

  // Zoomed in past where it opens, with room to move sideways, the map drags in any direction, and a page turns only from a
  // swipe that starts at either side. Otherwise it drags only up and down, and a sideways swipe anywhere turns the page.
  const [sideways, setSideways] = useState(false);
  useAnimatedReaction(
    () => {
      const [min, max] = boundsAt(zoom.value).x;
      // A cluster is as wide as it's tall, so it drags any way whenever there's room to.
      return (round || zoom.value > ZOOMED_IN) && max - min > 1;
    },
    (now, before) => {
      if (now !== before) runOnJS(setSideways)(now);
    },
  );
  // Changing the zoom (a pinch) takes the map over from the tour. Taps and drags don't: a tap goes on to another photo, and the
  // tour carries on from there.
  const takeOver = () => {
    'worklet';
    if (!touring.value) return;
    // Stopped here, at once, so whatever the touch does next (a tap's glide) isn't then stopped too.
    settleTour();
    runOnJS(endTour)();
  };
  const dragBegin = () => {
    'worklet';
    // (A drag doesn't stop the tour; only changing the zoom does, see the pinch. The tour carries on to its next photo.)
    // Catch the map mid-glide. On a collection's map, not until it's really a drag: a tap there glides on to another photo,
    // and stopping the glide it's in the middle of as the finger goes down would leave it caught part way, twitching.
    if (stepwise) return;
    cancelAnimation(x);
    cancelAnimation(y);
  };
  const dragActivate = () => {
    'worklet';
    if (!stepwise) return;
    cancelAnimation(x);
    cancelAnimation(y);
  };
  const dragUpdate = (e: { changeX: number; changeY: number }) => {
    'worklet';
    // Step by step, so a pinch can move the map at the same time; it stops dead at the edges.
    x.set(clampX(x.value + (DRAG * e.changeX) / zoom.value, zoom.value));
    if (beforeTap.value && !beforeTap.value.moved) beforeTap.set({ ...beforeTap.value, moved: true });
    if (!roaming.value) roaming.set(true);
    y.set(clampY(y.value + (DRAG * e.changeY) / zoom.value, zoom.value));
  };
  const dragEnd = (e: { velocityX: number; velocityY: number }) => {
    'worklet';
    const b = boundsAt(zoom.value);
    x.set(withDecay({ velocity: (DRAG * e.velocityX) / zoom.value, clamp: b.x }));
    y.set(withDecay({ velocity: (DRAG * e.velocityY) / zoom.value, clamp: b.y }));
  };
  // Only up and down: a sideways swipe gives way, and turns the page instead. Sideways, it can't move the map anyway.
  const upAndDown = usePanGesture({
    enabled: !sideways,
    activeOffsetY: [-10, 10],
    failOffsetX: [-10, 10],
    onBegin: dragBegin,
    onActivate: dragActivate,
    onUpdate: dragUpdate,
    onDeactivate: dragEnd,
  });
  // Any direction, and sideways drags move the map, not to the next page.
  const anyWay = usePanGesture({
    enabled: sideways && !stackMode,
    block: pagerGesture ?? undefined,
    onBegin: dragBegin,
    onActivate: dragActivate,
    onUpdate: dragUpdate,
    onDeactivate: dragEnd,
  });

  // How far in it was as a pinch began, to tell a pinch out from a pinch in.
  const pinchFrom = useSharedValue(1);
  const pinch = usePinchGesture({
    // Lined up in a column, it's only scrolled.
    enabled: !stackMode,
    block: pagerGesture ?? undefined,
    onBegin: () => {
      'worklet';
      takeOver();
      cancelAnimation(zoom);
      pinchFrom.set(zoom.value);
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
      // A collection's map, pinched out from further in than it opens: back out to all of it, as it opens, gliding as a tap
      // does to a photo.
      if (stepwise && pinchFrom.value > fitAcross * 1.05 && zoom.value < pinchFrom.value * PINCH_OUT) {
        const glide = { duration: FOCUS_GLIDE_MS, easing: Easing.inOut(Easing.cubic) };
        zoom.set(withTiming(fitAcross, glide));
        x.set(withTiming(whole.x, glide));
        y.set(withTiming(whole.y, glide));
        return;
      }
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

  // The photo being opened is steered to exactly where it is in the feed, in what's left of its glide: as wide as it is
  // there (wherever it is, at the zoom it shows as its post it's drawn `grow` times its size), with its middle on its middle
  // there. Not held in by the map's edges, so it gets there even at either end.
  useEffect(() => {
    const p = openTo && openingKey ? onMap.find((q) => q.key === openingKey) : undefined;
    if (!openTo || !p || !onOpened) return;
    // How much bigger than its own size it's drawn at a zoom, there: `grow` times on the map, as wide as the rest in the column.
    const factor = grow + ((p.sscale ?? grow) - grow) * stacked.value;
    const to = openTo.width / (p.width * factor);
    const left = Math.max(OPEN_SETTLE_MS, OPEN_GLIDE_MS - (Date.now() - openedAt.current));
    const glide = { duration: left, easing: Easing.out(Easing.cubic) };
    const cx = openTo.x + openTo.width / 2;
    const cy = openTo.y + (p.height * factor * to) / 2;
    cancelAnimation(x);
    cancelAnimation(y);
    cancelAnimation(zoom);
    zoom.set(withTiming(to, glide));
    // From where it's drawn now, scattered or lined up.
    const at = placeOf(geoOf(p), view);
    x.set(withTiming((cx - middle.x) / to - at.x, glide));
    y.set(withTiming((cy - middle.y) / to - at.y, glide));
    // Once it's there, the feed takes over around it.
    const reveal = setTimeout(onOpened, left);
    return () => clearTimeout(reveal);
    // Once, when where it's going is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openTo, openingKey]);

  // Opening a photo's post in the feed: it sets off at once towards the middle, as wide as it is in the feed, the others
  // fading away, and is steered to exactly where it is there once the feed says (see `openTo`).
  const openInFeed = (hit: Geo) => {
    'worklet';
    if (opening.value) return;
    cancelAnimation(x);
    cancelAnimation(y);
    cancelAnimation(zoom);
    opening.set(hit.key);
    // The others fade away, leaving it on its own.
    lone.set(hit.key);
    others.set(withTiming(0, { duration: OTHERS_OUT_MS }));
    // As wide as in the feed: drawn `grow` times its size at a zoom on the map, or its column's size lined up.
    const factor = grow + ((hit.sscale ?? grow) - grow) * stacked.value;
    const wide = (middle.x * 2 - FEED_PAD * 2) / (hit.width * factor);
    const setOff = { duration: OPEN_GLIDE_MS, easing: Easing.out(Easing.cubic) };
    zoom.set(withTiming(wide, setOff));
    const at = placeOf(hit, view);
    x.set(withTiming(-at.x, setOff));
    y.set(withTiming(((hit.feedY ?? middle.y) - middle.y) / wide - at.y, setOff));
    runOnJS(startOpening)(hit.key, hit.postId);
  };
  // Zooms in on a photo, in the middle, still going back, in the end, to where the map was before the first.
  const focusOn = (p: Geo) => {
    'worklet';
    const to = focusZoom(p, true);
    const back = beforeTap.value;
    roaming.set(false);
    beforeTap.set(back ? { ...back, on: p.key } : { x: x.value, y: y.value, zoom: zoom.value, moved: false, on: p.key });
    cancelAnimation(x);
    cancelAnimation(y);
    cancelAnimation(zoom);
    flyTo(p, to, FOCUS_GLIDE_MS, undefined, true, still.value);
  };

  // The photo under a finger, as it's drawn: the ones faded back around the one in focus are smaller than their space, so only
  // what's really there counts, and where they overlap the one in focus wins, then the nearest to the finger.
  const hitAt = (px: number, py: number) => {
    'worklet';
    const focus = view.spotlight.value;
    let best: Geo | undefined;
    let bestScore = Infinity;
    for (const p of onMapGeo) {
      const d = drawn(p, view, middle, reach);
      const shrink = focus !== null && p.key !== focus && !still.value ? shrinkOf(FADED) : 1;
      if (Math.abs(px - d.x) > (p.width * d.scale * shrink) / 2 || Math.abs(py - d.y) > (p.height * d.scale * shrink) / 2) continue;
      const score = p.key === focus ? -1 : Math.hypot(px - d.x, py - d.y);
      if (score < bestScore) {
        best = p;
        bestScore = score;
      }
    }
    return best;
  };
  const tap = useTapGesture({
    // A finger resting on a photo still taps it.
    maxDuration: 1500,
    onBegin: (e) => {
      'worklet';
      tapped.set(false);
      const hit = hitAt(e.x, e.y);
      if (!hit || opening.value) return;
      pressed.set(hit.key);
      press.set(withDelay(PRESS_AFTER_MS, withTiming(PRESSED, PRESS_IN)));
    },
    onFinalize: () => {
      'worklet';
      // Not a tap (it became a drag, or was held too long): it just springs back.
      if (!tapped.value) press.set(withTiming(1, PRESS_OUT));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) return;
      // Pressed in, if it wasn't yet (a quick tap), then back out.
      tapped.set(true);
      press.set(withSequence(withTiming(PRESSED, { duration: 60 }), withTiming(1, PRESS_OUT)));
      const glide = { duration: 350 };
      // The photo under the finger, as drawn.
      const hit = hitAt(e.x, e.y);
      // A collection's map steps through its photos: a photo glides into focus, and so does one faded around it, tapped; the
      // one in focus, tapped, opens in full. Off the photos, once one's in focus, the right of the screen goes on to the next
      // (oldest to newest) and the left third back to the last, round from the newest to the oldest and back, so a tap always
      // goes somewhere.
      if (stepwise) {
        // Touring, the photo the tour is on, tapped, stops the tour there and opens in the feed, as it would once in focus.
        if (touring.value && hit && hit.key === tourKey.value && (opens.has(hit.key) || plainOpens.has(hit.key))) {
          settleTour();
          runOnJS(endTour)();
          if (opens.has(hit.key)) openInFeed(hit);
          else runOnJS(openPlain)(hit.postId);
          return;
        }
        // Otherwise touring, a tap just moves the tour on: a photo tapped is where it goes on from, and off the photos it goes a
        // photo forward, as if it had got there sooner.
        if (touring.value) {
          const n = tourGeo.length;
          const at = tourGeo.findIndex((g) => g.key === tourKey.value);
          // Off the photos, always on to the next.
          const to = hit ? tourGeo.findIndex((g) => g.key === hit.key) : at < 0 ? 0 : (at + 1) % n;
          if (to >= 0) runOnJS(tourTo)(to);
          return;
        }
        const now = beforeTap.value;
        if (!hit) {
          const n = tourGeo.length;
          if (!now || n < 2) return;
          const at = tourGeo.findIndex((g) => g.key === now.on);
          const step = e.x < middle.x * 2 * BACK_ZONE ? -1 : 1;
          focusOn(tourGeo[at < 0 ? 0 : (at + step + n) % n]);
          return;
        }
        // Dragged since, nothing's in focus, so even the one that was is brought back into focus first.
        // The one in focus opens in the feed, with its post in the middle.
        if (now?.on === hit.key && !roaming.value) {
          if (opens.has(hit.key)) openInFeed(hit);
          // A note has no photo to glide to the feed's: its post just opens there.
          else if (plainOpens.has(hit.key)) runOnJS(openPlain)(hit.postId);
        } else focusOn(hit);
        return;
      }
      if (hit && plainOpens.has(hit.key)) {
        runOnJS(openPlain)(hit.postId);
        return;
      }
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
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(zoom);
      // Opening in the feed: it sets off at once towards the middle, as wide as it is in the feed, and is steered to exactly
      // where it is there once the feed says (see `openTo`).
      if (opens.has(hit.key)) {
        openInFeed(hit);
        return;
      }
      // Glide to it, in the middle, zoomed in to where it shows as its post.
      const to = hit.postZoom ?? MAX_ZOOM;
      // Tapping from one photo to the next still goes back, in the end, to where the map was before the first.
      beforeTap.set(back ? { ...back, on: hit.key } : { x: x.value, y: y.value, zoom: zoom.value, moved: false, on: hit.key });
      zoom.set(withTiming(to, glide));
      x.set(withTiming(clampX(-hit.x, to), glide));
      y.set(withTiming(clampY(-hit.y, to), glide));
    },
  });

  // Holding one hears which post it is (to take it out of a collection, say).
  const hold = useLongPressGesture({
    enabled: onHold !== undefined,
    minDuration: 400,
    onActivate: (e) => {
      'worklet';
      const hit = hitAt(e.x, e.y);
      if (hit && onHold) runOnJS(onHold)(hit.postId);
    },
  });

  // Lining the photos up in a single column, swiped out from the scroll bar (see EdgeScrollBar's `onSideways`): they follow
  // the swipe, the photo in the middle staying put, the map coming back to its own size and across; let go far enough (or
  // fast enough) along, they finish lining up, otherwise they go back.
  const stackFrom = useSharedValue({ x: 0, zoom: 1 });
  const stackBegun = useSharedValue(false);
  const stackOut = {
    update: (dx: number) => {
      'worklet';
      if (!stackBegun.value) {
        stackBegun.set(true);
        cancelAnimation(x);
        cancelAnimation(y);
        cancelAnimation(zoom);
        cancelAnimation(stacked);
        beforeTap.set(null);
        let anchor: Geo | undefined;
        let best = Infinity;
        for (const p of onMapGeo) {
          const d = Math.hypot(p.x + x.value, p.y + y.value);
          if (d < best) {
            best = d;
            anchor = p;
          }
        }
        stackShift.set(anchor?.sy !== undefined ? anchor.y - anchor.sy : 0);
        stackFrom.set({ x: x.value, zoom: zoom.value });
      }
      const t = Math.min(1, Math.max(0, -dx / STACK_SWIPE));
      const from = stackFrom.value;
      stacked.set(t);
      x.set(from.x * (1 - t));
      zoom.set(from.zoom + (1 - from.zoom) * t);
    },
    end: (_dx: number, velocityX: number) => {
      'worklet';
      if (!stackBegun.value) return;
      stackBegun.set(false);
      const done = stacked.value > 0.35 || velocityX < -500;
      const from = stackFrom.value;
      stacked.set(
        withTiming(done ? 1 : 0, STACK_SETTLE, (finished) => {
          if (finished) runOnJS(setStackMode)(done);
        }),
      );
      x.set(withTiming(done ? 0 : from.x, STACK_SETTLE));
      zoom.set(withTiming(done ? 1 : from.zoom, STACK_SETTLE));
      y.set(withTiming(clamp(y.value, boundsAt(1, done ? 1 : 0).y), STACK_SETTLE));
    },
  };
  // And back: a swipe right that starts at the edge of the songs and notes (as if pushing them away) puts the photos back
  // where they were on the map, the photo in the middle staying put. Not from anywhere else, so the column only ever moves
  // when that's what's wanted.
  const unstackFrom = useSharedValue({ y: 0, rise: 0 });
  const fromWordsEdge = useSharedValue(false);
  const unstack = usePanGesture({
    enabled: stackMode,
    block: pagerGesture ?? undefined,
    activeOffsetX: 14,
    failOffsetY: [-14, 14],
    onBegin: (e) => {
      'worklet';
      fromWordsEdge.set(e.x >= wordsLeft - STACK_WORDS_GAP - STACK_EDGE_REACH && e.x <= wordsLeft + STACK_EDGE_REACH);
    },
    onActivate: () => {
      'worklet';
      if (!fromWordsEdge.value) return;
      cancelAnimation(y);
      cancelAnimation(stacked);
      let anchor: Geo | undefined;
      let best = Infinity;
      for (const p of onMapGeo) {
        const at = placeOf(p, view);
        const d = Math.hypot(at.x + x.value, at.y + y.value);
        if (d < best) {
          best = d;
          anchor = p;
        }
      }
      unstackFrom.set({ y: y.value, rise: anchor?.sy !== undefined ? anchor.sy + stackShift.value - anchor.y : 0 });
    },
    onUpdate: (e) => {
      'worklet';
      if (!fromWordsEdge.value) return;
      const t = Math.min(1, Math.max(0, 1 - e.translationX / STACK_SWIPE));
      const from = unstackFrom.value;
      stacked.set(t);
      y.set(from.y + from.rise * (1 - t));
    },
    onDeactivate: (e) => {
      'worklet';
      if (!fromWordsEdge.value) return;
      fromWordsEdge.set(false);
      const done = stacked.value < 0.65 || e.velocityX > 500;
      const from = unstackFrom.value;
      stacked.set(
        withTiming(done ? 0 : 1, STACK_SETTLE, (finished) => {
          if (finished) runOnJS(setStackMode)(!done);
        }),
      );
      y.set(withTiming(clamp(done ? from.y + from.rise : from.y, boundsAt(1, done ? 0 : 1).y), STACK_SETTLE));
    },
  });

  // Holding goes along with the drags rather than waiting for them to fail first: a finger held still only fails them once
  // it's lifted, so its menu would only come up then. (Moving the finger far enough fails the hold instead.)
  const move = useSimultaneousGestures(upAndDown, anyWay, pinch, unstack, hold);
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
              paddingTop: topInset + space[6],
            }}
          >
            {empty}
          </Text>
        ) : size ? (
          <GestureDetector gesture={gesture}>
            <View style={StyleSheet.absoluteFill}>
              {onMap.map((p) => (
                <MapPhoto
                  key={p.key}
                  photo={p}
                  view={view}
                  middle={middle}
                  reach={reach}
                  asPost={asPosts.has(p.key) && isPhotoPost(p) && !opens.has(p.key)}
                  isPost={isPhotoPost(p)}
                  onPostLevel={onPostLevel}
                />
              ))}
            </View>
          </GestureDetector>
        ) : null}

        {/* Below the oldest photo shown, while older ones are still being read. */}
        {size && loadingMore && !round && placed.length > 0 ? (
          <MapLoadingMore view={view} middle={middle} below={oldest + ((placed.at(-1)?.height ?? 0) * grow) / 2 + DATE_ROOM} />
        ) : null}

        {/* The songs and notes beside the photos lined up in a column (unseen until they are). */}
        {size && stackable
          ? stackWords.map((item) => <StackWord key={item.key} item={item} view={view} middle={middle} left={wordsLeft} width={wordsWidth} />)
          : null}

        {/* Not for one a tap opens in the feed (the Posts page), which shows it there instead: zooming in and out past them,
            going back from the feed, would flash their details. */}
        {size
          ? onMap.map((p) => {
              const post = asPosts.has(p.key) && !opens.has(p.key) ? byId.get(p.postId) : undefined;
              return post?.kind === 'photo' ? (
                <FocusedPost
                  key={p.key}
                  photo={p}
                  post={post}
                  view={view}
                  middle={middle}
                  reach={reach}
                  height={size.height}
                  choices={choicesFor?.(post)}
                />
              ) : null;
            })
          : null}
        {/* In a collection a tap opens the feed rather than showing the post's details, so the photo in focus gets just its song (a tap zooms in short of the size a post shows at, so this doesn't wait for that). */}
        {size
          ? onMap.map((p) => {
              const post = stepThrough && p.key === focusKey && opens.has(p.key) ? byId.get(p.postId) : undefined;
              return post?.kind === 'photo' && (post.song || post.location) ? (
                <FocusedPost key={p.key} photo={p} post={post} view={view} middle={middle} reach={reach} height={size.height} preview={p.key === heardKey ? preview : null} only="topline" />
              ) : null;
            })
          : null}

        {/* Out of the map's reach, so a sideways swipe that starts along the top, below the scroll bar, or (while zoomed in, when
            the map drags sideways too) at either side turns the page. Only in pages (not a collection's screen), as they'd
            otherwise just keep taps there from the map. */}
        {size && placed.length > 0 && pagerGesture ? (
          <>
            <PageSwipe style={{ position: 'absolute', left: 0, right: 0, top: 0, height: TOP_EDGE }} />
            <PageSwipe style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: insets.bottom + BOTTOM_SPACE + SWIPE_ROOM }} />
            {sideways ? (
              <>
                <PageSwipe style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: EDGE }} />
                <PageSwipe style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: EDGE }} />
              </>
            ) : null}
          </>
        ) : null}
        {/* Not in pages (a collection's screen): zoomed in, when the map drags sideways too, the left edge is kept from it, so a
            swipe from there goes back a screen, as the system's back swipe does, rather than moving the map. */}
        {size && placed.length > 0 && !pagerGesture && sideways ? (
          // Kept as a view of its own: an empty one is otherwise flattened away, and touches there go through to the map.
          <View collapsable={false} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: EDGE }} />
        ) : null}

        {/* Down the right edge, clear of the header and the bottom of the screen. */}
        {scrollBar && size && placed.length > 1 ? (
          <ScrubBar
            view={view}
            photos={onMapGeo}
            targets={postTargets}
            fits={fits}
            focused={aside}
            height={size.height}
            top={topInset + BAR_DROP}
            bottom={insets.bottom + BAR_BOTTOM}
            onScrub={scrubbed}
            marks={marks}
            more={moreMarks}
            // Only to line them up; once they are, they're put back from the words' edge (see `unstack`).
            onSideways={stackable && !stackMode ? stackOut : undefined}
          />
        ) : null}
      </View>
    </View>
  );
}
