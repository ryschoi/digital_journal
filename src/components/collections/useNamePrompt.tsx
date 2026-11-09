import { useState, type ReactElement } from 'react';
import { Alert, Modal, Platform, Pressable, Text as RNText, TextInput, View, type TextStyle } from 'react-native';

import { RADIUS } from '@/components/BoardHeader';
import { useTheme } from '@/theme/useTheme';

const noOutline: TextStyle = { outlineWidth: 0 };

type Ask = { title: string; initial: string; done: string; then: (name: string) => void };

/**
 * Asks for a collection's name. iOS uses the system text prompt, as for a song's link; elsewhere a small box over the
 * screen. Returns `ask`, and `prompt`, to be drawn somewhere on the screen (nothing on iOS).
 */
export function useNamePrompt(): { ask: (a: Ask) => void; prompt: ReactElement | null } {
  const [asking, setAsking] = useState<Ask | null>(null);
  const ask = (a: Ask) => {
    if (Platform.OS === 'ios') {
      Alert.prompt(
        a.title,
        undefined,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: a.done,
            isPreferred: true,
            onPress: (text?: string) => {
              if (text?.trim()) a.then(text.trim());
            },
          },
        ],
        'plain-text',
        a.initial,
      );
      return;
    }
    setAsking(a);
  };
  return { ask, prompt: asking ? <NameBox key={asking.title} ask={asking} onClose={() => setAsking(null)} /> : null };
}

function NameBox({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const { colors, space, type } = useTheme();
  const [name, setName] = useState(ask.initial);
  const done = () => {
    if (!name.trim()) return;
    onClose();
    ask.then(name.trim());
  };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'center', padding: space[6], backgroundColor: colors.boardScrim }}>
        <View style={{ backgroundColor: colors.board, borderRadius: RADIUS, padding: space[5], gap: space[4] }}>
          <RNText style={[type.sheetTitle, { color: colors.onBoard }]}>{ask.title}</RNText>
          <TextInput
            value={name}
            onChangeText={setName}
            autoFocus
            maxLength={60}
            returnKeyType="done"
            onSubmitEditing={done}
            placeholder="Name"
            placeholderTextColor={colors.onBoardMuted}
            style={[type.sheetBody, { color: colors.onBoard, padding: space[3], borderRadius: RADIUS / 2, backgroundColor: colors.widgetFill }, noOutline]}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space[5] }}>
            <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8}>
              <RNText style={[type.sheetBody, { color: colors.onBoardMuted }]}>Cancel</RNText>
            </Pressable>
            <Pressable onPress={done} accessibilityRole="button" hitSlop={8} style={{ opacity: name.trim() ? 1 : 0.4 }}>
              <RNText style={[type.sheetTitle, { color: colors.onBoard }]}>{ask.done}</RNText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
