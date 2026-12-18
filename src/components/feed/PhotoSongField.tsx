import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text as RNText, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { SPOTIFY_ENABLED, spotifyNowPlaying } from '@/lib/spotify';
import { fetchSongInfo, findSongLink, type SongInfo } from '@/posts/song';
import { PRESSED_OPACITY } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { Icon } from './Icon';
import { showActionSheet } from './postActions';
import { CHIP_HEIGHT, Chip, PlusMark, THUMB, songLabel, useNowPlaying } from './SongChip';

/** How long a message under the row stays. */
const ERROR_SHOWN_MS = 3000;

/**
 * The song under the photos in the new post sheet, in a centered row. There's one song per post.
 *
 * Before one's added: what's playing on Spotify as a chip with a +, to tap and add (asked when the sheet opens, only if
 * Spotify's already connected; otherwise the chip says Now Playing and signs in when tapped), and a paste button for a
 * copied Spotify or Apple Music link, drawn as the chip's pill. (Not iOS's own Paste button, which can't be styled to match;
 * so iOS asks "Allow Paste?" unless Paste from Other Apps is set to Allow in the app's Settings.)
 *
 * Once one's added: just its chip, with no +. Tapping it offers to remove it.
 */
export function PhotoSongField({ song, onChange }: { song: SongInfo | undefined; onChange: (song: SongInfo | undefined) => void }) {
  const { colors, type } = useTheme();
  const [busy, setBusy] = useState<'paste' | 'spotify' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What's playing, kept up to date while the chip shows.
  const { song: playing, live, set: setPlaying } = useNowPlaying(!song);

  // A message (say, no song link copied) shows for a few seconds, then goes.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), ERROR_SHOWN_MS);
    return () => clearTimeout(t);
  }, [error]);

  function add(next: SongInfo) {
    setError(null);
    onChange(next);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  async function paste(text: string) {
    const url = findSongLink(text);
    if (!url) return setError('No song link copied. In Spotify or Apple Music, tap Share → Copy Link.');
    setBusy('paste');
    setError(null);
    try {
      add(await fetchSongInfo(url));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function addPlaying() {
    // The song on the chip is what was tapped, and it's checked every second while it shows, so it goes in at once rather
    // than after another trip to Spotify.
    if (playing) return add(playing);
    setBusy('spotify');
    setError(null);
    try {
      // Nothing on the chip yet: asked now, signing in to Spotify first if needed.
      const now = await spotifyNowPlaying();
      if (now) {
        setPlaying(now);
        add(now);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const askToRemove = () =>
    showActionSheet({
      actions: [{ label: 'Remove Song', systemImage: 'trash', materialIcon: 'delete', destructive: true, onPress: () => onChange(undefined) }],
    });

  return (
    <View style={{ gap: 8, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, maxWidth: '100%' }}>
        {song ? (
          // Keyed by song, so a new one fades in.
          <Animated.View key={song.url} entering={FadeIn.duration(250)} style={{ flexShrink: 1 }}>
            <Chip song={song} label={song.title} onPress={askToRemove} accessibilityLabel={`Song: ${songLabel(song)}. Tap to remove.`} />
          </Animated.View>
        ) : (
          <>
            {SPOTIFY_ENABLED ? (
              <Chip
                song={playing ?? undefined}
                live={live}
                label={playing ? playing.title : 'Now Playing'}
                trailing={<PlusMark />}
                busy={busy === 'spotify'}
                onPress={() => void addPlaying()}
                accessibilityLabel={playing ? `Add now playing: ${songLabel(playing)}` : 'Add the song playing on Spotify'}
              />
            ) : null}
            {busy === 'paste' ? (
              <View style={{ width: CHIP_HEIGHT, height: CHIP_HEIGHT, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="small" color={colors.onBoardMuted} />
              </View>
            ) : (
              <Pressable
                onPress={() => void Clipboard.getStringAsync().then(paste)}
                accessibilityRole="button"
                accessibilityLabel="Paste a song link"
                // The chip's pill, with just the icon.
                style={({ pressed }) => ({
                  height: CHIP_HEIGHT,
                  paddingHorizontal: 10,
                  borderRadius: 100,
                  borderCurve: 'continuous',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.widgetFill,
                  opacity: pressed ? PRESSED_OPACITY : 1,
                })}
              >
                <Icon ios="doc.on.clipboard" material="content_paste" size={THUMB - 2} color={colors.onBoard} />
              </Pressable>
            )}
          </>
        )}
      </View>
      {error ? <RNText style={[type.widgetCaption, { color: colors.onBoardDanger, textAlign: 'center' }]}>{error}</RNText> : null}
    </View>
  );
}