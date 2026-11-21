import { BlurTargetView } from 'expo-blur';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, FlatList, Platform, StyleSheet, Text as RNText, useWindowDimensions, View, type ListViewToken, type ViewInstance } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoardHeader, BOTTOM_SPACE, clearMiddleOf, FEED_PAD, GAP, PAD, useFloatingHeaderHeight } from '@/components/BoardHeader';
import { useHomeLock } from '@/components/home/Home';
import { ScrollBar } from '@/components/ScrollBar';
import { Text } from '@/components/ui';
import { dayKey, parseDayKey } from '@/posts/days';
import { pickPhotos, takePhoto } from '@/posts/photo';
import type { SongInfo } from '@/posts/song';
import type { Collection, Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { AddFan, NEW_POST_GAP, type AddOption } from './AddFan';
import { Glass, GlassButton } from './Glass';
import { Icon } from './Icon';
import { PostView } from './PostView';
import { Chip, PlusMark, songLabel, useNowPlaying } from './SongChip';
import { SongSheet } from './SongSheet';
import { promptForSong } from './songActions';
import { usePostActions } from './usePostActions';

/** Whether the song playing on Spotify shows above the + to post in one tap. Hidden for now (and Spotify's not asked while it is). */
const NOW_PLAYING_CHIP = false;
/** The + button's size (GlassButton). */
const PLUS_SIZE = 36;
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
}: {
  posts: Post[];
  collections: Collection[];
  focus: FeedFocus | null;
  topInset?: number;
  /** Where a `centered` post's (first) photo ended up, once it's stopped moving. */
  onFocusPhoto?: (rect: PhotoRect) => void;
  /** Hears a tap on a post, with where the photo showing is, and which of its photos it is, if it has any. */
  onTapPost?: (postId: string, photo: PhotoRect | null, page: number) => void;
  /** A post being brought on or taken off around its photos (see FeedStage). */
  stage?: FeedStage | null;
}) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const ownHeaderHeight = useFloatingHeaderHeight();
  const headerHeight = topInset ?? ownHeaderHeight;
  // What the header blurs on Android.
  const blurTarget = useRef<ViewInstance>(null);
  const list = useRef<FlatList<Row>>(null);

  const [fanOpen, setFanOpen] = useState(false);
  // A new post goes to the top.
  const { choicesFor, sheets, draft, setDraft } = usePostActions({
    posts,
    collections,
    onSaved: (isNew) => {
      if (isNew) list.current?.scrollToOffset({ offset: 0, animated: true });
    },
  });
  // Android and web ask for a song link in a sheet; iOS uses the system prompt.
  const [songSheet, setSongSheet] = useState(false);
  // The fan spins with a sideways swipe, so the pages stay put while it's open.
  useHomeLock(fanOpen);
  // What's playing on Spotify, offered above the + to post in one tap. Not asked while writing a post (that sheet asks itself).
  const nowPlaying = useNowPlaying(NOW_PLAYING_CHIP && draft === null);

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
    const roomAbove = index === 0 ? 0 : row.firstOfDay ? DAY_GAP : GAP * 2;
    const clearMiddle = clearMiddleOf(headerHeight, viewHeight, insets.bottom);
    centering.current = focus.centered === true;
    lastJump.current = focus.centered
      ? { index, viewPosition: 0.5, viewOffset: clearMiddle - viewHeight / 2 - roomAbove / 2 }
      : { index, viewPosition: 0, viewOffset: headerHeight };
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
      const photo = focusPhoto.current;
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
          const off = top + roomAbove + (postHeight - roomAbove) / 2 - clearMiddle;
          if (!corrected && Math.abs(off) > 0.5) {
            corrected = true;
            before = null;
            list.current?.scrollToOffset({ offset: Math.max(0, scrollY.value + off), animated: false });
            return again();
          }
          // Only once its photo's drawn.
          if (!drawnPhotos.current.has(`${row.post.id}-${focus.photo ?? 0}`)) return again();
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

  async function choose(option: AddOption) {
    setFanOpen(false);
    if (option === 'note') return setDraft({ content: { kind: 'note', text: '' } });
    if (option === 'song') return Platform.OS === 'ios' ? void askForSong() : setSongSheet(true);
    try {
      const photos = option === 'camera' ? await takePhoto() : await pickPhotos();
      if (photos.length > 0) setDraft({ content: { kind: 'photo', photos } });
    } catch (e) {
      Alert.alert("Couldn't add the photo", e instanceof Error ? e.message : String(e));
    }
  }

  // iOS: the system text prompt, as when adding a bookmark in Safari.
  async function askForSong() {
    try {
      const song = await promptForSong();
      if (song) startSong(song);
    } catch (e) {
      Alert.alert("Couldn't add the song", e instanceof Error ? e.message : String(e));
    }
  }

  const startSong = (song: SongInfo) => setDraft({ content: { kind: 'song', song } });

  const postWidth = width - FEED_PAD * 2;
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
          renderItem={({ item, index }) => (
            <StagedRow rest={rest} side={stagedIndex < 0 ? 0 : Math.sign(index - stagedIndex)}>
              <View
                ref={item.post.id === centeredId ? (el) => void (focusRow.current = el) : undefined}
                style={{ paddingHorizontal: FEED_PAD, paddingTop: index === 0 ? 0 : item.firstOfDay ? DAY_GAP : GAP * 2 }}
              >
                <PostView
                  post={item.post}
                  width={postWidth}
                  choices={choicesFor(item.post)}
                  photoRef={item.post.id === centeredId ? (el) => void (focusPhoto.current = el) : undefined}
                  showPage={item.post.id === centeredId && focus ? { page: focus.photo ?? 0, n: focus.n } : undefined}
                  onPress={onTapPost ? (photo, page) => tapPost(item.post.id, photo, page) : undefined}
                  rest={index === stagedIndex ? rest : undefined}
                  onPhotoShown={(page, shown) => photoShown(`${item.post.id}-${page}`, shown)}
                />
              </View>
            </StagedRow>
          )}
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
            const jump = lastJump.current?.index === index ? lastJump.current : { index, viewPosition: 0, viewOffset: headerHeight };
            setTimeout(() => list.current?.scrollToIndex({ ...jump, animated: false }), 100);
          }}
          contentContainerStyle={{ paddingTop: headerHeight, paddingBottom: insets.bottom + BOTTOM_SPACE + space[5] }}
          // What's on screen stays put as posts above it are drawn (until then their heights are only guessed), so a post
          // opened from the map doesn't shift once it's there.
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          // Photo posts are heavy, so only a few screens' worth are kept drawn.
          windowSize={7}
          initialNumToRender={4}
          ListEmptyComponent={
            <Text style={{ color: colors.onBoardMuted, textAlign: 'center', paddingHorizontal: PAD, paddingTop: space[7] }}>
              Loading...
            </Text>
          }
        />
      </BlurTargetView>

      {/* Below the header, and clear of the + at the bottom. No date beside it: the header shows that. */}
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, restFade]}>
        <ScrollBar
          scrollY={scrollY}
          contentHeight={contentHeight}
          viewHeight={viewHeight}
          scrollTo={(offset) => list.current?.scrollToOffset({ offset, animated: false })}
          top={headerHeight}
          bottom={insets.bottom + BOTTOM_SPACE}
        />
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

      {/* The song playing right now, just above the +: tap to post it. Only while it's playing, and out of the way of the fan. */}
      {NOW_PLAYING_CHIP && nowPlaying.song && nowPlaying.live && !fanOpen ? (
        <Animated.View
          entering={FadeIn.duration(250)}
          exiting={FadeOut.duration(200)}
          pointerEvents="box-none"
          style={{ position: 'absolute', left: FEED_PAD, right: FEED_PAD, bottom: insets.bottom + NEW_POST_GAP + PLUS_SIZE + space[3], alignItems: 'center' }}
        >
          {/* Frosted, as it floats over the posts. */}
          <Glass style={{ borderRadius: 100, maxWidth: '100%' }}>
            <Chip
              key={nowPlaying.song.url}
              song={nowPlaying.song}
              live
              label={nowPlaying.song.title}
              trailing={<PlusMark />}
              onPress={() => startSong(nowPlaying.song!)}
              accessibilityLabel={`Post now playing: ${songLabel(nowPlaying.song)}`}
            />
          </Glass>
        </Animated.View>
      ) : null}

      <AddFan visible={fanOpen} onChoose={(o) => void choose(o)} onClose={() => setFanOpen(false)} />

      {/* Above the fan, so it can close it again. */}
      <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + NEW_POST_GAP, alignItems: 'center' }, restFade]}>
        <GlassButton
          icon={
            fanOpen ? (
              <Icon ios="xmark" material="close" size={16} color={colors.onBoard} />
            ) : (
              <Icon ios="plus" material="add" size={16} color={colors.onBoard} />
            )
          }
          onPress={() => setFanOpen(!fanOpen)}
          accessibilityLabel={fanOpen ? 'Close' : 'New post'}
        />
      </Animated.View>

      {sheets}

      <SongSheet
        visible={songSheet}
        onSubmit={(song) => {
          setSongSheet(false);
          startSong(song);
        }}
        onClose={() => setSongSheet(false)}
      />
    </View>
  );
});
