import { Stack } from 'expo-router';

import { useTheme } from '@/theme/useTheme';

export default function AuthLayout() {
  const { colors } = useTheme();
  // One screen for signing in and signing up; it draws everything itself, on the board.
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.board } }} />;
}
