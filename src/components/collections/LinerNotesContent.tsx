import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';

import { PAD } from '@/components/BoardHeader';
import { isAppleMusic, type SongInfo } from '@/posts/song';
import { songsOf, type NotePost, type Post, type SongOf } from '@/posts/types';
import { PRESSED_OPACITY, TEXT_HIT_SLOP } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { Icon } from '../feed/Icon';
import { openLink } from '@/lib/openLink';
import { SoundBars } from '../feed/SongChip';

type Song = SongOf;
type Note = NotePost & Post;

/** Spotify's logo, for the button that opens a song in Spotify. */
const SPOTIFY_LOGO = require('../../../assets/icons/spotify.png');

/** A song's cover in the tracklist. */
const ROW_COVER = 44;

/** What goes in a collection's liner notes, from its posts (newest first): its songs and notes, oldest first, as they'd read. */
export function linerPosts(posts: Post[]): { songs: Song[]; notes: Note[] } {
  return {
    songs: songsOf(posts).reverse(),
    notes: posts.filter((p): p is Note => p.kind === 'note' && p.text.trim().length > 0).reverse(),
  };
}

/** Whether a collection has liner notes at all: a song, or a note with something in it. */
export const hasLinerNotes = (posts: Post[]) => songsOf(posts).length > 0 || posts.some((p) => p.kind === 'note' && p.text.trim().length > 0);

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const dayOf = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function countsOf(songs: Song[], notes: Note[]) {
  return [songs.length ? plural(songs.length, 'song') : null, notes.length ? plural(notes.length, 'note') : null].filter(Boolean).join(' · ');
}

/** The row that shows while the sheet's down: how many songs and notes (or, while a preview plays, the song), and `trailing` (a chevron). */
export function PeekRow({ songs, notes, playing, trailing }: { songs: Song[]; notes: Note[]; playing?: SongInfo | null; trailing?: ReactNode }) {
  const { colors, space, type } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: PAD }}>
      {/* Centred (the chevron's width is left empty at the other end to balance it). Whatever's playing takes the counts' place:
          its sound bars, then its name and artist. */}
      {trailing ? <View style={{ width: 16 }} /> : null}
      {playing ? (
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2] }}>
          <SoundBars />
          <RNText numberOfLines={1} style={[type.widgetText, { color: colors.onBoard, flexShrink: 1, textAlign: 'center' }]}>
            {[playing.title, playing.artist].filter(Boolean).join(' · ')}
          </RNText>
        </View>
      ) : (
        <RNText numberOfLines={1} style={[type.fanLabel, { color: colors.onBoardMuted, flex: 1, textAlign: 'center' }]}>
          {countsOf(songs, notes)}
        </RNText>
      )}
      {trailing}
    </View>
  );
}

/**
 * The soundtrack and the notes. Tapping a song plays it (`onPlay`); its little arrow opens it in its music app. The song
 * `playing` has sound bars in place of its number. Hold a row to hear `onHold` with its post.
 */
export function Tracklist({
  songs,
  notes,
  playing,
  onPlay,
  onHold,
}: {
  songs: Song[];
  notes: Note[];
  playing?: SongInfo | null;
  onPlay: (song: SongInfo) => void;
  onHold: (postId: string) => void;
}) {
  const { colors, space, type } = useTheme();
  const hold = (postId: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onHold(postId);
  };
  return (
    <View style={{ paddingHorizontal: PAD, gap: space[6] }}>
      {songs.length ? (
        <Section>
          {songs.map((s, i) => {
            const live = playing?.url === s.song.url;
            const app = isAppleMusic(s.song.url) ? 'Apple Music' : 'Spotify';
            return (
              <Pressable
                key={s.id}
                onPress={() => onPlay(s.song)}
                onLongPress={() => hold(s.id)}
                delayLongPress={400}
                accessibilityRole="button"
                accessibilityLabel={`Play ${s.song.title}${s.song.artist ? `, ${s.song.artist}` : ''}${live ? ', now playing' : ''}`}
                accessibilityHint="Hold to remove from the collection."
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space[3], opacity: pressed ? PRESSED_OPACITY : 1 })}
              >
                {live ? (
                  <View style={{ width: 16 }}>
                    <SoundBars />
                  </View>
                ) : (
                  <RNText style={[type.postTime, { color: colors.onBoardMuted, width: 16, textAlign: 'left' }]}>{i + 1}</RNText>
                )}
                <View style={{ width: ROW_COVER, height: ROW_COVER, borderRadius: 6, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.widgetFill }}>
                  {s.song.artworkUrl ? <Image source={{ uri: s.song.artworkUrl }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} /> : null}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <RNText numberOfLines={1} style={[type.widgetText, { color: colors.onBoard }]}>
                    {s.song.title}
                  </RNText>
                  {s.song.artist ? (
                    <RNText numberOfLines={1} style={[type.widgetCaption, { color: colors.onBoardMuted }]}>
                      {s.song.artist}
                    </RNText>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => void openLink(s.song.url)}
                  hitSlop={TEXT_HIT_SLOP}
                  accessibilityRole="link"
                  accessibilityLabel={`Open in ${app}`}
                  style={({ pressed }) => ({ opacity: pressed ? PRESSED_OPACITY : 1 })}
                >
                  {app === 'Spotify' ? (
                    // Spotify's own logo, in white, so it's clear where it goes.
                    <Image source={SPOTIFY_LOGO} tintColor={colors.onBoard} style={{ width: 16, height: 16 }} />
                  ) : (
                    <Icon ios="arrow.up.right" material="north_east" size={14} color={colors.onBoardMuted} />
                  )}
                </Pressable>
              </Pressable>
            );
          })}
        </Section>
      ) : null}

      {notes.length ? (
        <Section title="Notes">
          {notes.map((n) => (
            <Pressable
              key={n.id}
              onLongPress={() => hold(n.id)}
              delayLongPress={400}
              accessibilityHint="Hold to remove from the collection."
              style={({ pressed }) => ({ gap: space[1], opacity: pressed ? PRESSED_OPACITY : 1 })}
            >
              <RNText style={[type.postCaption, { color: colors.onBoard }]}>{n.text.trim()}</RNText>
              <RNText style={[type.postTime, { color: colors.onBoardMuted }]}>{dayOf(n.createdAt)}</RNText>
            </Pressable>
          ))}
        </Section>
      ) : null}
    </View>
  );
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  const { colors, space, type } = useTheme();
  return (
    <View style={{ gap: space[4] }}>
      {title ? (
        <RNText accessibilityRole="header" style={[type.fanLabel, { color: colors.onBoardMuted }]}>
          {title}
        </RNText>
      ) : null}
      {children}
    </View>
  );
}
