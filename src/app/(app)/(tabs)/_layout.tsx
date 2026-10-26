import { DarkTheme, ThemeProvider } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useMemo, useState } from 'react';

import { HomeProvider } from '@/components/home/Home';
import { useTheme } from '@/theme/useTheme';

/**
 * The feed and the calendar, in the system tab bar, always dark like the
 * board. The screens draw their own headers and keep clear of the bar
 * themselves (see BOTTOM_SPACE), so the system doesn't inset them.
 */
export default function TabsLayout() {
  const { colors } = useTheme();
  const [tabBarHidden, setTabBarHidden] = useState(false);
  // Dark, with the board's own colour behind the screens, so nothing pure black shows around or under them.
  const theme = useMemo(() => ({ ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.board, card: colors.board } }), [colors.board]);
  return (
    <HomeProvider setTabBarHidden={setTabBarHidden}>
      <ThemeProvider value={theme}>
        <NativeTabs hidden={tabBarHidden} tintColor={colors.onBoard} labelStyle={{ fontSize: 13 }}>
          <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
            <NativeTabs.Trigger.Label>Feed</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="calendar" disableAutomaticContentInsets>
            <NativeTabs.Trigger.Label>Calendar</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        </NativeTabs>
      </ThemeProvider>
    </HomeProvider>
  );
}
