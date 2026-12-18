import { StatusBar } from 'expo-status-bar';
import { Children, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text as RNText,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassButton } from '@/components/feed/Glass';
import { Icon } from '@/components/feed/Icon';
import { Mark } from '@/components/LaunchScreen';
import { PRESSED_OPACITY, TEXT_HIT_SLOP } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

/*
 * The screens before the journal opens (sign in, sign up, the recovery phrase, unlock, a missing key), in the board's own
 * look so they read as the same app: always dark, the "ito" mark the app opens on, SF Pro in iOS's text styles, rounded
 * groups of rows like the account sheet's, and glass buttons.
 */

/** Corners of a group of rows, as on the account sheet. */
const GROUP_RADIUS = 26;
const ROW_HEIGHT = 52;
const SIDE = 16;
/** Wide enough for the fields, narrow enough to read on a tablet or the web. */
const MAX_WIDTH = 440;

const noOutline: TextStyle = { outlineWidth: 0 };

/** The page: the mark, then (if it has one) a title and a line or two about it, then whatever the screen asks for. */
export function OnboardingScreen({ title, subtitle, children }: { title?: string; subtitle?: ReactNode; children: ReactNode }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'center',
            paddingHorizontal: SIDE,
            paddingTop: insets.top + space[6],
            paddingBottom: insets.bottom + space[6],
          }}
        >
          <View style={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>
            {/* With no words under it, the mark sits further up, clear of the fields. */}
            <View style={{ alignItems: 'center', marginBottom: title || subtitle ? 28 : 72 }}>
              <Mark />
              {title ? <RNText style={[type.largeTitle, { color: colors.onBoard, textAlign: 'center', marginTop: space[6] }]}>{title}</RNText> : null}
              {subtitle ? (
                <RNText style={[type.subhead, { color: colors.onBoardMuted, textAlign: 'center', marginTop: title ? space[2] : space[6], paddingHorizontal: SIDE }]}>
                  {subtitle}
                </RNText>
              ) : null}
            </View>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** A rounded block of rows, with a thin line between them that starts in from the left. */
export function Group({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const rows = Children.toArray(children);
  return (
    <View style={{ backgroundColor: colors.widgetFill, borderRadius: GROUP_RADIUS, overflow: 'hidden' }}>
      {rows.map((row, i) => (
        <View key={i}>
          {i > 0 ? <View style={{ height: 0.5, backgroundColor: colors.coverOutline, marginLeft: SIDE + 4, marginRight: SIDE }} /> : null}
          {row}
        </View>
      ))}
    </View>
  );
}

/** A text field as one row of a group: its name is the placeholder, and what it's for to a screen reader. */
export function FieldRow({ placeholder, ...props }: TextInputProps & { placeholder: string }) {
  const { colors, type } = useTheme();
  return (
    <TextInput
      placeholder={placeholder}
      accessibilityLabel={placeholder}
      placeholderTextColor={colors.onBoardMuted}
      selectionColor={colors.onBoardSelected}
      keyboardAppearance="dark"
      {...props}
      style={[type.sheetBody, { color: colors.onBoard, minHeight: ROW_HEIGHT, paddingHorizontal: SIDE + 4 }, noOutline]}
    />
  );
}

/** A tappable row: blue for an action, red for one that deletes. `checked` makes it a tick box. */
export function ActionRow({ title, tone = 'action', checked, onPress }: { title: string; tone?: 'action' | 'danger' | 'plain'; checked?: boolean; onPress: () => void }) {
  const { colors, type } = useTheme();
  const color = { action: colors.onBoardSelected, danger: colors.onBoardDanger, plain: colors.onBoard }[tone];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
      accessibilityState={checked === undefined ? undefined : { checked }}
      style={({ pressed }) => ({
        minHeight: ROW_HEIGHT,
        paddingHorizontal: SIDE + 4,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        backgroundColor: pressed ? colors.coverOutline : 'transparent',
      })}
    >
      <RNText style={[type.sheetBody, { color, flexShrink: 1 }]}>{title}</RNText>
      {checked === undefined ? null : (
        <Icon
          ios={checked ? 'checkmark.circle.fill' : 'circle'}
          material={checked ? 'check_circle' : 'radio_button_unchecked'}
          size={22}
          weight="regular"
          color={checked ? colors.onBoardSelected : colors.onBoardMuted}
        />
      )}
    </Pressable>
  );
}

/** A small line under a group: a hint in grey, a problem in red, good news in white. */
export function Footnote({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'danger' | 'plain' }) {
  const { colors, type } = useTheme();
  const color = { muted: colors.onBoardMuted, danger: colors.onBoardDanger, plain: colors.onBoard }[tone];
  return <RNText style={[type.footnote, { color, marginHorizontal: SIDE + 4, marginTop: 12 }]}>{children}</RNText>;
}

/** The screen's main action, as a glass pill in the middle. While `busy` it shows a spinner and what's happening. */
export function MainButton({ label, busyLabel, busy, disabled, onPress }: { label: string; busyLabel?: string; busy?: boolean; disabled?: boolean; onPress: () => void }) {
  const { colors, space } = useTheme();
  return (
    <View style={{ alignItems: 'center', marginTop: space[6] }}>
      <GlassButton label={busy ? (busyLabel ?? label) : label} onPress={onPress} disabled={disabled || busy}>
        {busy ? <ActivityIndicator size="small" color={colors.onBoard} /> : undefined}
      </GlassButton>
    </View>
  );
}

/** A quiet way out, such as signing out. `small` is footnote-sized and sits just under a group, in from its edge. */
export function TextLink({ children, onPress, small }: { children: string; onPress: () => void; small?: boolean }) {
  const { colors, space, type } = useTheme();
  const [down, setDown] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setDown(true)}
      onPressOut={() => setDown(false)}
      accessibilityRole="link"
      hitSlop={TEXT_HIT_SLOP}
      style={[
        small ? { alignSelf: 'flex-start', marginHorizontal: SIDE + 4, marginTop: 12 } : { alignSelf: 'center', marginTop: space[5] },
        { opacity: down ? PRESSED_OPACITY : 1 },
      ]}
    >
      <RNText style={[small ? type.footnote : type.subhead, { color: colors.onBoardSelected }]}>{children}</RNText>
    </Pressable>
  );
}

/** Space between one group and the next. */
export const GroupGap = () => <View style={{ height: 20 }} />;
