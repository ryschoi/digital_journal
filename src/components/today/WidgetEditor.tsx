import { useState } from 'react';
import { Linking, Modal, Pressable, useWindowDimensions, View } from 'react-native';

import { Button, Notice, Text } from '@/components/ui';
import { useTheme } from '@/theme/useTheme';
import { RADIUS, sizeOf } from '@/widgets/layout';
import { pickPhoto } from '@/widgets/photo';
import type { PhotoWidget, SpotifyWidget, StampWidget } from '@/widgets/types';

import { SpotifyLinkForm } from './SpotifyLinkForm';
import { WidgetView } from './WidgetView';

export type EditableWidget = SpotifyWidget | PhotoWidget | StampWidget;

/** Shows the widget as it looks on the board. */
function Preview({ widget }: { widget: EditableWidget }) {
  const { colors, space } = useTheme();
  const { width } = useWindowDimensions();
  const slot = sizeOf(widget.size);
  // Keep large widgets from filling the whole sheet.
  const scale = Math.min(1, 220 / slot.height);
  return (
    <View style={{ width: Math.min(width, 500), alignItems: 'center', paddingVertical: space[6], backgroundColor: colors.board }}>
      <View style={{ width: slot.width * scale, height: slot.height * scale, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ transform: [{ scale }] }}>
          <WidgetView widget={widget} width={slot.width} height={slot.height} radius={RADIUS} />
        </View>
      </View>
    </View>
  );
}

function PhotoOptions<W extends PhotoWidget | StampWidget>({ widget, onChange }: { widget: W; onChange: (w: W) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function replace() {
    setBusy(true);
    setError(null);
    try {
      const photo = await pickPhoto();
      if (photo) onChange({ ...widget, ...photo });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button label="Choose a Different Photo" onPress={() => void replace()} loading={busy} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </>
  );
}

/** A sheet for changing what a song, photo or stamp widget shows. */
export function WidgetEditor({
  widget,
  onChange,
  onClose,
}: {
  widget: EditableWidget | null;
  onChange: (w: EditableWidget) => void;
  onClose: () => void;
}) {
  const { colors, space } = useTheme();

  return (
    <Modal visible={widget !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {widget ? (
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: space[5], paddingBottom: space[3] }}>
            <Text variant="h3">{widget.kind === 'spotify' ? 'Song' : widget.kind === 'stamp' ? 'Stamp' : 'Photo'}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" hitSlop={10}>
              <Text variant="h3" tone="accent">
                Done
              </Text>
            </Pressable>
          </View>
          <Preview widget={widget} />
          <View style={{ padding: space[5], gap: space[4] }}>
            {widget.kind === 'spotify' ? (
              <>
                {/* Keyed by link so the field resets after a save. */}
                <SpotifyLinkForm key={widget.url} initialLink={widget.url} submitLabel="Update Song" onSubmit={(info) => onChange({ ...widget, ...info })} />
                <Button label="Open in Spotify" variant="quiet" onPress={() => void Linking.openURL(widget.url)} />
              </>
            ) : (
              <PhotoOptions widget={widget} onChange={onChange} />
            )}
          </View>
        </View>
      ) : null}
    </Modal>
  );
}
