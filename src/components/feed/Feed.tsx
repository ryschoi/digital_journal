import { BlurTargetView } from 'expo-blur';
import { useRef, useState } from 'react';
import { Alert, Platform, Text as RNText, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoardHeader, PAD, useFloatingHeaderHeight } from '@/components/BoardHeader';
import { useHomeLock } from '@/components/home/Home';
import { Text } from '@/components/ui';
import { dayKey, parseDayKey } from '@/posts/days';
import { pickPhotos, takePhoto } from '@/posts/photo';
import { createPost, deletePost, updatePost } from '@/posts/posts';
import type { SongInfo } from '@/posts/song';
import { contentOf, type Post, type PostContent } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { AddFan, NEW_POST_GAP, type AddOption } from './AddFan';
import { Composer, type Draft } from './Composer';
import { GlassButton } from './Glass';
import { Icon } from './Icon';
import type { PostChoices } from './postActions';
import { PostGrid, type PostGridHandle } from './PostGrid';
import { SongSheet } from './SongSheet';
import { promptForSong } from './songActions';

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

/** A post's menu: a song's cover size, then Edit and Delete. */
function postChoices(p: Post, onChange: (content: PostContent) => void, onEdit: () => void, onDelete: () => void): PostChoices {
  return {
    cover:
      p.kind === 'song'
        ? { size: p.size ?? 'default', onChange: (size) => onChange({ kind: 'song', song: p.song, note: p.note, size: size === 'large' ? 'large' : undefined }) }
        : undefined,
    actions: [
      { label: 'Edit', systemImage: 'pencil', materialIcon: 'edit', onPress: onEdit },
      { label: 'Delete', systemImage: 'trash', materialIcon: 'delete', destructive: true, onPress: onDelete },
    ],
  };
}

/**
 * Your posts, oldest at the top and newest at the bottom, where it opens, in
 * rows you pinch to zoom (see PostGrid); one to a row, it's a feed. The header
 * shows the day of the post at the top, and the posts scroll under it. "+" fans
 * out what you can post; a post's ⋮ (or holding it) edits or deletes it.
 * `focus` scrolls to a day (from the calendar), or the nearest day before it with posts.
 */
export function Feed({ posts, focus }: { posts: Post[]; focus: { day: string; n: number } | null }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useFloatingHeaderHeight();
  // What the header blurs on Android.
  const blurTarget = useRef<ViewInstance>(null);
  const grid = useRef<PostGridHandle>(null);

  const [fanOpen, setFanOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Android and web ask for a song link in a sheet; iOS uses the system prompt.
  const [songSheet, setSongSheet] = useState(false);
  // The fan spins with a sideways swipe, so the pages stay put while it's open.
  useHomeLock(fanOpen);

  // The day of the post at the top, for the header; the newest until the grid says.
  const [topDay, setTopDay] = useState<string | null>(null);
  const shownDay = topDay ?? (posts[0] ? dayKey(posts[0].createdAt) : dayKey());
  const date = parseDayKey(shownDay);
  const thisYear = date.getFullYear() === new Date().getFullYear();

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
    // A new post goes at the bottom, once it's there.
    if (!id) grid.current?.scrollToNewest(true);
  }

  const choicesFor = (p: Post) =>
    postChoices(
      p,
      (content) => post({ id: p.id, content }),
      () => setDraft({ id: p.id, content: contentOf(p) }),
      () => confirmDelete(() => void deletePost(p.id)),
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <BlurTargetView ref={blurTarget} style={{ flex: 1, backgroundColor: colors.board }}>
        <PostGrid
          ref={grid}
          posts={posts}
          choicesFor={choicesFor}
          topInset={headerHeight}
          focus={focus}
          onTopDay={setTopDay}
          empty={
            <Text style={{ color: colors.onBoardMuted, textAlign: 'center', paddingHorizontal: PAD, paddingTop: headerHeight + space[7] }}>
              Post a photo, a song or a note, whenever you like. Only you can see them.
            </Text>
          }
        />
      </BlurTargetView>

      <BoardHeader
        floating
        blurTarget={blurTarget}
        // Down to the newest post.
        onTitlePress={() => grid.current?.scrollToNewest()}
        title={
          <>
            <RNText style={[type.boardDate, { color: colors.onBoardMuted }]}>{date.toLocaleDateString(undefined, { weekday: 'short' })}</RNText>
            <RNText style={[type.boardDateStrong, { color: colors.onBoardMuted }]}>
              {date.toLocaleDateString(undefined, thisYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })}
            </RNText>
          </>
        }
      />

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
