import { Profiler, useState, type ComponentProps } from 'react';
import { Alert, Platform } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FEED_PAD } from '@/components/BoardHeader';
import { useHomeLock } from '@/components/home/Home';
import { logSlowRender, mark } from '@/lib/perfLog';
import { photoPosts } from '@/posts/bulk';
import { BULK_PHOTOS, MAX_PHOTOS, pickPhotos, takePhoto } from '@/posts/photo';
import type { Photo } from '@/posts/types';
import type { SongInfo } from '@/posts/song';
import { BUTTON_SIZE } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { AddFan, NEW_POST_GAP, type AddOption } from './AddFan';
import type { Draft } from './Composer';
import { Glass, GlassButton } from './Glass';
import { Chip, PlusMark, songLabel, useNowPlaying } from './SongChip';
import { SongSheet } from './SongSheet';
import { promptForSong } from './songActions';

/** Whether the song playing on Spotify shows above the + to post in one tap. Hidden for now (and Spotify's not asked while it is). */
const NOW_PLAYING_CHIP = false;
/** The + button's size (GlassButton). */
const PLUS_SIZE = BUTTON_SIZE.regular;

/**
 * The + at the bottom of the Posts page, on the feed and the map alike: it fans out what you can post, and starts a post
 * of that kind in the post sheet (`setDraft`, from the screen's usePostActions, whose sheets show it). `writing` is whether
 * that sheet's open. Lay it over the screen; `style` is the +'s own (an animated one, to fade it with the screen).
 */
export function NewPost({
  setDraft,
  startBatch,
  writing,
  style,
}: {
  setDraft: (draft: Draft) => void;
  /** Starts several new posts side by side, from photos picked together. */
  startBatch: (drafts: Draft[]) => void;
  writing: boolean;
  style?: ComponentProps<typeof Animated.View>['style'];
}) {
  const { space } = useTheme();
  const insets = useSafeAreaInsets();
  const [fanOpen, setFanOpen] = useState(false);
  // Android and web ask for a song link in a sheet; iOS uses the system prompt.
  const [songSheet, setSongSheet] = useState(false);
  // The fan spins with a sideways swipe, so the pages stay put while it's open.
  useHomeLock(fanOpen);
  // What's playing on Spotify, offered above the + to post in one tap. Not asked while writing a post (that sheet asks itself).
  const nowPlaying = useNowPlaying(NOW_PLAYING_CHIP && !writing);

  const startSong = (song: SongInfo) => setDraft({ content: { kind: 'song', song } });

  async function choose(option: AddOption) {
    setFanOpen(false);
    if (option === 'note') return setDraft({ content: { kind: 'note', text: '' } });
    if (option === 'song') return Platform.OS === 'ios' ? void askForSong() : setSongSheet(true);
    try {
      const photos = option === 'camera' ? await takePhoto() : await pickPhotos(BULK_PHOTOS);
      if (photos.length === 1) {
        // Dated by when the photo was taken, if it says (as each of several is); the sheet can switch it to today.
        const [content] = photoPosts(photos, 'each', MAX_PHOTOS);
        setDraft({ content, createdAt: content.date });
      }
      else if (photos.length > 1) startEach(photos);
    } catch (e) {
      Alert.alert("Couldn't add the photo", e instanceof Error ? e.message : String(e));
    }
  }

  // Several photos picked at once: a post for each, written side by side in the post sheet, where they can be grouped into carousels.
  // Each starts from the date its photo was taken, if it says; the sheet can switch it to today.
  function startEach(photos: Photo[]) {
    startBatch(photoPosts(photos, 'each', MAX_PHOTOS).map((content) => ({ content, createdAt: content.date })));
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

  return (
    <>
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

      <Profiler id="fan" onRender={logSlowRender}>
        <AddFan visible={fanOpen} onChoose={(o) => void choose(o)} onClose={() => setFanOpen(false)} />
      </Profiler>

      {/* Above the fan, so it can close it again. */}
      <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + NEW_POST_GAP, alignItems: 'center' }, style]}>
        <GlassButton
          ios={fanOpen ? 'xmark' : 'plus'}
          material={fanOpen ? 'close' : 'add'}
          onPress={() => {
            mark(fanOpen ? '+ tapped (closing)' : '+ tapped (opening)');
            setFanOpen(!fanOpen);
          }}
          accessibilityLabel={fanOpen ? 'Close' : 'New post'}
        />
      </Animated.View>

      <SongSheet
        visible={songSheet}
        onSubmit={(song) => {
          setSongSheet(false);
          startSong(song);
        }}
        onClose={() => setSongSheet(false)}
      />
    </>
  );
}
