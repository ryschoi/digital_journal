import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { memo, useEffect, useId, useMemo, useState } from 'react';
import Svg, { Circle, ClipPath, Defs, G, Image as SvgImage, Path, Rect } from 'react-native-svg';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, useLongPressGesture, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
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
  withTiming,
  FadeIn,
  FadeOut,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_SPACE, PAD } from '@/components/BoardHeader';
import { photoUri, PostCaption } from '@/components/feed/PostView';
import { Text } from '@/components/ui';
import { hasHue, HUES, measureOld, paletteOf, type Hue } from '@/posts/colors';
import { dayKey } from '@/posts/days';
import { textOf, type Photo, type Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { dateOf, SCRUB_ROOM, Scrubber, ScrubberShade } from './Scrubber';

import { CIRCLE, Fan, NEW_POST_GAP, type FanOption } from '@/components/feed/AddFan';
import { GlassButton } from '@/components/feed/Glass';
import { Icon } from '@/components/feed/Icon';
import { useHomeLock } from '@/components/home/Home';
import { PageSwipe, usePagerGesture } from '@/components/home/pager';

/** How far in from either side (while zoomed in), and down from the top, a swipe turns the page rather than moving the map, as with the iOS back swipe. */
const EDGE = 24;
const TOP_EDGE = 44;
/** How far past where it opens the map is zoomed before it drags sideways too. */
const ZOOMED_IN = 1.05;
/** How far above the usual bottom room the scroll bar sits (here, a little into it). Below it, a swipe turns the page. */
const SWIPE_ROOM = -8;
/** A photo's longer side, before it grows or shrinks with its distance from the middle. */
const SMALLEST = 60;
const LARGEST = 100;
/** Photos in the middle of the screen are drawn this much bigger, and ones at the edges this much smaller. */
const MIDDLE_SCALE = 1.8;
/**
 * A collection's map, where what matters is the things together rather than when: a round cluster spiralling out from the
 * newest in the middle, closer together, and growing less towards the middle (so they can sit closer without ever
 * overlapping as they're dragged through it).
 */
const CLUSTER = { grow: 1.35, gap: 6, roomy: 10, dateRoom: 16 + 14 };
/** A closer-packed cluster (the Photos page): the same room for each at its biggest and its date, so none overlap, but less between them. */
const TIGHT_CLUSTER = { ...CLUSTER, gap: 2, roomy: 3 };
/** Each step out along the cluster's spiral: how much further from the middle, and how far round (the golden angle). */
const SPIRAL_STEP = 6;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const EDGE_SCALE = 0.8;
/** The least space between two photos, even both at their biggest; each photo adds up to `ROOMY` more of its own. */
const GAP = 12;
const ROOMY = 40;
/** Top to bottom, oldest to newest: how far each photo sits from the one before it on the same day, and how much further when it's from an earlier day (however many days earlier: days without photos take no room). */
const SAME_DAY_STEP = 36;
const DAY_STEP = 48;
/** The timeline's spacing (see above), and closer together, for when it's only showing some of the photos (one colour, say). */
const ROOMY_SPACING = { gap: GAP, roomy: ROOMY, sameDay: SAME_DAY_STEP, day: DAY_STEP };
const TIGHT_SPACING = { gap: 6, roomy: 12, sameDay: 16, day: 16 };
type Spacing = typeof ROOMY_SPACING;
/** How far left or right of the middle a photo aims for, and the furthest it can go; a busy day spreads up and down instead. */
const SPREAD = 70;
const BAND = 130;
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

/** What's drawn for an item on the map: a picture (a photo, or a song's cover), or a note's words on a card. */
type Look = { kind: 'image'; uri: string } | { kind: 'note'; text: string } | { kind: 'song'; uri?: string; title: string };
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
/** A song's disc: the hole through it, and its edges, as parts of its width. */
const DISC_HOLE = 0.1;
const DISC_EDGE = 0.012;
/** Room round a disc's canvas, so nothing at its edge is cut off. */
const DISC_BLEED = 2;
/** A note's card is laid out this wide, then shrunk or grown to its size on the map, so its words wrap the same at any size. */
const NOTE_WIDTH = 220;
/** A note's card, tall as a photo's 4:5. */
const NOTE_ASPECT = 4 / 5;

/**
 * What goes on the map from `posts` (newest first): every photo; with `everything`, a song's cover (a song without one
 * shows its title on a card) and a note's words too.
 */
function itemsOf(posts: Post[], everything: boolean, keep?: (photo: Photo) => boolean): MapItem[] {
  return posts.flatMap((p): MapItem[] => {
    const base = { postId: p.id, day: dayKey(p.createdAt), createdAt: p.createdAt };
    if (p.kind === 'photo')
      return p.photos.flatMap((photo, i): MapItem[] =>
        keep && !keep(photo) ? [] : [{ ...base, key: `${p.id}-${i}`, note: p.note, look: { kind: 'image', uri: photoUri(photo) }, aspect: photo.width / photo.height }],
      );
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
    return [{ ...base, key: p.id, look: { kind: 'note', text: textOf(p) }, aspect: NOTE_ASPECT }];
  });
}
/** A photo on the map: its centre (the map's middle is 0, 0) and size. */
type Placed = MapItem & { x: number; y: number; width: number; height: number };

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
 * Lays the photos out in date order, top to bottom, the newest at the middle
 * and older ones above it. How far down each one sits starts from its
 * date: close to the one before it on the same day, a little further on another
 * day, however long before; days without photos take no room. How far across it sits is random, but kept close to the middle: it aims a
 * little left or right and takes the nearest free spot. When there's no room
 * that close, it moves further up until there is, so a day with more photos
 * takes up more of the map's height. Some photos from the same day pair up,
 * side by side at the same height. Spots are kept free for each photo at its
 * biggest size, and for its date below it, so photos never overlap wherever
 * they're dragged. Every photo gets its own size, breathing room and spot across
 * from its id, so each looks placed by hand.
 */
function scatter(photos: MapItem[], spacing: Spacing = ROOMY_SPACING): Placed[] {
  const placed: (Placed & { room: number })[] = [];
  // Whether the last photo kept a spot free for the next, right across the middle from it.
  let partnerSpot: { x: number; y: number } | null = null;
  photos.forEach((photo, i) => {
    const own = random(hash(photo.key));
    const long = SMALLEST + own() * (LARGEST - SMALLEST);
    const width = photo.aspect >= 1 ? long : long * photo.aspect;
    const height = photo.aspect >= 1 ? long / photo.aspect : long;
    const room = spacing.gap + own() * spacing.roomy;

    const free = (x: number, y: number) =>
      placed.every(
        (q) =>
          Math.abs(x - q.x) >= ((width + q.width) * MIDDLE_SCALE) / 2 + Math.max(room, q.room) ||
          // Each photo's date hangs below it, unscaled.
          Math.abs(y - q.y) >= ((height + q.height) * MIDDLE_SCALE) / 2 + DATE_ROOM + Math.max(room, q.room),
      );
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
    if (!prev) {
      spot = { x: 0, y: 0 };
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

/**
 * Lays the items out in a round cluster: the newest in the middle, each one after in the first free spot along a spiral
 * out from it, so they pack together in a rough circle, older ones further out. Spots are kept free for each at its
 * biggest, and for its date below it, as on the timeline.
 */
function cluster(items: MapItem[], spacing: typeof CLUSTER = CLUSTER): Placed[] {
  const placed: (Placed & { room: number })[] = [];
  let lastK = 0;
  items.forEach((item) => {
    const own = random(hash(item.key));
    const long = SMALLEST + own() * (LARGEST - SMALLEST);
    const width = item.aspect >= 1 ? long : long * item.aspect;
    const height = item.aspect >= 1 ? long / item.aspect : long;
    const room = spacing.gap + own() * spacing.roomy;
    const free = (x: number, y: number) =>
      placed.every(
        (q) =>
          Math.abs(x - q.x) >= ((width + q.width) * spacing.grow) / 2 + Math.max(room, q.room) ||
          Math.abs(y - q.y) >= ((height + q.height) * spacing.grow) / 2 + spacing.dateRoom + Math.max(room, q.room),
      );
    // Each starts its spiral at its own angle, so the cluster doesn't look wound up.
    const turn = own() * Math.PI * 2;
    // Later ones only go further out, so each looks from about where the last one landed, rather than from the middle.
    for (let k = Math.floor(lastK / 2); ; k++) {
      const r = SPIRAL_STEP * Math.sqrt(k);
      const x = r * Math.cos(turn + k * GOLDEN_ANGLE);
      const y = r * Math.sin(turn + k * GOLDEN_ANGLE);
      if (free(x, y)) {
        placed.push({ ...item, x, y, width, height, room });
        lastK = k;
        return;
      }
    }
  });
  return placed;
}

/** How much bigger a photo is drawn, for how far its centre is from the middle of the screen; `grow` is how much bigger at the middle. */
function scaleAt(distance: number, reach: number, grow: number) {
  'worklet';
  return interpolate(distance, [0, reach], [grow, EDGE_SCALE], Extrapolation.CLAMP);
}

/** Where on screen a photo's centre is drawn, how far that is from the middle, and how much it's scaled, zoom included. */
function drawn(photo: Placed, view: Camera, middle: { x: number; y: number }, reach: number) {
  'worklet';
  const x = middle.x + (view.x.value + photo.x) * view.zoom.value;
  const y = middle.y + (view.y.value + photo.y) * view.zoom.value;
  const distance = Math.hypot(x - middle.x, y - middle.y);
  return { x, y, distance, scale: scaleAt(distance, reach, view.grow) * view.zoom.value };
}

/** The point of the map at the middle of the screen (negated, in the map's own units), and how far it's zoomed. */
type Camera = { x: SharedValue<number>; y: SharedValue<number>; zoom: SharedValue<number>; grow: number };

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
      {/* Flush with the photo's left edge; just the date sits tighter, close under it. */}
      <PostCaption text={withCaption ? (photo.note?.trim() ?? '') : ''} time={dateOf(photo.createdAt)} lines={CAPTION_LINES} compact={!withCaption} flush />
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
          // A song's a disc, so its shadow's round, and the hole through it shows what's behind.
          photo.look.kind === 'song' ? { borderRadius: photo.width / 2, backgroundColor: 'transparent' } : null,
        ]}
      >
        {photo.look.kind === 'image' ? (
          <Image source={{ uri: photo.look.uri }} contentFit="cover" allowDownscaling={!sharp} transition={150} style={StyleSheet.absoluteFill} />
        ) : photo.look.kind === 'song' ? (
          <SongDisc uri={photo.look.uri} size={photo.width} />
        ) : (
          <NoteCard text={photo.look.text} width={photo.width} height={photo.height} />
        )}
      </Animated.View>
      {shows !== 'nothing' ? <MapCaption photo={photo} view={view} middle={middle} reach={reach} withCaption={shows === 'caption'} /> : null}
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

/** A note's words on a card the size of a photo, laid out at `NOTE_WIDTH` and shrunk to fit, so they wrap the same at any size. */
function NoteCard({ text, width, height }: { text: string; width: number; height: number }) {
  const { colors, type } = useTheme();
  const scale = width / NOTE_WIDTH;
  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: NOTE_WIDTH,
        height: height / scale,
        padding: 18,
        overflow: 'hidden',
        transformOrigin: 'left top',
        transform: [{ scale }],
      }}
    >
      <RNText style={[type.postCaption, { fontSize: 15, lineHeight: 20, color: colors.onBoard }]}>{text}</RNText>
    </View>
  );
}

