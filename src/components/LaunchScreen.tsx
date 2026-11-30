import { Image, View } from 'react-native';

import { useTheme } from '@/theme/useTheme';

/** Matches the size set for the native launch screen in app.json, so the hand-off from it doesn't jump. */
const SIZE = 56;

/**
 * The "ito" mark on its own colour, in the middle of the screen: the same picture the app opens on (the native launch
 * screen), kept up while the journal is still being read, so it never shows as empty boxes.
 */
export function LaunchScreen() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.board }}>
      <Image source={require('../../assets/splash-icon.png')} style={{ width: SIZE, height: SIZE }} accessibilityLabel="ito" />
    </View>
  );
}
