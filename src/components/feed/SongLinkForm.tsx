import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Notice, Text, TextField } from '@/components/ui';
import { useTheme } from '@/theme/useTheme';
import { fetchSongInfo, findSongLink, type SongInfo } from '@/posts/song';

/** Paste a Spotify or Apple Music link and look up the song. Used when posting a song on platforms without the system prompt. */
export function SongLinkForm({
  initialLink = '',
  submitLabel,
  showHint = true,
  onSubmit,
}: {
  initialLink?: string;
  submitLabel: string;
  showHint?: boolean;
  onSubmit: (info: SongInfo) => void;
}) {
  const { space } = useTheme();
  const [link, setLink] = useState(initialLink);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const url = findSongLink(link);
    if (!url) return setError('Paste a link from Spotify or Apple Music: Share → Copy Link.');
    setBusy(true);
    setError(null);
    try {
      onSubmit(await fetchSongInfo(url));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space[4] }}>
      {showHint ? <Text tone="muted">In Spotify or Apple Music, tap Share → Copy Link, then paste it here.</Text> : null}
      <TextField
        label="Song link"
        value={link}
        onChangeText={setLink}
        placeholder="Spotify or Apple Music link"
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