/**
 * The scroll bar along the bottom, for where the map is between its oldest
 * photo (left; the top of the map) and newest (right; the bottom), with the date of the photo nearest the
 * middle of the screen above it while it's moving. Hidden while the whole map
 * fits on screen, or a photo's been tapped to look at.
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
  /** The map's up-and-down position with the oldest photo in the middle, and with the newest. */
  ends: { oldest: number; newest: number };
  /** Whether the whole map fits on screen at a zoom, top to bottom, so there's nowhere to move. */
  fits: (zoom: number) => boolean;
  width: number;
  /** As a drag on the bar starts. A worklet. */
  onScrub: () => void;
}) {
  const span = ends.oldest - ends.newest;
  // How far along the line the map is, 0 (oldest) to 1 (newest).
  const along = useDerivedValue(() => (span > 0 ? Math.min(1, Math.max(0, (ends.oldest - view.y.value) / span)) : 1));
  const scrubTo = (at: number) => {
    'worklet';
    cancelAnimation(view.y);
    view.y.set(ends.oldest - at * span);
  };
  // While the bar's being dragged, a tick each time another photo reaches the middle, as the song covers do.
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
  // Not while the photo in the middle is big enough to show its own caption and date.
  const captioned = useDerivedValue(() => withTiming((photos[nearest.value]?.width ?? 0) * view.grow * view.zoom.value >= CAPTION_FROM ? 0 : 1, { duration: 150 }));
  const shown = photos[middlemost] ?? photos[0];

  return (
    <Scrubber
      along={along}
      scrubTo={scrubTo}
      label={shown ? dateOf(shown.createdAt) : ''}
      width={width}
      hidden={hidden}
      labelShows={captioned}
      onBegin={() => {
        'worklet';
        scrubbing.set(true);
        onScrub();
      }}
      onFinalize={() => {
        'worklet';
        scrubbing.set(false);
      }}
    />
  );
}

