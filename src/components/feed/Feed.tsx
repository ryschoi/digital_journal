import { BlurTargetView } from 'expo-blur';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, StyleSheet, Text as RNText, useWindowDimensions, View, type LayoutChangeEvent, type ListViewToken, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoardHeader, BOTTOM_SPACE, clearMiddleOf, FEED_PAD, GAP, PAD, useFloatingHeaderHeight } from '@/components/BoardHeader';
import { alongPosts, BAR_BOTTOM, BAR_DROP, EdgeScrollBar, postMarks, scrolledFor } from '@/components/ScrollBar';
import { dateOf } from '@/components/calendar/Scrubber';
import { Text } from '@/components/ui';
import { dayKey, parseDayKey } from '@/posts/days';
import type { Collection, Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { LoadingMore } from './LoadingMore';
import { NewPost } from './NewPost';
import { PinchBackContext, usePhotoZoom } from './PhotoZoom';
import { PostView } from './PostView';
import { usePostActions } from './usePostActions';

/** Extra room above the first post of each day, so days read as groups. */
const DAY_GAP = 40;
/** A post counts as at the top once a little of it shows under the header. */
const VIEWABILITY = { itemVisiblePercentThreshold: 10 };

/** Where the feed's asked to scroll to: a post, if it's given and still there, otherwise a day. `n` counts asks, so asking for the same place again scrolls again. */
/**
 * Where the feed opens: on a day, or on a post (`postId`). With `centered`, the post is in the middle of what's clear of the
 * header and the bottom, rather than at the top under the header, and where its photo ends up is told (see `onFocusPhoto`);
 * `photo` is which of its photos shows.
 */
export type FeedFocus = { day: string; postId?: string; centered?: boolean; photo?: number; n: number };
/** Where a photo is on screen, from the top left of the feed. */
export type PhotoRect = { x: number; y: number; width: number; height: number };

/**
 * A post being brought on or taken off around its photos (opening it from the map, or going back to it there), and how
 * much of everything else shows meanwhile, 0 to 1: the posts above and below, what's around its photos, and the scroll bar and +.
 */
export type FeedStage = { postId: string; rest: SharedValue<number> };
/** How far the posts above and below travel as they fade in: down into place above, up into place below. */
const ROW_DRIFT = 12;

/** One post in the list: above (-1) or below (1) one being brought on (see FeedStage), it fades and drifts with `rest`. */
function StagedRow({ rest, side, children }: { rest?: SharedValue<number>; side: number; children: ReactNode }) {
  // Always set, fully shown when it's not being brought on or taken off: an animated style that stops setting something
  // leaves it as it last was, so a post faded away going back to the map would stay hidden, and open as a blank space.
  const style = useAnimatedStyle(() => {
    const shown = rest && side !== 0 ? rest.value : 1;
    return { opacity: shown, transform: [{ translateY: side * (1 - shown) * ROW_DRIFT }] };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** How many frames at most the focused post's photo is looked for once it's scrolled to (it's looked for every frame). */
const FIND_TRIES = 240;
/** If the post still isn't drawn after this many frames, it's jumped to again (more of what's above it is known by then). */
const JUMP_AGAIN_EVERY = 8;

type Row = { post: Post; day: string; firstOfDay: boolean };
/** The room above a row's post: more above the first of a day, so days read as groups; none above the first. */
const roomAboveOf = (rows: Row[], i: number) => (i === 0 ? 0 : rows[i].firstOfDay ? DAY_GAP : GAP * 2);

/** How long a post stays nearest the middle before `onCentred` hears of it. */
const CENTRED_AFTER_MS = 300;

/** Paged (see Feed's `paged`): how much a post above or below the one in the middle shows, once it's this far from it. */
const UNFOCUSED = 0.4;
const UNFOCUSED_FROM = 320;
/** Paged, the most room between one post's dot on the scroll bar and the next. */
const PAGED_DOT_SPACING = 14;

/** One post in a paged feed: fully shown in the middle, less so the further its middle is from there. */
function FocusRow({
  id,
  middleOf,
  scrollY,
  clearMiddle,
  children,
}: {
  id: string;
  middleOf: SharedValue<Record<string, number>>;
  scrollY: SharedValue<number>;
  clearMiddle: number;
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const m = middleOf.value[id];
    if (m === undefined) return { opacity: 1 };
    const away = Math.min(1, Math.abs(m - scrollY.value - clearMiddle) / UNFOCUSED_FROM);
    return { opacity: 1 - (1 - UNFOCUSED) * away };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}
/** What the list hands each row's wrapper (its `CellRendererComponent`); React Native doesn't export the type itself. */
type CellProps = { item: Row; onLayout?: (event: LayoutChangeEvent) => void; style: StyleProp<ViewStyle> | undefined; children: ReactNode };

/**
 * Your posts, newest first, one after another. The header shows the day of
 * the post at the top, and the posts scroll under it. "+" fans out what you
 * can post; a post's ⋮ (or holding it) opens its menu. `focus` scrolls to a post (`postId`, one tapped on the map), or
 * to a day (from the calendar), or the nearest day before it with posts. With `topInset`, it's under another header that tall (the
 * Posts page's), so it has none of its own.
 */
export const Feed = memo(function Feed({
  posts,
  collections,
  focus,
  topInset,
  onFocusPhoto,
  onTapPost,
  stage,
  newPost = true,
  loadingMore = false,
  waiting = 0,
  paged = false,
  onCentred,
}: {
  /**
   * One post at a time (a collection's feed): each comes to rest in the middle, a swipe goes on to just the next one, and
   * the ones above and below show less. Tapping one of those brings it to the middle, rather than being heard.
   */
  paged?: boolean;
  /** Paged: hears which post is nearest the middle, once it's stayed there a moment (not as it passes), or null with none. */
  onCentred?: (postId: string | null) => void;
  posts: Post[];
  collections: Collection[];
  focus: FeedFocus | null;
  topInset?: number;
  /** Where a `centered` post's (first) photo ended up, once it's stopped moving (or the post itself, if it has no photos). */
  onFocusPhoto?: (rect: PhotoRect) => void;
  /** Hears a tap on a post, with where the photo showing is, and which of its photos it is, if it has any. */
  onTapPost?: (postId: string, photo: PhotoRect | null, page: number) => void;
  /** A post being brought on or taken off around its photos (see FeedStage). */
  stage?: FeedStage | null;
  /** Whether it has its + for posting (not in a collection, which adds posts from its header instead). */
  newPost?: boolean;
  /** Whether older posts are still being read (on opening); it says so after the last one. */
  loadingMore?: boolean;
  /** How many more are still being read meanwhile, for the scroll bar to have dots for them already. */
  waiting?: number;
}) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const ownHeaderHeight = useFloatingHeaderHeight();
  const headerHeight = topInset ?? ownHeaderHeight;
  // What the header blurs on Android.
  const blurTarget = useRef<ViewInstance>(null);
  const list = useRef<FlatList<Row>>(null);

  // Not scrolled while a photo's pinched to zoom.
  const zooming = usePhotoZoom()?.active ?? false;
  // A new post goes to the top.
  const { choicesFor, sheets, draft, setDraft, startBatch } = usePostActions({
    posts,
    collections,
    onSaved: (isNew) => {
      if (isNew) list.current?.scrollToOffset({ offset: 0, animated: true });
    },
  });

  const rows = useMemo<Row[]>(
    () =>
      posts.map((post, i) => {
        const day = dayKey(post.createdAt);
        return { post, day, firstOfDay: i === 0 || dayKey(posts[i - 1].createdAt) !== day };
      }),
    [posts],
  );

  // The day of the post at the top, for the header.
  const [topDay, setTopDay] = useState<string | null>(null);
  // FlatList doesn't allow this to change, so it depends on nothing.
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const first = viewableItems.find((v) => v.isViewable)?.item as Row | undefined;
    if (first) setTopDay(first.day);
  }, []);
  const shownDay = topDay ?? rows[0]?.day ?? dayKey();
  // For the scroll bar: how far down it is, and how tall it and its posts are.
  const scrollY = useSharedValue(0);
  const [viewHeight, setViewHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  // The furthest it can scroll, for the centring below (which runs a frame at a time, after the state it saw).
  const maxScroll = useRef(0);
  useEffect(() => {
    maxScroll.current = Math.max(0, contentHeight - viewHeight);
  }, [contentHeight, viewHeight]);
  // Where each post's row starts down the list, and how tall it is, as it's laid out: for its dot on the scroll bar, and
  // (paged) where it's centred. Gathered a frame at a time.
  const laidOut = useRef(new Map<string, { y: number; h: number }>());
  const [rowLayouts, setRowLayouts] = useState<ReadonlyMap<string, { y: number; h: number }>>(new Map());
  const rowTops = useMemo(() => new Map([...rowLayouts].map(([id, l]) => [id, l.y])), [rowLayouts]);
  const gathering = useRef<number | null>(null);
  useEffect(() => () => cancelAnimationFrame(gathering.current ?? 0), []);
  const noteRowTop = useCallback((id: string, y: number, h: number) => {
    const was = laidOut.current.get(id);
    if (was && was.y === y && was.h === h) return;
    laidOut.current.set(id, { y, h });
    gathering.current ??= requestAnimationFrame(() => {
      gathering.current = null;
      setRowLayouts(new Map(laidOut.current));
    });
  }, []);
  // Each row as the list lays it out, telling where it is. The same component every time, or the rows would be rebuilt.
  const Cell = useCallback(
    ({ item, onLayout, style, children }: CellProps) => (
      <View
        style={style}
        onLayout={(e) => {
          onLayout?.(e);
          noteRowTop(item.post.id, e.nativeEvent.layout.y, e.nativeEvent.layout.height);
        }}
      >
        {children}
      </View>
    ),
    [noteRowTop],
  );
  // A dot on the scroll bar for every post, where it's scrolled to to be at the top (under the header), as on the map. Ones
  // not laid out yet are guessed from how tall the rest are on average, until they are.
  // The scroll bar by post, as the map's is: a dot for every post, evenly down it, and where it is is which post's at the
  // top. Each post's place is how far the feed's scrolled for it to be at the top, under the header (guessed from how tall
  // the rest are on average, for ones not laid out yet). The last few can't be scrolled that far, so they share the last
  // stretch, evenly, down to the end.
  const range = contentHeight - viewHeight;
  const scrollMarks = useMemo(() => (range > 0 && rows.length > 1 ? postMarks(rows.length) : undefined), [range, rows.length]);

  // Paged (a collection's feed), one post at a time: each comes to rest in the middle of what's clear of the header and
  // the bottom, and a swipe goes on to the next one, however hard it is; the ones above and below show less.
  const clearMiddle = clearMiddleOf(headerHeight, viewHeight, insets.bottom);
  // Where a post's middle is down the list, laid out (its row's room above it left out).
  const middles = useMemo(
    () =>
      rows.map((r, i) => {
        const l = rowLayouts.get(r.post.id);
        const above = roomAboveOf(rows, i);
        return l ? l.y + above + (l.h - above) / 2 : null;
      }),
    [rows, rowLayouts],
  );
  // How far it's scrolled for each to be in the middle, or as near as the feed's ends allow: there's no extra room above the
  // first post or below the last for them to come all the way to the middle.
  const snaps = useMemo(
    () => middles.map((m) => (m === null ? null : Math.min(Math.max(0, m - clearMiddle), Math.max(0, range)))),
    [middles, clearMiddle, range],
  );
  const snapOffsets = useMemo(
    () => (paged ? [...new Set(snaps.filter((s): s is number => s !== null))].sort((a, b) => a - b) : undefined),
    [paged, snaps],
  );
  // For each post's dimming as it scrolls, its middle, by post.
  const middleOf = useSharedValue<Record<string, number>>({});
  useEffect(() => {
    if (!paged) return;
    const all: Record<string, number> = {};
    rows.forEach((r, i) => {
      const m = middles[i];
      if (m !== null) all[r.post.id] = m;
    });
    middleOf.set(all);
  }, [paged, rows, middles, middleOf]);
  // The post nearest the middle now (paged), to tell a tap on it from one on a post above or below.
  const nearestIndex = () => {
    let best = -1;
    snaps.forEach((s, i) => {
      if (s !== null && (best < 0 || Math.abs(s - scrollY.value) < Math.abs((snaps[best] ?? 0) - scrollY.value))) best = i;
    });
    return best;
  };

  // Which post is nearest the middle, told once it's stayed there a moment so a swipe past several doesn't tell each.
  const centredTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(centredTimer.current), []);
  const tellCentred = useCallback(
    (index: number) => {
      clearTimeout(centredTimer.current);
      centredTimer.current = setTimeout(() => onCentred?.(rows[index]?.post.id ?? null), CENTRED_AFTER_MS);
    },
    [onCentred, rows],
  );
  useAnimatedReaction(
    () => {
      if (!paged || !onCentred) return -1;
      let best = -1;
      for (let i = 0; i < snaps.length; i++) {
        const s = snaps[i];
        if (s !== null && (best < 0 || Math.abs(s - scrollY.value) < Math.abs((snaps[best] ?? 0) - scrollY.value))) best = i;
      }
      return best;
    },
    (now, before) => {
      if (now !== before && now >= 0) runOnJS(tellCentred)(now);
    },
  );

  const targets = useMemo(() => {
    // Paged, a post's dot is where it's in the middle.
    if (paged && scrollMarks) {
      const raw: number[] = [];
      snaps.forEach((s, i) => raw.push(Math.max(i === 0 ? 0 : raw[i - 1], Math.min(range, s ?? raw[i - 1] ?? 0))));
      return raw;
    }
    if (!scrollMarks) return [];
    const average = Math.max(1, (contentHeight - headerHeight - insets.bottom - BOTTOM_SPACE - space[5]) / rows.length);
    // Never back from one post to the next, so the bar only ever moves one way.
    const raw: number[] = [];
    rows.forEach((r, i) => {
      const top = (rowTops.get(r.post.id) ?? headerHeight + i * average) - headerHeight;
      raw.push(i === 0 ? Math.max(0, top) : Math.max(raw[i - 1], top));
    });
    const unreachable = raw.findIndex((t) => t >= range);
    if (unreachable < 0) return raw;
    const from = unreachable === 0 ? 0 : raw[unreachable - 1];
    const tail = raw.length - unreachable;
    return raw.map((t, i) => (i < unreachable ? t : from + ((range - from) * (i - unreachable + 1)) / tail));
  }, [paged, snaps, scrollMarks, rows, rowTops, contentHeight, range, headerHeight, insets.bottom, space]);
  const along = useDerivedValue(() => alongPosts(targets, scrollY.value));
  const scrollToOffset = (offset: number) => list.current?.scrollToOffset({ offset, animated: false });
  const date = parseDayKey(shownDay);
  const thisYear = date.getFullYear() === new Date().getFullYear();

  // Each ask scrolls once, not again whenever the posts reload (say, after posting).
  const focused = useRef(0);
  const lastJump = useRef<{ index: number; viewOffset: number; viewPosition: number } | null>(null);
  const root = useRef<ViewInstance>(null);
  const focusPhoto = useRef<ViewInstance>(null);
  const focusRow = useRef<ViewInstance>(null);
  // Which posts' photos are drawn on screen right now (`postId-page`): a post opened from the map is only shown once its
  // photo is, or there'd be a hole where it goes until it's decoded.
  const drawnPhotos = useRef(new Set<string>());
  const photoShown = useCallback((key: string, shown: boolean) => {
    if (shown) drawnPhotos.current.add(key);
    else drawnPhotos.current.delete(key);
  }, []);
  const centering = useRef(false);
  const centeredId = focus?.centered ? focus.postId : undefined;
  // Looking for it isn't stopped by the posts reloading meanwhile, only by another ask or the feed going.
  const finding = useRef<number | undefined>(undefined);
  useEffect(() => () => cancelAnimationFrame(finding.current ?? 0), []);
  useEffect(() => {
    if (!focus || focus.n === focused.current) return;
    // Centring needs to know how tall it is.
    if ((focus.centered || paged) && viewHeight === 0) return;
    focused.current = focus.n;
    const ofPost = focus.postId ? rows.findIndex((r) => r.post.id === focus.postId) : -1;
    const index = ofPost >= 0 ? ofPost : rows.findIndex((r) => r.day <= focus.day);
    if (index < 0) return;
    // Centred: a row's middle goes half way down plus `viewOffset`, and the post is below the row's room above it.
    const row = rows[index];
    const roomAbove = roomAboveOf(rows, index);
    centering.current = focus.centered === true;
    // Paged, it always lands with a post in the middle, as it rests there.
    lastJump.current =
      focus.centered || paged
        ? { index, viewPosition: 0.5, viewOffset: clearMiddle - viewHeight / 2 - roomAbove / 2 }
        : { index, viewPosition: 0, viewOffset: headerHeight + space[3] };
    const jump = lastJump.current;
    list.current?.scrollToIndex({ ...jump, animated: false });
    if (!focus.centered) return;
    // Then where it really landed: a post far down lands only roughly at first, as the heights of those above it aren't
    // known until they're drawn. Once it's held still for a frame it's moved to exactly the middle (or as near as the
    // feed's ends allow), and once it's held still there, where its photo is is told.
    cancelAnimationFrame(finding.current ?? 0);
    let tries = 0;
    let missing = 0;
    let corrected = false;
    let before: number | null = null;
    const again = () => void (finding.current = requestAnimationFrame(look));
    const look = () => {
      if (++tries > FIND_TRIES) return;
      // A song or a note has no photo: where the post itself is is told instead.
      const hasPhoto = row.post.kind === 'photo';
      const photo = hasPhoto ? focusPhoto.current : focusRow.current;
      const post = focusRow.current;
      const feed = root.current;
      if (!photo || !post || !feed) {
        if (++missing % JUMP_AGAIN_EVERY === 0) list.current?.scrollToIndex({ ...jump, animated: false });
        return again();
      }
      feed.measureInWindow((feedX, feedY) =>
        post.measureInWindow((_, postY, __, postHeight) => {
          const top = postY - feedY;
          const still = before !== null && Math.abs(before - top) < 0.5;
          before = top;
          if (!still) return again();
          // Where it should be, kept within the feed's ends (a jump to the first or last post can overshoot them).
          const to = Math.min(Math.max(0, scrollY.value + top + roomAbove + (postHeight - roomAbove) / 2 - clearMiddle), maxScroll.current);
          if (!corrected && Math.abs(to - scrollY.value) > 0.5) {
            corrected = true;
            before = null;
            list.current?.scrollToOffset({ offset: to, animated: false });
            return again();
          }
          // Only once its photo's drawn.
          if (hasPhoto && !drawnPhotos.current.has(`${row.post.id}-${focus.photo ?? 0}`)) return again();
          photo.measureInWindow((x, y, width, height) =>
            onFocusPhoto?.({ x: x - feedX, y: y - feedY, width, height }),
          );
        }),
      );
    };
    again();
    // `onFocusPhoto` is only heard, not a reason to look again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, rows, headerHeight, viewHeight, insets.bottom, paged]);

  const tapPost = (postId: string, photo: ViewInstance | null, page: number) => {
    if (!onTapPost) return;
    const feed = root.current;
    if (!photo || !feed) return onTapPost(postId, null, page);
    feed.measureInWindow((feedX, feedY) =>
      photo.measureInWindow((x, y, width, height) => onTapPost(postId, { x: x - feedX, y: y - feedY, width, height }, page)),
    );
  };


  // Paged, a tap on the post in the middle is heard; one on a post above or below brings that one to the middle instead.
  const tapPaged = (index: number, postId: string, photo: ViewInstance | null, page: number) => {
    const at = nearestIndex();
    const to = snaps[index];
    if (at === index || at < 0 || to === null) return tapPost(postId, photo, page);
    list.current?.scrollToOffset({ offset: to, animated: true });
  };

  // Paged, pinching in on a post's photo goes back to it on the map, as tapping it does.
  const pinchBack = useCallback(
    (postId: string, card: ViewInstance | null, photo: { jpeg: string }) => {
      const post = rows.find((r) => r.post.id === postId)?.post;
      const page = post?.kind === 'photo' ? Math.max(0, post.photos.findIndex((p) => p.jpeg === photo.jpeg)) : 0;
      tapPost(postId, card, page);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, onTapPost],
  );

  const postWidth = width - FEED_PAD * 2;
  const stagedIndex = useMemo(() => (stage ? rows.findIndex((r) => r.post.id === stage.postId) : -1), [stage, rows]);
  const rest = stage?.rest;
  // Always set, for the same reason as StagedRow's.
  const restFade = useAnimatedStyle(() => ({ opacity: rest ? rest.value : 1 }));

  return (
    <View ref={root} style={{ flex: 1, backgroundColor: colors.board }}>
      <BlurTargetView ref={blurTarget} style={{ flex: 1, backgroundColor: colors.board }}>
        <PinchBackContext.Provider value={paged && onTapPost ? pinchBack : null}>
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(r) => r.post.id}
          CellRendererComponent={Cell}
          renderItem={({ item, index }) => {
            const body = (
              <View
                ref={item.post.id === centeredId ? (el) => void (focusRow.current = el) : undefined}
                style={{ paddingHorizontal: FEED_PAD, paddingTop: roomAboveOf(rows, index) }}
              >
                <PostView
                  post={item.post}
                  width={postWidth}
                  choices={choicesFor(item.post)}
                  photoRef={item.post.id === centeredId ? (el) => void (focusPhoto.current = el) : undefined}
                  showPage={item.post.id === centeredId && focus ? { page: focus.photo ?? 0, n: focus.n } : undefined}
                  onPress={
                    paged
                      ? (photo, page) => tapPaged(index, item.post.id, photo, page)
                      : onTapPost
                        ? (photo, page) => tapPost(item.post.id, photo, page)
                        : undefined
                  }
                  // A note's words are all it has, so they show with it rather than building in after.
                  rest={index === stagedIndex && item.post.kind !== 'note' ? rest : undefined}
                  onPhotoShown={(page, shown) => photoShown(`${item.post.id}-${page}`, shown)}
                />
              </View>
            );
            return (
              <StagedRow rest={rest} side={stagedIndex < 0 ? 0 : Math.sign(index - stagedIndex)}>
                {paged ? (
                  <FocusRow id={item.post.id} middleOf={middleOf} scrollY={scrollY} clearMiddle={clearMiddle}>
                    {body}
                  </FocusRow>
                ) : (
                  body
                )}
              </StagedRow>
            );
          }}
          // Paged, it comes to rest with a post in the middle, and a swipe only ever goes on to the next one.
          snapToOffsets={snapOffsets}
          disableIntervalMomentum={paged}
          decelerationRate={paged ? 'fast' : 'normal'}
          scrollEnabled={!zooming}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={VIEWABILITY}
          // Its own scroll bar, which can be dragged, takes the place of the usual one.
          showsVerticalScrollIndicator={false}
          onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)}
          scrollEventThrottle={16}
          onLayout={(e) => setViewHeight(e.nativeEvent.layout.height)}
          onContentSizeChange={(_, h) => setContentHeight(h)}
          // Posts are different heights, so a jump from the calendar lands roughly, then exactly.
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
            // Centring, it's put exactly in place as it's drawn (see the focus above).
            if (centering.current) return;
            const jump = lastJump.current?.index === index ? lastJump.current : { index, viewPosition: 0, viewOffset: headerHeight + space[3] };
            setTimeout(() => list.current?.scrollToIndex({ ...jump, animated: false }), 100);
          }}
          contentContainerStyle={{
            // Just clear of the header and the bottom, paged or not: the first and last posts rest at the ends, not the middle.
            // A little room under the header, so the first post isn't right up against it.
            paddingTop: headerHeight + space[3],
            paddingBottom: insets.bottom + BOTTOM_SPACE + space[5],
          }}
          // What's on screen stays put as posts above it are drawn (until then their heights are only guessed), so a post
          // opened from the map doesn't shift once it's there.
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          // Photo posts are heavy, so only a few screens' worth are kept drawn.
          windowSize={7}
          initialNumToRender={4}
          ListFooterComponent={loadingMore && rows.length > 0 ? <LoadingMore /> : undefined}
          ListEmptyComponent={
            <Text style={{ color: colors.onBoardMuted, textAlign: 'center', paddingHorizontal: PAD, paddingTop: space[7] }}>
              Loading...
            </Text>
          }
        />
        </PinchBackContext.Provider>
      </BlurTargetView>

      {/* Below the header, and clear of the + at the bottom. No date beside it: the header shows that. */}
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, restFade]}>
        {scrollMarks && viewHeight > 0 ? (
          <EdgeScrollBar
            along={along}
            scrubTo={(at) => {
              'worklet';
              runOnJS(scrollToOffset)(scrolledFor(targets, at));
            }}
            height={viewHeight}
            // As the map's: dots for its handle, and the day at the top beside it while it's used.
            marks={scrollMarks}
            more={waiting}
            // Paged, its dots stay close together (in the middle of the edge), rather than spread down all of it.
            markSpacing={paged ? PAGED_DOT_SPACING : undefined}
            label={dateOf(parseDayKey(shownDay).getTime())}
            top={headerHeight - (topInset !== undefined ? GAP : 0) + BAR_DROP}
            bottom={insets.bottom + BAR_BOTTOM}
          />
        ) : null}
      </Animated.View>

      {topInset !== undefined ? null : (
        <BoardHeader
          floating
          blurTarget={blurTarget}
          // Back up to the newest post, as tapping the status bar does.
          onTitlePress={() => list.current?.scrollToOffset({ offset: 0, animated: true })}
          title={
            <>
              <RNText style={[type.boardDate, { color: colors.onBoardMuted }]}>{date.toLocaleDateString(undefined, { weekday: 'short' })}</RNText>
              <RNText style={[type.boardDateStrong, { color: colors.onBoardMuted }]}>
                {date.toLocaleDateString(undefined, thisYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })}
              </RNText>
            </>
          }
        />
      )}

      {newPost ? <NewPost setDraft={setDraft} startBatch={startBatch} writing={draft !== null} style={restFade} /> : null}
      {sheets}
    </View>
  );
});
