import { router, Stack } from 'expo-router';
import { Pressable } from 'react-native';

import { Text } from '@/components/ui';
import { headerOptions } from '@/theme/headerOptions';
import { useTheme } from '@/theme/useTheme';

export default function AppLayout() {
  const theme = useTheme();
  return (
    <Stack screenOptions={headerOptions(theme)}>
      {/* The feed and the calendar, swiped between. They draw their own Today View-style headers. */}
      <Stack.Screen name="index" options={{ headerShown: false }} />
      {/* A sheet over the calendar rather than a screen to go back from. */}
      <Stack.Screen
        name="settings"
        options={{
          title: 'Settings',
          presentation: 'modal',
          headerRight: () => (
            <Pressable onPress={() => router.dismiss()} accessibilityRole="button" hitSlop={10}>
              <Text variant="label" tone="accent">
                Done
              </Text>
            </Pressable>
          ),
        }}
      />
      {/* A collection, the whole screen, pushed over the pages; it draws its own header, with a back arrow (and the iOS back swipe). */}
      <Stack.Screen name="collection/[id]" options={{ headerShown: false }} />
    </Stack>
  );
}
