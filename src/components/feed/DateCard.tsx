import type { ReactNode } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';

import { useTheme } from '@/theme/useTheme';

/** "Monday • Nov 30, 2026 • 3:08 PM", as the Photos app's info panel shows a photo's date. */
export function dateLabel(ms: number): string {
  const d = new Date(ms);
  const day = d.toLocaleDateString(undefined, { weekday: 'long' });
  const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${day} • ${date} • ${time}`;
}

/** The post's date on one row; tapping it opens the picker, passed as `children`, under the row. */
export function DateCard({ value, adjusting, onPress, children }: { value: number; adjusting: boolean; onPress: () => void; children?: ReactNode }) {
  const { colors, type } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Date: ${dateLabel(value)}. Change`}
      accessibilityState={{ expanded: adjusting }}
      style={{ borderRadius: 24, backgroundColor: colors.widgetFill, paddingHorizontal: 20, paddingVertical: 16 }}
    >
      <RNText style={[type.sheetBody, { color: colors.onBoard }]}>{dateLabel(value)}</RNText>
      {adjusting ? <View>{children}</View> : null}
    </Pressable>
  );
}
