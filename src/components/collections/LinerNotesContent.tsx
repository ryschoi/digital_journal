import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text as RNText, View } from 'react-native';

import { PAD } from '@/components/BoardHeader';
import type { NotePost, Post, SongPost } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { Icon } from '../feed/Icon';

type Song = SongPost & Post;
type Note = NotePost & Post;

/**
 * The covers in the peek row stand as on the Songs page (SongStack), only small: upright, turned to face the bottom left,
 * lined up along an axis rising to the top right at the same angle, evenly spaced, the newest at the front. At most
 * `STACKED` of them.
 */
const PEEK_COVER = 32;
const ANGLE = 30;
const TURN = Math.cos((ANGLE * Math.PI) / 180);
const AXIS = { x: Math.cos((ANGLE * Math.PI) / 180), y: Math.sin((ANGLE * Math.PI) / 180) };
/** How far down a cover's near edge slopes from its middle, once it's turned. */
const SLOPE = ((PEEK_COVER * TURN) / 2) * Math.tan((ANGLE * Math.PI) / 180);
/** How far apart along the axis each cover is from the next. */
const SPACING = 8;
const STACKED = 3;
/** Its corners and the faint edge just inside it, in proportion to the Songs page's. */
const PEEK_RADIUS = 4;
const PEEK_OUTLINE = 1;
/** How far along the axis a cover sits, `i` places back from the front. */
const alongAt = (i: number) => i * SPACING;
/** A song's cover in the tracklist. */
const ROW_COVER = 44;

/** What goes in a collection's liner notes, from its posts (newest first): its songs and notes, oldest first, as they'd read. */
export function linerPosts(posts: Post[]): { songs: Song[]; notes: Note[] } {
  return {
    songs: posts.filter((p): p is Song => p.kind === 'song').reverse(),
    notes: posts.filter((p): p is Note => p.kind === 'note' && p.text.trim().length > 0).reverse(),
  };
}

/** Whether a collection has liner notes at all: a song, or a note with something in it. */
export const hasLinerNotes = (posts: Post[]) => posts.some((p) => p.kind === 'song' || (p.kind === 'note' && p.text.trim().length > 0));

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const dayOf = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function countsOf(songs: Song[], notes: Note[]) {
  return [songs.length ? plural(songs.length, 'song') : null, notes.length ? plural(notes.length, 'note') : null].filter(Boolean).join(' · ');
}

/** The row that shows while the sheet's down: the first few songs' covers stacked up, how many songs and notes, and `trailing` (a chevron). */
export function PeekRow({ songs, notes, trailing }: { songs: Song[]; notes: Note[]; trailing?: ReactNode }) {
  const { colors, space, type, shadow } = useTheme();
  // Newest at the front. (`songs` is oldest first.)
  const stacked = songs.filter((s) => s.song.artworkUrl).reverse().slice(0, STACKED);
  const furthest = alongAt(stacked.length - 1);
  const rise = furthest * AXIS.y;
  // The covers are narrowed as they turn, so their sides sit this far in from their boxes.
  const inset = (PEEK_COVER * (1 - TURN)) / 2;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: PAD }}>
      {stacked.length ? (
        <View style={{ width: PEEK_COVER * TURN + furthest * AXIS.x, height: PEEK_COVER + SLOPE * 2 + rise }}>
          {/* Furthest back first, so the ones in front are drawn over them. */}
          {stacked
            .map((s, i) => ({ s, i }))
            .reverse()
            .map(({ s, i }) => (
              <View
                key={s.id}
                style={{
                  position: 'absolute',
                  left: alongAt(i) * AXIS.x - inset,
                  top: SLOPE + rise - alongAt(i) * AXIS.y,
                  width: PEEK_COVER,
                  height: PEEK_COVER,
                  borderRadius: PEEK_RADIUS,
                  boxShadow: shadow.low,
                  transform: [{ skewY: `${ANGLE}deg` }, { scaleX: TURN }],
                }}
              >
                <View
                  style={{
                    flex: 1,
                    borderRadius: PEEK_RADIUS,
                    borderCurve: 'continuous',
                    overflow: 'hidden',
                    backgroundColor: colors.widgetFill,
                  }}
                >
                  <Image source={{ uri: s.song.artworkUrl }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} />
                  <View
                    pointerEvents="none"
                    style={[StyleSheet.absoluteFill, { borderRadius: PEEK_RADIUS, borderCurve: 'continuous', borderWidth: PEEK_OUTLINE, borderColor: colors.coverOutline }]}
                  />
                </View>
              </View>
            ))}
        </View>
      ) : null}
      <RNText numberOfLines={1} style={[type.fanLabel, { color: colors.onBoardMuted, flex: 1 }]}>
        {countsOf(songs, notes)}
      </RNText>
      {trailing}
    </View>
  );
}

/** The soundtrack (each song opens in its app) and the notes. Hold a row to hear `onHold` with its post. */
export function Tracklist({ songs, notes, onHold }: { songs: Song[]; notes: Note[]; onHold: (postId: string) => void }) {
  const { colors, space, type } = useTheme();
  const hold = (postId: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onHold(postId);
  };
  return (
    <View style={{ paddingHorizontal: PAD, gap: space[6] }}>
      {songs.length ? (
        <Section title="Soundtrack">
          {songs.map((s, i) => (
            <Pressable
              key={s.id}
              onPress={() => void Linking.openURL(s.song.url)}
              onLongPress={() => hold(s.id)}
              delayLongPress={400}
              accessibilityRole="button"
              accessibilityLabel={`Play ${s.song.title}${s.song.artist ? `, ${s.song.artist}` : ''}`}
              accessibilityHint="Opens in its music app. Hold to remove from the collection."
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space[3], opacity: pressed ? 0.6 : 1 })}
            >
              <RNText style={[type.postTime, { color: colors.onBoardMuted, width: 16, textAlign: 'right' }]}>{i + 1}</RNText>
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
              <Icon ios="play.fill" material="play_arrow" size={16} color={colors.onBoard} />
            </Pressable>
          ))}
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
              style={({ pressed }) => ({ gap: space[1], opacity: pressed ? 0.6 : 1 })}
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors, space, type } = useTheme();
  return (
    <View style={{ gap: space[4] }}>
      <RNText accessibilityRole="header" style={[type.fanLabel, { color: colors.onBoardMuted }]}>
        {title}
      </RNText>
      {children}
    </View>
  );
}
