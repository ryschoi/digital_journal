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
import { usePreview } from '@/posts/usePreview';
import type { Collection, Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { LoadingMore } from './LoadingMore';
import { NewPost } from './NewPost';
import { usePhotoZoom } from './PhotoZoom';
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
/** How long a post stays nearest the middle before its song comes in, so scrolling past several doesn't start each. */
const CENTRED_AFTER_MS = 300;
/** The room above a row's post: more above the first of a day, so days read as groups; none above the first. */
const roomAboveOf = (rows: Row[], i: number) => (i === 0 ? 0 : rows[i].firstOfDay ? DAY_GAP : GAP * 2);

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
  active = false,
}: {
  /**
   * Whether it's what's on screen: then the post nearest the middle plays its song's preview, if it has one (see
   * usePreview), and a post with none stops the music. Everything fades out once it's not.
   */
  active?: boolean;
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
  // Gathered a frame at a time.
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

  // Where a centred post's middle goes: half way down what's clear of the header and the bottom.
  const clearMiddle = clearMiddleOf(headerHeight, viewHeight, insets.bottom);
  const targets = useMemo(() => {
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
  }, [scrollMarks, rows, rowTops, contentHeight, range, headerHeight, insets.bottom, space]);
  // The post nearest the middle (or as near as the feed's ends let posts come), told once it's stayed there a moment.
  const middles = useMemo(
    () =>
      rows.map((r, i) => {
        const l = rowLayouts.get(r.post.id);
        if (!l) return null;
        const above = roomAboveOf(rows, i);
        return Math.min(Math.max(0, l.y + above + (l.h - above) / 2 - clearMiddle), Math.max(0, range));
      }),
    [rows, rowLayouts, clearMiddle, range],
  );
  const [centred, setCentred] = useState<string | null>(null);
  const centredTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(centredTimer.current), []);
  const tellCentred = useCallback(
    (index: number) => {
      clearTimeout(centredTimer.current);
      centredTimer.current = setTimeout(() => setCentred(rows[index]?.post.id ?? null), CENTRED_AFTER_MS);
    },
    [rows],
  );
  useAnimatedReaction(
    () => {
      let best = -1;
      for (let i = 0; i < middles.length; i++) {
        const m = middles[i];
        if (m !== null && (best < 0 || Math.abs(m - scrollY.value) < Math.abs((middles[best] ?? 0) - scrollY.value))) best = i;
      }
      return best;
    },
    (now, before) => {
      if (now !== before && now >= 0) runOnJS(tellCentred)(now);
    },
  );
  // Muting keeps it going silently, so unmuting picks up where it's got to.
  const [muted, setMuted] = useState(false);
  const centredSong = rows.find((r) => r.post.id === centred)?.post.song;
  const { state: preview } = usePreview(centredSong, active && centred !== null, [], false, centred, true, muted);
  const mute = useMemo(() => ({ muted, toggle: () => setMuted((m) => !m) }), [muted]);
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
    if (focus.centered && viewHeight === 0) return;
    focused.current = focus.n;
    const ofPost = focus.postId ? rows.findIndex((r) => r.post.id === focus.postId) : -1;
    const index = ofPost >= 0 ? ofPost : rows.findIndex((r) => r.day <= focus.day);
    if (index < 0) return;
    // Centred: a row's middle goes half way down plus `viewOffset`, and the post is below the row's room above it.
    const row = rows[index];
    const roomAbove = roomAboveOf(rows, index);
    centering.current = focus.centered === true;
    lastJump.current =
      focus.centered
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
  }, [focus, rows, headerHeight, viewHeight, insets.bottom]);

  const tapPost = (postId: string, photo: ViewInstance | null, page: number) => {
    if (!onTapPost) return;
    const feed = root.current;
    if (!photo || !feed) return onTapPost(postId, null, page);
    feed.measureInWindow((feedX, feedY) =>
      photo.measureInWindow((x, y, width, height) => onTapPost(postId, { x: x - feedX, y: y - feedY, width, height }, page)),
    );
  };



  const postWidth = width - FEED_PAD * 2;
  const extraData = useMemo(() => ({ centred, preview, mute }), [centred, preview, mute]);
  const stagedIndex = useMemo(() => (stage ? rows.findIndex((r) => r.post.id === stage.postId) : -1), [stage, rows]);
  const rest = stage?.rest;
  // Always set, for the same reason as StagedRow's.
  const restFade = useAnimatedStyle(() => ({ opacity: rest ? rest.value : 1 }));

  return (
    <View ref={root} style={{ flex: 1, backgroundColor: colors.board }}>
      <BlurTargetView ref={blurTarget} style={{ flex: 1, backgroundColor: colors.board }}>
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(r) => r.post.id}
          CellRendererComponent={Cell}
          // Its rows show which post's song is playing, and whether it's muted.
          extraData={extraData}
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
                  onPress={onTapPost ? (photo, page) => tapPost(item.post.id, photo, page) : undefined}
                  // A note's words are all it has, so they show with it rather than building in after.
                  rest={index === stagedIndex && item.post.kind !== 'note' ? rest : undefined}
                  onPhotoShown={(page, shown) => photoShown(`${item.post.id}-${page}`, shown)}
                  preview={item.post.id === centred ? preview : null}
                  mute={mute}
                />
              </View>
            );
            return (
              <StagedRow rest={rest} side={stagedIndex < 0 ? 0 : Math.sign(index - stagedIndex)}>
                {body}
              </StagedRow>
            );
          }}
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
            // Just clear of the header and the bottom.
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
            // A plain bar, not the map's dots (its marks still step it post by post), with the day beside it while it's used.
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
