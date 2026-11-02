import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { createContext, memo, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactElement, type Ref } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View, type ListViewToken, type ViewInstance } from 'react-native';
import { GestureDetector, useNativeGesture, usePinchGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_SPACE, FEED_PAD, GAP, PAD } from '@/components/BoardHeader';
import { dateOf, SCRUB_ROOM, Scrubber } from '@/components/calendar/Scrubber';
import { PageSwipe, usePagerGesture } from '@/components/home/pager';
import { dayKey } from '@/posts/days';
import { textOf, type Post, type SongPost } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import type { PostChoices } from './postActions';
import { COVER_RADIUS, PostCaption, PostMedia, PostView } from './PostView';

/** How many posts sit side by side to start with, and how few or many a pinch can make it. */
const START_COLUMNS = 4;
const FEWEST = 1;
const MOST = 8;
/** Between posts, across and down, two or more to a row. */
const TILE_GAP = 8;
/** One to a row, as the feed always was: room between posts, and more above the first post of each day, so days read as groups. */
const POST_GAP = GAP * 2;
const DAY_GAP = 40;
/** How far above the usual bottom room the scroll bar sits, as on the photo map. */
const SWIPE_ROOM = -8;
/** A row counts as at the top once a little of it shows under the header. */
const VIEWABILITY = { itemVisiblePercentThreshold: 10 };

const GLIDE = { duration: 350, easing: Easing.inOut(Easing.cubic) };

type Frame = { x: number; y: number; width: number; height: number };

/** Zooms in on a post, given where it is on screen. */
const ZoomContext = createContext<(id: string, frame: Frame) => void>(() => {});

/** Measures a tile and zooms in on its post, when it's tapped. */
function useZoomIn(id: string) {
  const zoomIn = useContext(ZoomContext);
  const ref = useRef<ViewInstance>(null);
  const onPress = () => ref.current?.measureInWindow((x, y, width, height) => zoomIn(id, { x, y, width, height }));
  return { ref, onPress };
}

/** How wide a small cover is in the feed. */
const SMALL_COVER = 108;
/** How much of its column a song's cover fills. */
const COVER_SCALE = 0.85;

/**
 * A post two or more to a row: its song's cover, its photos, or a note's words,
 * as in the feed but smaller, and nothing else. Two to a row, its date shows
 * under it too. Tap it to zoom in on it.
 */
const Tile = memo(function Tile({ post, feedWidth, width, withDate }: { post: Post; feedWidth: number; width: number; withDate: boolean }) {
  return (
    <View style={{ width }}>
      {post.kind === 'song' ? <CoverTile post={post} width={width} /> : <ShrunkPost post={post} feedWidth={feedWidth} width={width} />}
      {/* The date at its own size, however small the post, as on the photo map. */}
      {withDate ? <PostCaption text="" time={dateOf(post.createdAt)} compact flush /> : null}
    </View>
  );
});

