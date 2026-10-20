import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Notice, Text, TextField } from '@/components/ui';
import { useTheme } from '@/theme/useTheme';
import { fetchSpotifyInfo, findSpotifyLink, type SpotifyInfo } from '@/widgets/spotify';

/** Paste a Spotify link and look up the song. Used when adding and when editing a song widget. */
export function SpotifyLinkForm({ initialLink = '', submitLabel, onSubmit }: { initialLink?: string; submitLabel: string; onSubmit: (info: SpotifyInfo) => void }) {
  const { space } = useTheme();
  const [link, setLink] = useState(initialLink);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const url = findSpotifyLink(link);
    if (!url) return setError('Paste a link from Spotify: Share → Copy Link.');
    setBusy(true);
    setError(null);
    try {
      onSubmit(await fetchSpotifyInfo(url));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space[4] }}>
      <Text tone="muted">In Spotify, tap Share → Copy Link, then paste it here.</Text>
      <TextField
        label="Spotify link"
        value={link}
        onChangeText={setLink}
        placeholder="https://open.spotify.com/track/…"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        <View style={{ flex: 1 }}>
          <Button label="Paste" variant="secondary" onPress={() => void Clipboard.getStringAsync().then(setLink)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={submitLabel} onPress={() => void submit()} loading={busy} />
        </View>
      </View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </View>
  );
}
