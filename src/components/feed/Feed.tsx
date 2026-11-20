import { BlurTargetView } from 'expo-blur';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Platform, Text as RNText, useWindowDimensions, View, type ListViewToken, type ViewInstance } from 'react-native';
import Animated, { FadeIn, FadeOut, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoardHeader, BOTTOM_SPACE, FEED_PAD, GAP, PAD, useFloatingHeaderHeight } from '@/components/BoardHeader';
import { useHomeLock } from '@/components/home/Home';
import { ScrollBar } from '@/components/ScrollBar';
import { Text } from '@/components/ui';
import { dayKey, parseDayKey } from '@/posts/days';
import { pickPhotos, takePhoto } from '@/posts/photo';
import { createPost, deletePost, updatePost } from '@/posts/posts';
import type { SongInfo } from '@/posts/song';
import { contentOf, type Collection, type Post, type PostContent } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { CollectionPicker } from '@/components/collections/CollectionPicker';

import { AddFan, NEW_POST_GAP, type AddOption } from './AddFan';
import { Composer, type Draft } from './Composer';
import { Glass, GlassButton } from './Glass';
import { Icon } from './Icon';
import type { PostChoices } from './postActions';
import { PostView } from './PostView';
import { Chip, PlusMark, songLabel, useNowPlaying } from './SongChip';
import { SongSheet } from './SongSheet';
import { promptForSong } from './songActions';

/** Whether the song playing on Spotify shows above the + to post in one tap. Hidden for now (and Spotify's not asked while it is). */
const NOW_PLAYING_CHIP = false;
/** The + button's size (GlassButton). */
const PLUS_SIZE = 36;
/** Extra room above the first post of each day, so days read as groups. */
const DAY_GAP = 40;
/** A post counts as at the top once a little of it shows under the header. */
const VIEWABILITY = { itemVisiblePercentThreshold: 10 };

function confirmDelete(onConfirm: () => void) {
  const message = 'It will be deleted from your journal on all your devices.';
  if (Platform.OS === 'web') {
    if (window.confirm(`Delete post? ${message}`)) onConfirm();
    return;
  }
  Alert.alert('Delete post?', message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

/** A post's menu: a song's cover size, then Add to Collection, Edit and Delete. */
function postChoices(p: Post, onChange: (content: PostContent) => void, onCollect: () => void, onEdit: () => void, onDelete: () => void): PostChoices {
  return {
    cover:
      p.kind === 'song'
        ? { size: p.size ?? 'default', onChange: (size) => onChange({ kind: 'song', song: p.song, note: p.note, size: size === 'large' ? 'large' : undefined }) }
        : undefined,
    actions: [
      { label: 'Add to Collection', systemImage: 'rectangle.stack.badge.plus', materialIcon: 'library_add', onPress: onCollect },
      { label: 'Edit', systemImage: 'pencil', materialIcon: 'edit', onPress: onEdit },
      { label: 'Delete', systemImage: 'trash', materialIcon: 'delete', destructive: true, onPress: onDelete },
    ],
  };
}

type Row = { post: Post; day: string; firstOfDay: boolean };

/**
 * Your posts, newest first, one after another. The header shows the day of
 * the post at the top, and the posts scroll under it. "+" fans out what you
 * can post; a post's ⋮ (or holding it) opens its menu. `focus` scrolls to a day (from
 * the calendar), or the nearest day before it with posts.
 */
export function Feed({ posts, collections, focus }: { posts: Post[]; collections: Collection[]; focus: { day: string; n: number } | null }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const headerHeight = useFloatingHeaderHeight();
  // What the header blurs on Android.
  const blurTarget = useRef<ViewInstance>(null);
  const list = useRef<FlatList<Row>>(null);

  const [fanOpen, setFanOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Android and web ask for a song link in a sheet; iOS uses the system prompt.
  const [songSheet, setSongSheet] = useState(false);
  // The post whose collections are being picked.
  const [collecting, setCollecting] = useState<Post | null>(null);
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
  useEffect(() => {
    if (!focus || focus.n === focused.current) return;
    focused.current = focus.n;
    const index = rows.findIndex((r) => r.day <= focus.day);
    if (index >= 0) list.current?.scrollToIndex({ index, viewOffset: headerHeight, animated: false });
  }, [focus, rows, headerHeight]);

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

  function post({ id, content }: { id?: string; content: PostContent }) {
    setDraft(null);
    const save = id ? updatePost(id, content) : createPost(content);
    save.catch((e) => Alert.alert("Couldn't save the post", e instanceof Error ? e.message : String(e)));
    // A new post goes to the top.
    if (!id) list.current?.scrollToOffset({ offset: 0, animated: true });
  }

  const choicesFor = (p: Post) =>
    postChoices(
      p,
      (content) => post({ id: p.id, content }),
      () => setCollecting(p),
      () => setDraft({ id: p.id, content: contentOf(p) }),
      () => confirmDelete(() => void deletePost(p.id)),
    );

  const postWidth = width - FEED_PAD * 2;

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <BlurTargetView ref={blurTarget} style={{ flex: 1, backgroundColor: colors.board }}>
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(r) => r.post.id}
          renderItem={({ item, index }) => (
            <View style={{ paddingHorizontal: FEED_PAD, paddingTop: index === 0 ? 0 : item.firstOfDay ? DAY_GAP : GAP * 2 }}>
              <PostView post={item.post} width={postWidth} choices={choicesFor(item.post)} />
            </View>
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
            setTimeout(() => list.current?.scrollToIndex({ index, viewOffset: headerHeight, animated: false }), 100);
          }}
          contentContainerStyle={{ paddingTop: headerHeight, paddingBottom: insets.bottom + BOTTOM_SPACE + space[5] }}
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
      <ScrollBar
        scrollY={scrollY}
        contentHeight={contentHeight}
        viewHeight={viewHeight}
        scrollTo={(offset) => list.current?.scrollToOffset({ offset, animated: false })}
        top={headerHeight}
        bottom={insets.bottom + BOTTOM_SPACE}
      />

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
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + NEW_POST_GAP, alignItems: 'center' }}>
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
      </View>

      <Composer draft={draft} onPost={post} onClose={() => setDraft(null)} />

      <CollectionPicker post={collecting} posts={posts} collections={collections} onClose={() => setCollecting(null)} />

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
}