/** A song is just its album cover, a little narrower than the column and centred in it. */
function CoverTile({ post, width }: { post: Extract<Post, SongPost>; width: number }) {
  const { colors } = useTheme();
  const { ref, onPress } = useZoomIn(post.id);
  const size = width * COVER_SCALE;
  return (
    <View style={{ width, alignItems: 'center' }}>
      <Pressable
        ref={ref}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${post.song.title}, from ${dateOf(post.createdAt)}`}
        style={({ pressed }) => ({
          width: size,
          height: size,
          // As round as a small cover in the feed, for its size.
          borderRadius: Math.min(COVER_RADIUS, (COVER_RADIUS * size) / SMALL_COVER),
          borderCurve: 'continuous',
          overflow: 'hidden',
          backgroundColor: colors.widgetFill,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        {post.song.artworkUrl ? <Image source={{ uri: post.song.artworkUrl }} contentFit="cover" transition={150} style={StyleSheet.absoluteFill} /> : null}
      </Pressable>
    </View>
  );
}

/** Posts' heights in the feed, by post, version and width. */
const measured = new Map<string, number>();

/** Photos, or a note's words, drawn at the feed's width and shrunk to the column, so they're the same, only smaller. */
function ShrunkPost({ post, feedWidth, width }: { post: Post; feedWidth: number; width: number }) {
  const { ref, onPress } = useZoomIn(post.id);
  const scale = width / feedWidth;
  // Its height in the feed, measured once drawn; it takes up that, shrunk. Remembered, so it doesn't flicker when a zoom moves it to another row.
  const measuredAs = `${post.id}:${post.updatedAt}:${feedWidth}`;
  const [height, setHeight] = useState(() => measured.get(measuredAs) ?? 0);
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Post from ${dateOf(post.createdAt)}`}
      // Its own slot: nothing it draws spills onto its neighbours.
      style={({ pressed }) => ({
        width,
        height: height * scale,
        overflow: 'hidden',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {/* Drawn at the feed's width, out of the row's layout, then shrunk. Scaling happens around the middle, so it's moved back by
          what that took off each side, which puts its top-left corner at the slot's. Taps go to the tile, not to the photos' swiping. */}
      <View
        pointerEvents="none"
        onLayout={(e) => {
          measured.set(measuredAs, e.nativeEvent.layout.height);
          setHeight(e.nativeEvent.layout.height);
        }}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: feedWidth,
          transform: [{ translateX: (-feedWidth * (1 - scale)) / 2 }, { translateY: (-height * (1 - scale)) / 2 }, { scale }],
        }}
      >
        {/* A note is only its words; photos show without their caption. Its built-in room above is for something over it, so it's left out. */}
        {post.kind === 'note' ? <PostCaption text={textOf(post)} muted compact flush /> : <PostMedia post={post} width={feedWidth} />}
      </View>
    </Pressable>
  );
}

/** Posts split into rows of as many as fit across; `firstOfDay` when its first post is a day's first. */
type Row = { key: string; posts: Post[]; firstOfDay: boolean };

/** How many posts across come closest to a size. */
function fitting(feedWidth: number, size: number) {
  'worklet';
  return Math.min(MOST, Math.max(FEWEST, Math.round((feedWidth + TILE_GAP) / (size + TILE_GAP))));
}
/** How wide posts are when `n` fill a row exactly. */
const sizeFor = (feedWidth: number, n: number) => (feedWidth - TILE_GAP * (n - 1)) / n;

/** What the page around the grid can ask of it. */
export type PostGridHandle = {
  /** Scrolls to the newest post, at the bottom. `later`: once the posts next change, for one just posted. */
  scrollToNewest: (later?: boolean) => void;
};

/**
 * Every post, in rows: the oldest at the top, the newest at the bottom, where
 * it opens. Pinch to zoom: rows hold fewer, bigger posts or more, smaller ones,
 * always filling the row edge to edge, so the margins never change and posts
 * wrap onto more or fewer rows. One to a row, it's the feed: whole posts, with
 * their captions, times and menus. Two to a row, each post shows its date
 * under it; more, only the posts. Then a tap zooms in on a post, as on the
 * photo map, and a tap anywhere zooms back out. The scroll bar along the
 * bottom moves through it, oldest to newest.
 *
 * `topInset` is the room for the header over it. `onTopDay` hears the day of
 * the post at the top; `focus` scrolls to a day (from the calendar), or the
 * nearest day before it with posts.
 */
