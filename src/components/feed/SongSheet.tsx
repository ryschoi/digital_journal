import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';

import { Button, Notice, Text } from '@/components/ui';
import { SPOTIFY_ENABLED, spotifyNowPlaying } from '@/lib/spotify';
import { TEXT_HIT_SLOP } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';
import { SONG_APPS, type SongInfo } from '@/posts/song';

import { SongLinkForm } from './SongLinkForm';
import { openLink } from '@/lib/openLink';

/**
 * Asks for a Spotify or Apple Music link when a song is added from the fan.
 * Pass `currentLink` to change a song instead; the Spotify and music app buttons are left out then.
 */
export function SongSheet({
  visible,
  currentLink,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  currentLink?: string;
  onSubmit: (info: SongInfo) => void;
  onClose: () => void;
}) {
  const editing = currentLink !== undefined;
  const { colors, space } = useTheme();
  const [nowPlaying, setNowPlaying] = useState<{ busy: boolean; error?: string }>({ busy: false });

  async function addNowPlaying() {
    setNowPlaying({ busy: true });
    try {
      const song = await spotifyNowPlaying();
      setNowPlaying({ busy: false });
      if (song) onSubmit(song);
    } catch (e) {
      setNowPlaying({ busy: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" backdropColor={colors.bg} onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: space[5], gap: space[4] }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text variant="h2">{editing ? 'Edit song link' : 'Add a Song'}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={TEXT_HIT_SLOP}>
            <Text variant="label" tone="accent">
              Cancel
            </Text>
          </Pressable>
        </View>
        {/* Keyed by link so the field starts from the song being changed. */}
        <SongLinkForm key={currentLink} initialLink={currentLink} submitLabel={editing ? 'Update Song' : 'Add Song'} showHint={!editing} onSubmit={onSubmit} />
        {editing || !SPOTIFY_ENABLED ? null : (
          <>
            <Button label="Now Playing on Spotify" variant="secondary" onPress={() => void addNowPlaying()} loading={nowPlaying.busy} />
            {nowPlaying.error ? <Notice tone="danger">{nowPlaying.error}</Notice> : null}
          </>
        )}
        {editing ? null : (
          <View style={{ flexDirection: 'row', gap: space[3] }}>
            {SONG_APPS.map(({ label, url }) => (
              <View key={url} style={{ flex: 1 }}>
                <Button label={label} variant="quiet" onPress={() => void openLink(url)} />
              </View>
            ))}
          </View>
        )}
      </View>
    </Modal>
  );
}
