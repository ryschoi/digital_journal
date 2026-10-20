import { Linking, Modal, Pressable, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/useTheme';
import { SONG_APPS, type SongInfo } from '@/widgets/song';

import { SongLinkForm } from './SongLinkForm';

/**
 * Asks for a Spotify or Apple Music link when a song is added from the fan.
 * Pass `currentLink` to change a song instead; the music app buttons are left out then.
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
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: space[5], gap: space[4] }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text variant="h2">{editing ? 'Edit song link' : 'Add a Song'}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={10}>
            <Text variant="label" tone="accent">
              Cancel
            </Text>
          </Pressable>
        </View>
        {/* Keyed by link so the field starts from the song being changed. */}
        <SongLinkForm key={currentLink} initialLink={currentLink} submitLabel={editing ? 'Update Song' : 'Add Song'} showHint={!editing} onSubmit={onSubmit} />
        {editing ? null : (
          <View style={{ flexDirection: 'row', gap: space[3] }}>
            {SONG_APPS.map(({ label, url }) => (
              <View key={url} style={{ flex: 1 }}>
                <Button label={label} variant="quiet" onPress={() => void Linking.openURL(url)} />
              </View>
            ))}
          </View>
        )}
      </View>
    </Modal>
  );
}