/** Every photo posted, on the map (see PostMap). */
/** Whether the colour button shows. (Set false to hide them; new photos still have their colours stored.) */
const COLOR_FILTERS = false;

export function PhotoMap({ posts, topInset = 0 }: { posts: Post[]; topInset?: number }) {
  const [hue, setHue] = useState<Hue | null>(null);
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
        topInset={topInset}
        empty={!hue ? 'Loading...' : measuring ? `Looking for ${label}…` : `No ${label} photos yet.`}
      />
      {showFilters ? <ColorFilters hue={hue} onHue={setHue} /> : null}
    </View>
  );
}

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
  const { colors } = useTheme();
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
          <GlassButton icon={<Icon ios="xmark" material="close" size={16} color={colors.onBoard} />} onPress={() => setOpen(false)} accessibilityLabel="Close" />
        ) : (
          <Pressable
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={chosen ? `Colour: ${chosen.label}. Choose another` : 'Show photos by colour'}
            hitSlop={8}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            {chosen ? <Swatch look={chosen} size={COLOR_BUTTON} /> : <ColorWheel size={COLOR_BUTTON} />}
          </Pressable>
        )}
      </View>
    </>
  );
}

/**
 * Every photo in `posts`, scattered down a map that drags up and down (and, zoomed in, sideways too), in
 * date order top to bottom, opening on the newest in the middle. With `everything`, songs' covers and notes' words too. Photos grow as
 * they near the middle of the screen. Pinch to zoom in, or out as far as the
 * whole map; the further in, the more each photo shows beneath it: the date it
 * was posted, then its caption. Tap a photo to zoom in on it, and tap it again or off it to zoom back out. The
 * scroll bar along the bottom moves through it from oldest to newest. `onHold` hears which post was held, if
 * it's given; `empty` is what shows when there's nothing to put on it.
 */
