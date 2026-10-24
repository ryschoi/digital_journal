import { router } from 'expo-router';
import type { ReactNode, RefObject } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassButton } from '@/components/today/Glass';
import { Icon } from '@/components/today/Icon';
import { useTheme } from '@/theme/useTheme';
import { GAP } from '@/widgets/layout';

import { TopBlur } from './TopBlur';

/** Same margins and header row as the day screen (DayBoard). */
export const PAD = 28;
export const HEADER_ROW = 36;

/** Room the view switcher takes at the bottom of the screen, above the safe area. */
export const SWITCHER_SPACE = 36 + 16 * 2;

/** How tall a header that floats over scrolling content is (as on the day screen). */
export const useFloatingHeaderHeight = () => useSafeAreaInsets().top + 10 + HEADER_ROW + GAP * 2;

/**
 * A title in the middle, and settings. There's no back: the day is a swipe away. `floating` pins it over content
 * that scrolls under it, which shows through a blur that fades out downward.
 * On Android, `blurTarget` is the `BlurTargetView` around that content.
 */
export function CalendarHeader({
  title,
  floating,
  blurTarget,
}: {
  title: ReactNode;
  floating?: boolean;
  blurTarget?: RefObject<ViewInstance | null>;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const height = useFloatingHeaderHeight();
  return (
    <>
      {/* Reaches a little past the header, so the fade ends below the title rather than at it. */}
      {floating ? <TopBlur height={height + HEADER_ROW} target={blurTarget} /> : null}
      <View
        pointerEvents="box-none"
        style={[
          { paddingTop: insets.top + 10, paddingHorizontal: PAD },
          floating ? { position: 'absolute', left: 0, right: 0, top: 0, height } : null,
        ]}
      >
        <View pointerEvents="box-none" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: HEADER_ROW }}>
          <View />
          <GlassButton
            icon={<Icon ios="gearshape" material="settings" size={16} color={colors.onBoard} />}
            onPress={() => router.push('/settings')}
            accessibilityLabel="Settings"
          />
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' }]}
          >
            {title}
          </View>
        </View>
      </View>
    </>
  );
}
