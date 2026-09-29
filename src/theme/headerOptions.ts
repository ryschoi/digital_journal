import type { NativeStackNavigationOptions } from 'expo-router';

import type { Theme } from './useTheme';

/** Shared navigation header look: flat, on the page background, serif title. */
export function headerOptions({ colors, type }: Theme): NativeStackNavigationOptions {
  return {
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.bg },
    headerTintColor: colors.text,
    headerTitleStyle: { ...type.h2, fontSize: 22, color: colors.text } as NativeStackNavigationOptions['headerTitleStyle'],
    contentStyle: { backgroundColor: colors.bg },
  };
}
