import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';

import { isSpotifyConnected, SPOTIFY_ENABLED, spotifyPlayback } from '@/lib/spotify';
import type { SongInfo } from '@/posts/song';
import { PRESSED_OPACITY } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { Icon } from './Icon';

/** The song chip, from Figma (131:183): a pill, with a cover as tall as its line of text. */
export const THUMB = 18;
/** The chip's height (and the paste button's). */
export const CHIP_HEIGHT = THUMB + 8 * 2;
/** How often to ask Spotify what's playing, while something's showing it. */
const NOW_PLAYING_EVERY_MS = 1_000;

/** A song's cover, small enough to sit in a line of text. */
export function TinyCover({ song }: { song: SongInfo }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: THUMB, height: THUMB, borderRadius: 6, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.widgetFill }}>
      {song.artworkUrl ? <Image source={{ uri: song.artworkUrl }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} /> : null}
    </View>
  );
}

/** The sound bars: how tall each can get, and each one's pace and start, so they don't move together. */
const BAR_MAX = 10;
const BARS = [
  { ms: 420, delay: 0 },
  { ms: 300, delay: 120 },
  { ms: 520, delay: 60 },
];

function Bar({ ms, delay, color }: { ms: number; delay: number; color: string }) {
  const still = useReducedMotion();
  const h = useSharedValue(0.35);
  useEffect(() => {
    if (still) return;
    h.set(withDelay(delay, withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.quad) }), -1, true)));
  }, [h, ms, delay, still]);
  const style = useAnimatedStyle(() => ({ height: BAR_MAX * (still ? 0.6 : h.value) }));
  return <Animated.View style={[{ width: 2, borderRadius: 1, backgroundColor: color }, style]} />;
}

/** Three little bars bouncing, as music apps show beside the song that's playing. They hold still with Reduce Motion on. */
export function SoundBars() {
  const { colors } = useTheme();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 1.5, height: BAR_MAX }}>
      {BARS.map((b, i) => (
        <Bar key={i} {...b} color={colors.onBoard} />
      ))}
    </View>
  );
}

/** A pill: the song's cover (or an icon, before there's a song), its name, and `trailing` (+ when it's still to be added). */
export function Chip({
  song,
  live,
  label,
  trailing,
  busy,
  onPress,
  accessibilityLabel,
}: {
  song?: SongInfo;
  /** Playing right now: sound bars go beside the cover. */
  live?: boolean;
  label: string;
  trailing?: ReactNode;
  busy?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const { colors, type } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        flexShrink: 1,
        gap: 6,
        height: CHIP_HEIGHT,
        paddingHorizontal: 10,
        borderRadius: 100,
        borderCurve: 'continuous',
        backgroundColor: colors.widgetFill,
        opacity: pressed ? PRESSED_OPACITY : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.onBoardMuted} />
      ) : song ? (
        <TinyCover song={song} />
      ) : (
        <Icon ios="waveform" material="graphic_eq" size={14} color={colors.onBoard} />
      )}
      {live && !busy ? <SoundBars /> : null}
      <RNText numberOfLines={1} style={[type.widgetText, { flexShrink: 1, lineHeight: THUMB, color: colors.onBoard }]}>
        {label}
      </RNText>
      {trailing}
    </Pressable>
  );
}

export const songLabel = (s: SongInfo) => `${s.title}${s.artist ? `, ${s.artist}` : ''}`;

/** A + set a little apart, a touch bigger and bolder than the song's name: the end of a chip for a song still to be added. */
export function PlusMark() {
  const { colors } = useTheme();
  return (
    <View style={{ marginLeft: 4 }}>
      <Icon ios="plus" material="add" size={14} weight="bold" color={colors.onBoard} />
    </View>
  );
}

/**
 * What's playing on Spotify, and whether it's playing right now (`live`) or paused, kept up to date while `enabled`: asked
 * straight away, every NOW_PLAYING_EVERY_MS after, and on coming back to the app (from Spotify, say, after changing song).
 * Only once Spotify's connected; it never opens the sign-in itself. `set` is for a song fetched some other way.
 */
export function useNowPlaying(enabled: boolean) {
  const [song, setSong] = useState<SongInfo | null>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!enabled || !SPOTIFY_ENABLED) return;
    let mounted = true;
    const check = () => {
      if (!isSpotifyConnected() || AppState.currentState !== 'active') return;
      spotifyPlayback()
        .then((now) => {
          if (!mounted) return;
          setSong((was) => (was?.url === now?.song.url ? was : (now?.song ?? null)));
          setLive(!!now?.isPlaying);
        })
        // Nothing playing, or signed out.
        .catch(() => {
          if (!mounted) return;
          setSong(null);
          setLive(false);
        });
    };
    check();
    const every = setInterval(check, NOW_PLAYING_EVERY_MS);
    const back = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => {
      mounted = false;
      clearInterval(every);
      back.remove();
    };
  }, [enabled]);
  return { song, live: !!song && live, set: setSong };
}