export function PostGrid({
  posts,
  choicesFor,
  topInset,
  focus,
  onTopDay,
  empty,
  ref,
}: {
  posts: Post[];
  choicesFor: (post: Post) => PostChoices;
  topInset: number;
  focus: { day: string; n: number } | null;
  onTopDay: (day: string) => void;
  empty: ReactElement;
  ref?: Ref<PostGridHandle>;
}) {
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const feedWidth = screenWidth - FEED_PAD * 2;
  const smallest = sizeFor(feedWidth, MOST);
  const largest = sizeFor(feedWidth, FEWEST);
  // How many posts across; they're as wide as fills the row exactly.
  const [columns, setColumns] = useState(START_COLUMNS);
  const shownSize = sizeFor(feedWidth, columns);

  // `posts` is newest first.
  const oldestFirst = useMemo(() => [...posts].reverse(), [posts]);
  const rows = useMemo(() => {
    const out: Row[] = [];
    for (let i = 0; i < oldestFirst.length; i += columns) {
      const row = oldestFirst.slice(i, i + columns);
      out.push({ key: row[0].id, posts: row, firstOfDay: i === 0 || dayKey(oldestFirst[i - 1].createdAt) !== dayKey(row[0].createdAt) });
    }
    return out;
  }, [oldestFirst, columns]);

  // How far down it's scrolled, and how far it can go.
  const list = useAnimatedRef<Animated.FlatList<Row>>();
  const offset = useSharedValue(0);
  const room = useSharedValue(0);
  const contentHeight = useRef(0);
  const viewHeight = useRef(0);
  const updateRoom = () => room.set(Math.max(0, contentHeight.current - viewHeight.current));
  const onScroll = useAnimatedScrollHandler((e) => {
    offset.set(e.contentOffset.y);
  });

  // 0 at the oldest post, 1 at the newest.
  const along = useDerivedValue(() => (room.value > 0 ? Math.min(1, Math.max(0, offset.value / room.value)) : 1));
  const scrubTo = (at: number) => {
    'worklet';
    scrollTo(list, 0, at * room.value, false);
  };

  // Scrolls to a row; it keeps trying if the row's not been drawn yet, as posts are different heights.
  const lastJump = useRef<{ index: number; viewPosition?: number; viewOffset?: number } | null>(null);
  const jumpTo = (to: { index: number; viewPosition?: number; viewOffset?: number }) => {
    lastJump.current = to;
    list.current?.scrollToIndex({ ...to, animated: false });
  };

  // Where to be once it's laid out again: the newest at first; while pinching, the same point in time as before (a fraction of
  // the way down); or, after zooming in or out of a tapped post, that post's row in the middle of the screen.
  const goTo = useRef<number | { row: number } | null>(1);
  const settle = () => {
    const to = goTo.current;
    if (to === null || room.get() <= 0) return;
    goTo.current = null;
    if (typeof to === 'number') list.current?.scrollToOffset({ offset: to * room.get(), animated: false });
    else jumpTo({ index: to.row, viewPosition: 0.5 });
  };

  useImperativeHandle(ref, () => ({
    scrollToNewest: (later) => {
      if (later) goTo.current = 1;
      else list.current?.scrollToEnd({ animated: true });
    },
  }));

  // Each ask scrolls once, not again whenever the posts reload (say, after posting): to the row with the first post of that day,
  // or of the nearest day before it with posts.
  const focused = useRef(0);
  useEffect(() => {
    if (!focus || focus.n === focused.current) return;
    focused.current = focus.n;
    let first = -1;
    oldestFirst.forEach((p, i) => {
      const day = dayKey(p.createdAt);
      if (day <= focus.day && (first < 0 || day !== dayKey(oldestFirst[first].createdAt))) first = i;
    });
    if (first < 0) first = 0;
    goTo.current = null;
    jumpTo({ index: Math.floor(first / columns), viewOffset: topInset });
    // jumpTo is remade each render, but only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, oldestFirst, columns, topInset]);

  // Tapping a post (two or more to a row) zooms in on it: the whole grid glides, growing around its middle, until the post is in
  // the middle of the screen at its one-to-a-row size; then it's laid out one to a row for real, so it's sharp and whole, with
  // its caption, centred on that post. A tap anywhere then goes back to the rows it came from, centred on the same post.
  const grid = useAnimatedRef<View>();
  const zoom = useSharedValue(1);
  const shiftX = useSharedValue(0);
  const shiftY = useSharedValue(0);
  // Gliding in; then which post was tapped, and how many were to a row before.
  const [gliding, setGliding] = useState(false);
  const [tapped, setTapped] = useState<{ id: string; columns: number } | null>(null);
  const indexOf = (id: string) =>
    Math.max(
      0,
      oldestFirst.findIndex((p) => p.id === id),
    );
  const arrive = (id: string, from: number) => {
    goTo.current = { row: indexOf(id) };
    setColumns(1);
    setTapped({ id, columns: from });
    setGliding(false);
    // The real layout takes over from the glide.
    zoom.set(1);
    shiftX.set(0);
    shiftY.set(0);
  };
  const zoomIn = (id: string, tile: Frame) => {
    grid.current?.measureInWindow((gx, gy, gw, gh) => {
      // As big as it is with one post to a row.
      const to = feedWidth / shownSize;
      // The tile's middle, from the grid's; growing around the grid's middle moves it this much further out, so it's moved back.
      const dx = tile.x - gx + tile.width / 2 - gw / 2;
      const dy = tile.y - gy + tile.height / 2 - gh / 2;
      const from = columns;
      setGliding(true);
      zoom.set(
        withTiming(to, GLIDE, (done) => {
          if (done) runOnJS(arrive)(id, from);
        }),
      );
      shiftX.set(withTiming(-dx * to, GLIDE));
      shiftY.set(withTiming(-dy * to, GLIDE));
    });
  };
  // Tiles are memoised, so they get one function that always calls the latest.
  const zoomInRef = useRef(zoomIn);
  useEffect(() => {
    zoomInRef.current = zoomIn;
  });
  const zoomInStable = useCallback((id: string, tile: Frame) => zoomInRef.current(id, tile), []);
  const zoomOut = () => {
    if (!tapped) return;
    goTo.current = { row: Math.floor(indexOf(tapped.id) / tapped.columns) };
    setColumns(tapped.columns);
    setTapped(null);
  };
  // After a tap zoomed in, a tap anywhere goes back. A gesture on the whole page, so it gets the tap whatever's drawn there; the
  // posts meanwhile don't take taps (their song links, their menus), though the list still scrolls.
  const tapOut = useTapGesture({
    enabled: tapped !== null,
    onDeactivate: (e) => {
      'worklet';
      if (!e.canceled) runOnJS(zoomOut)();
    },
  });
  const gridStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shiftX.value }, { translateY: shiftY.value }, { scale: zoom.value }],
  }));
  // The scroll bar steps aside while zoomed in, as on the photo map.
  const hidden = useDerivedValue(() => room.value <= 0 || zoom.value > 1.01);

  // Pinching out makes posts bigger, in smaller: the pinch picks the size, and rows hold as many as come closest to it.
  // A tick each time a row gains or loses a post.
  const startSize = useSharedValue(shownSize);
  const pinchedSize = useSharedValue(shownSize);
  // A pinch after a tap zoomed in is the person's own zoom, so a tap no longer goes back.
  const resize = useCallback((next: number, at: number) => {
    goTo.current = at;
    setColumns(next);
    setTapped(null);
    void Haptics.selectionAsync();
  }, []);
  // The list's own scrolling, so the pinch can run alongside it; and the pages' swiping, which the pinch holds off.
  const scroll = useNativeGesture({ disableReanimated: true });
  const pagerGesture = usePagerGesture();
  const pinch = usePinchGesture({
    enabled: !gliding,
    simultaneousWith: scroll,
    block: pagerGesture ?? undefined,
    onBegin: () => {
      'worklet';
      startSize.set(pinchedSize.value);
    },
    onUpdate: (e) => {
      'worklet';
      const next = Math.min(largest, Math.max(smallest, startSize.value * e.scale));
      const before = fitting(feedWidth, pinchedSize.value);
      pinchedSize.set(next);
      // Only redrawn when the number across changes.
      const across = fitting(feedWidth, next);
      if (across !== before) runOnJS(resize)(across, along.value);
    },
  });

  // The day of the post at the top, for the header; above the scroll bar, the date of the posts in the middle of the screen.
  const [middleDate, setMiddleDate] = useState('');
  const onViewable = useCallback(
    ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
      const shown = viewableItems.filter((v) => v.isViewable).map((v) => v.item as Row);
      if (shown[0]) onTopDay(dayKey(shown[0].posts[0].createdAt));
      const middle = shown[Math.floor(shown.length / 2)];
      if (middle) setMiddleDate(dateOf(middle.posts[0].createdAt));
    },
    [onTopDay],
  );
  // FlatList doesn't allow its viewability callback to change, so it goes through a ref.
  const onViewableRef = useRef(onViewable);
  useEffect(() => {
    onViewableRef.current = onViewable;
  }, [onViewable]);
  const onViewableStable = useCallback((info: { viewableItems: ListViewToken[] }) => onViewableRef.current(info), []);

  const scrubberBottom = insets.bottom + BOTTOM_SPACE + SWIPE_ROOM;
  const one = columns === 1;

  if (posts.length === 0) return empty;

  return (
    <GestureDetector gesture={tapOut}>
      <View style={{ flex: 1 }} collapsable={false}>
        <ZoomContext.Provider value={zoomInStable}>
          {/* The pinch goes on a plain view around the list, which gesture handler can attach to. */}
          <GestureDetector gesture={pinch}>
            {/* Nothing takes touches mid-glide. */}
            <Animated.View ref={grid} pointerEvents={gliding ? 'none' : 'auto'} style={[{ flex: 1 }, gridStyle]} collapsable={false}>
              <GestureDetector gesture={scroll}>
                <Animated.FlatList
                  scrollEnabled={!gliding}
                  ref={list}
                  data={rows}
                  keyExtractor={(r) => r.key}
                  renderItem={({ item, index }) =>
                    one ? (
                      <View pointerEvents={tapped ? 'none' : 'auto'} style={{ paddingTop: index === 0 ? 0 : item.firstOfDay ? DAY_GAP : POST_GAP }}>
                        <PostView post={item.posts[0]} width={feedWidth} choices={choicesFor(item.posts[0])} />
                      </View>
                    ) : (
                      // Posts in a row line up through their middles; a short last row starts at the left, under the rest.
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: TILE_GAP, paddingTop: index === 0 ? 0 : TILE_GAP }}>
                        {item.posts.map((p) => (
                          <Tile key={p.id} post={p} feedWidth={feedWidth} width={shownSize} withDate={columns === 2} />
                        ))}
                      </View>
                    )
                  }
                  contentContainerStyle={{ paddingHorizontal: FEED_PAD, paddingTop: topInset, paddingBottom: scrubberBottom + SCRUB_ROOM }}
                  onScroll={onScroll}
                  scrollEventThrottle={16}
                  showsVerticalScrollIndicator={false}
                  onLayout={(e) => {
                    viewHeight.current = e.nativeEvent.layout.height;
                    updateRoom();
                    settle();
                  }}
                  onContentSizeChange={(_, h) => {
                    contentHeight.current = h;
                    updateRoom();
                    settle();
                  }}
                  onViewableItemsChanged={onViewableStable}
                  viewabilityConfig={VIEWABILITY}
                  // Posts are different heights, so a jump from the calendar lands roughly, then exactly.
                  onScrollToIndexFailed={({ index, averageItemLength }) => {
                    list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
                    const again = lastJump.current?.index === index ? lastJump.current : { index };
                    setTimeout(() => list.current?.scrollToIndex({ ...again, animated: false }), 100);
                  }}
                  initialNumToRender={8}
                  // Photo posts are heavy, so only a few screens' worth are kept drawn.
                  windowSize={7}
                  style={{ flex: 1 }}
                />
              </GestureDetector>
            </Animated.View>
          </GestureDetector>
        </ZoomContext.Provider>

        {/* Below the scroll bar, a sideways swipe turns the page, as on the photo map. (The + button sits over it, and still takes taps.) */}
        <PageSwipe style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: scrubberBottom }} />

        {posts.length > 1 ? (
          <View style={{ position: 'absolute', left: PAD, right: PAD, bottom: scrubberBottom }}>
            <Scrubber along={along} scrubTo={scrubTo} label={middleDate} width={screenWidth - PAD * 2} hidden={hidden} />
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}
