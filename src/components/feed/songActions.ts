import { Alert } from 'react-native';

import { SPOTIFY_ENABLED, spotifyNowPlaying } from '@/lib/spotify';
import { openLink } from '@/lib/openLink';
import { fetchSongInfo, findSongLink, SONG_APPS, type SongInfo } from '@/posts/song';

/**
 * iOS only: the system text prompt for a Spotify or Apple Music link, then looks up the song.
 * Pass the current link to change a song; the description, Spotify and music app buttons are left out then.
 * Resolves null if cancelled, or if the user goes to a music app to copy a link. Rejects with a message to show if the link is wrong.
 */
export function promptForSong(currentLink?: string): Promise<SongInfo | null> {
  const editing = currentLink !== undefined;
  return new Promise((resolve, reject) => {
    Alert.prompt(
      editing ? 'Edit song link' : 'Add a Song',
      editing ? undefined : 'In Spotify or Apple Music, tap Share → Copy Link, then paste it here.',
      [
        {
          text: editing ? 'Update' : 'Add',
          isPreferred: true,
          onPress: (text?: string) => {
            const url = findSongLink(text ?? '');
            if (!url) return reject(new Error('Paste a link from Spotify or Apple Music: Share → Copy Link.'));
            fetchSongInfo(url).then(resolve, reject);
          },
        },
        ...(editing || !SPOTIFY_ENABLED ? [] : [{ text: 'Now Playing on Spotify', onPress: () => void spotifyNowPlaying().then(resolve, reject) }]),
        ...(editing ? [] : SONG_APPS).map(({ label, url }) => ({
          text: label,
          onPress: () => {
            resolve(null);
            void openLink(url);
          },
        })),
        { text: 'Cancel', style: 'cancel' as const, onPress: () => resolve(null) },
      ],
      'plain-text',
      currentLink ?? '',
      'url',
    );
  });
}