export function PostMap({
  posts,
  everything = false,
  empty,
  onHold,
  scrollBar = true,
  round = false,
  topInset = 0,
  keep,
}: {
  posts: Post[];
  everything?: boolean;
  /** Which photos to show, if not all of them. */
  keep?: (photo: Photo) => boolean;
  /** A round cluster with the newest in the middle (see `cluster`), rather than a timeline top to bottom; `tight` packs it closer. */
  round?: boolean | 'tight';
  empty: string;
  onHold?: (postId: string) => void;
  /** Whether the scroll bar shows along the bottom. */
  scrollBar?: boolean;
  /** How much of the top of the map is under something (a floating header): it runs on under there, but it's centred, and drags, as if it started below it. */
  topInset?: number;
}) {
  const { colors, space } = useTheme();
  const pagerGesture = usePagerGesture();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  // `posts` is newest first.
  // Only some of the photos showing, they're drawn closer together.
  const placed = useMemo(() => {
    const items = itemsOf(posts, everything, keep);
    return round ? cluster(items, round === 'tight' ? TIGHT_CLUSTER : CLUSTER) : scatter(items, keep ? TIGHT_SPACING : ROOMY_SPACING);
  }, [posts, everything, round, keep]);
  const grow = round ? CLUSTER.grow : MIDDLE_SCALE;
  // The edges of every photo at its biggest, in the map's own units.
  const extent = useMemo(() => {
    const half = (p: Placed) => ({ w: (p.width * grow) / 2, h: (p.height * grow) / 2 + DATE_ROOM });
    return {
      left: Math.min(0, ...placed.map((p) => p.x - half(p).w)),
      right: Math.max(0, ...placed.map((p) => p.x + half(p).w)),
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
  const view = { x, y, zoom, grow };

  // How tall the part of the map that's in the clear is, between `topInset` and the scroll bar (which the map runs under), and
  // its middle.
  const span = size ? size.height - insets.bottom - BOTTOM_SPACE - SWIPE_ROOM - SCRUB_ROOM - topInset : 0;
  const middle = size ? { x: size.width / 2, y: topInset + span / 2 } : { x: 0, y: 0 };
  // Photos shrink back to their smallest by about a screen's width from the middle.
  const reach = size ? size.width * 0.8 : 1;
  // Zoomed all the way out, the whole map fits on screen, centred.
  const minZoom = size ? Math.min(1, (size.width - PAD * 2) / (extent.right - extent.left), (span - PAD * 2) / (extent.bottom - extent.top)) : 1;
  const whole = { x: -(extent.left + extent.right) / 2, y: -(extent.top + extent.bottom) / 2 };
  // Whether the whole map fits on screen top to bottom at a zoom, so there's nowhere to move it up or down.
  const fits = (z: number) => {
    'worklet';
    return (extent.bottom - extent.top) * z <= span;
  };
  // The photos at either end, newest at the bottom.
  const newest = placed[0]?.y ?? 0;
  const oldest = placed.at(-1)?.y ?? 0;
  // How far the map can be dragged, at a zoom; it stops dead there. Up and down: until the oldest or newest photo is in the
  // middle of the screen. Sideways: only until the screen's edges reach a little past the leftmost and rightmost photos, so
  // there's never just empty board on screen. Either way, if it all fits, it stays centred.
  const boundsAt = (z: number) => {
    'worklet';
    const leftmost = -extent.right - SIDE_SPACE / z + middle.x / z;
    const rightmost = -extent.left + SIDE_SPACE / z - middle.x / z;
    const centred = (min: number, max: number) => [(min + max) / 2, (min + max) / 2] as [number, number];
    return {
      x: leftmost <= rightmost ? ([leftmost, rightmost] as [number, number]) : centred(leftmost, rightmost),
      y: fits(z)
        ? centred(-extent.bottom, -extent.top)
        : round
          ? // As sideways: until the screen's edges reach a little past the top and bottom of the cluster.
            ([-extent.bottom - SIDE_SPACE / z + span / 2 / z, -extent.top + SIDE_SPACE / z - span / 2 / z] as [number, number])
          : ([-newest, -oldest] as [number, number]),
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

  // A cluster opens on the whole of it across the screen (or as it is, if that's smaller), centred.
  const fitAcross = size ? Math.min(1, Math.max(minZoom, (size.width - PAD * 2) / (extent.right - extent.left))) : 1;
  useEffect(() => {
    if (!round || !size) return;
    zoom.set(fitAcross);
    x.set(whole.x);
    y.set(whole.y);
    // Once, when it's first laid out on screen, and again if its posts change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, size !== null, placed]);

  // Start inside the window, and stay in it when the photos or screen change.
  const [lowestX, highestX] = boundsAt(1).x;
  const [lowestY, highestY] = boundsAt(1).y;
  useEffect(() => {
    x.set((v) => Math.min(highestX, Math.max(lowestX, v)));
    y.set((v) => Math.min(highestY, Math.max(lowestY, v)));
  }, [lowestX, highestX, lowestY, highestY, x, y]);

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
  const dragBegin = () => {
    'worklet';
    // Catch the map mid-glide.
    cancelAnimation(x);
    cancelAnimation(y);
  };
  const dragUpdate = (e: { changeX: number; changeY: number }) => {
    'worklet';
    // Step by step, so a pinch can move the map at the same time; it stops dead at the edges.
    x.set(clampX(x.value + e.changeX / zoom.value, zoom.value));
    if (beforeTap.value && !beforeTap.value.moved) beforeTap.set({ ...beforeTap.value, moved: true });
    y.set(clampY(y.value + e.changeY / zoom.value, zoom.value));
  };
  const dragEnd = (e: { velocityX: number; velocityY: number }) => {
    'worklet';
    const b = boundsAt(zoom.value);
    x.set(withDecay({ velocity: e.velocityX / zoom.value, clamp: b.x }));
    y.set(withDecay({ velocity: e.velocityY / zoom.value, clamp: b.y }));
  };
  // Only up and down: a sideways swipe gives way, and turns the page instead. Sideways, it can't move the map anyway.
  const upAndDown = usePanGesture({
    enabled: !sideways,
    activeOffsetY: [-10, 10],
    failOffsetX: [-10, 10],
    onBegin: dragBegin,
    onUpdate: dragUpdate,
    onDeactivate: dragEnd,
  });
  // Any direction, and sideways drags move the map, not to the next page.
  const anyWay = usePanGesture({
    enabled: sideways,
    block: pagerGesture ?? undefined,
    onBegin: dragBegin,
    onUpdate: dragUpdate,
    onDeactivate: dragEnd,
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
      const fit = Math.min((middle.x * 2 - TAP_MARGIN * 2) / (hit.width * grow), (span - PAD * 2 - BOTTOM_SPACE_BELOW * 2) / (hit.height * grow));
      // `fit` is about there already; the caption's width is the floor for small photos that would otherwise stop short of it.
      const to = Math.min(MAX_ZOOM, Math.max(CAPTION_FROM / (hit.width * grow), fit));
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

  // Holding one hears which post it is (to take it out of a collection, say).
  const hold = useLongPressGesture({
    enabled: onHold !== undefined,
    minDuration: 400,
    onActivate: (e) => {
      'worklet';
      const hit = placed.find((p) => {
        const d = drawn(p, view, middle, reach);
        return Math.abs(e.x - d.x) <= (p.width * d.scale) / 2 && Math.abs(e.y - d.y) <= (p.height * d.scale) / 2;
      });
      if (hit && onHold) runOnJS(onHold)(hit.postId);
    },
  });

  const move = useSimultaneousGestures(upAndDown, anyWay, pinch);
  const gesture = useExclusiveGestures(move, hold, tap);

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
              {placed.map((p) => (
                <MapPhoto key={p.key} photo={p} view={view} middle={middle} reach={reach} />
              ))}
            </View>
          </GestureDetector>
        ) : null}

        {/* Out of the map's reach, so a sideways swipe that starts along the top, below the scroll bar, or (while zoomed in, when
            the map drags sideways too) at either side turns the page. */}
        {size && placed.length > 0 ? (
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

        {/* Around the scroll bar, from its date down, no photos show. */}
        {scrollBar && size && placed.length > 1 ? <ScrubberShade bottom={insets.bottom + BOTTOM_SPACE + SWIPE_ROOM} /> : null}
        {scrollBar && size && placed.length > 1 ? (
          <View style={{ position: 'absolute', left: PAD, right: PAD, bottom: insets.bottom + BOTTOM_SPACE + SWIPE_ROOM }}>
            <ScrubBar view={view} photos={placed} ends={{ oldest: -oldest, newest: -newest }} fits={fits} focused={beforeTap} width={size.width - PAD * 2} onScrub={scrubbed} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
