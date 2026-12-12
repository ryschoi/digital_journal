// Components from docs/design-system.html, wired to the role colors.
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text as RNText,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DISABLED_OPACITY, PRESSED_OPACITY } from '../theme/controls';
import { useTheme } from '../theme/useTheme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const { colors, space } = useTheme();
  const inner = (
    <View style={{ flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', padding: space[5], gap: space[4] }}>
      {children}
    </View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom', 'left', 'right']}>
      {scroll ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}

type TextVariant = 'display' | 'h1' | 'h2' | 'h3' | 'body' | 'reading' | 'small' | 'label';
type TextTone = 'default' | 'muted' | 'accent' | 'danger';

export function Text({
  children,
  variant = 'body',
  tone,
  numberOfLines,
  style,
}: {
  children: ReactNode;
  variant?: TextVariant;
  tone?: TextTone;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
}) {
  const { colors, type } = useTheme();
  // Small text is always muted, per the type spec.
  const t = tone ?? (variant === 'small' ? 'muted' : 'default');
  const color = { default: colors.text, muted: colors.textMuted, accent: colors.accentText, danger: colors.dangerFg }[t];
  return (
    <RNText numberOfLines={numberOfLines} style={[type[variant], { color }, style]}>
      {children}
    </RNText>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'accent' | 'danger';

/** Use `accent` for at most one action per screen; `primary` everywhere else. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'default',
  loading,
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'default' | 'small';
  loading?: boolean;
  disabled?: boolean;
}) {
  const { colors, radius, type } = useTheme();
  const look = {
    primary: { bg: colors.primary, fg: colors.onPrimary, border: 'transparent' },
    secondary: { bg: colors.secondary, fg: colors.onSecondary, border: 'transparent' },
    quiet: { bg: 'transparent', fg: colors.text, border: colors.line },
    // The design system specifies white text on the accent in both themes.
    accent: { bg: colors.accent, fg: '#FFFFFF', border: 'transparent' },
    danger: { bg: colors.dangerBg, fg: colors.dangerFg, border: 'transparent' },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        {
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: variant === 'quiet' && (pressed || hovered) ? colors.surfaceSunk : look.bg,
          borderColor: look.border,
          borderWidth: 1,
          borderRadius: radius.m,
          paddingVertical: size === 'small' ? 7 : 11,
          paddingHorizontal: size === 'small' ? 14 : 20,
          opacity: disabled ? DISABLED_OPACITY : pressed && variant !== 'quiet' ? PRESSED_OPACITY : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={look.fg} />
      ) : (
        <RNText style={[size === 'small' ? type.label : type.button, { color: look.fg }]}>{label}</RNText>
      )}
    </Pressable>
  );
}

export function TextField({ label, hint, ...props }: TextInputProps & { label?: string; hint?: string }) {
  const { colors, radius, type } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text variant="label">{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.textMuted}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[
          type.body,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: focused ? colors.primary : colors.line,
            borderWidth: 1,
            borderRadius: radius.m,
            paddingVertical: 10,
            paddingHorizontal: 14,
            // The border change is the focus indicator, so drop the browser outline.
            outlineWidth: 0,
          },
          props.style,
        ]}
      />
      {hint ? <Text variant="small">{hint}</Text> : null}
    </View>
  );
}

/** Surface with a line and a low shadow. Pass `onPress` to make it tappable. */
export function Card({ children, onPress, style }: { children: ReactNode; onPress?: PressableProps['onPress']; style?: StyleProp<ViewStyle> }) {
  const { colors, radius, shadow, space } = useTheme();
  const base: ViewStyle = {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.l,
    boxShadow: shadow.low,
    padding: space[5],
    gap: space[2],
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: PRESSED_OPACITY }, style]}>
      {children}
    </Pressable>
  );
}

type Tone = 'success' | 'warning' | 'danger' | 'neutral';

function useToneColors(tone: Tone) {
  const { colors } = useTheme();
  return {
    success: { bg: colors.successBg, fg: colors.successFg },
    warning: { bg: colors.warningBg, fg: colors.warningFg },
    danger: { bg: colors.dangerBg, fg: colors.dangerFg },
    neutral: { bg: colors.surfaceSunk, fg: colors.textMuted },
  }[tone];
}

export function Notice({ tone, title, children }: { tone: Exclude<Tone, 'neutral'>; title?: string; children?: ReactNode }) {
  const { radius, type } = useTheme();
  const c = useToneColors(tone);
  return (
    <View style={{ backgroundColor: c.bg, borderRadius: radius.m, paddingVertical: 12, paddingHorizontal: 16 }}>
      <RNText style={[type.body, { fontSize: 15, color: c.fg }]}>
        {title ? <RNText style={type.label}>{title} </RNText> : null}
        {children}
      </RNText>
    </View>
  );
}

export function Tag({ tone = 'neutral', label }: { tone?: Tone; label: string }) {
  const { radius, type } = useTheme();
  const c = useToneColors(tone);
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: c.bg, borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 12 }}>
      <RNText style={[type.label, { fontSize: 13, lineHeight: 18, color: c.fg }]}>{label}</RNText>
    </View>
  );
}
