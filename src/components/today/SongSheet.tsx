import { Modal, Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/useTheme';
import type { SpotifyInfo } from '@/widgets/spotify';

import { SpotifyLinkForm } from './SpotifyLinkForm';

/** Asks for a Spotify link when a song is added from the fan. */
export function SongSheet({ visible, onAdd, onClose }: { visible: boolean; onAdd: (info: SpotifyInfo) => void; onClose: () => void }) {
  const { colors, space } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: space[5], gap: space[4] }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text variant="h2">Add a Song</Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={10}>
            <Text variant="label" tone="accent">
              Cancel
            </Text>
          </Pressable>
        </View>
        <SpotifyLinkForm submitLabel="Add Song" onSubmit={onAdd} />
      </View>
    </Modal>
  );
}
