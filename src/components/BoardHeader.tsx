import type { ReactNode, RefObject } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TopBlur } from './TopBlur';

/** Side margins, matching the iOS Home Screen's. */
export const PAD = 28;
/** The feed's side margins, so posts are 361pt wide on an iPhone 16 Pro, as in Figma (92:162). */
export const FEED_PAD = 16;
/** Header: buttons and title, 10pt below the status bar (Figma 53:70). */
export const HEADER_ROW = 36;
/** Space between posts, and around the header. */
export const GAP = 12;
/** Corners of posts and covers. */
export const RADIUS = 16;

/** The tab bar's height above the safe area. It can't be measured, so this is the system's. */
export const TAB_BAR_HEIGHT = 49;
/** Room the tab bar takes above the safe area, and a gap above it. */
export const BOTTOM_SPACE = TAB_BAR_HEIGHT + 16;

/** How tall a header that floats over scrolling content is. */
export const useFloatingHeaderHeight = () => useSafeAreaInsets().top + 10 + HEADER_ROW + GAP * 2;

/**
 * A title in the middle, with buttons either side. `floating` pins it over
 * content that scrolls under it, which shows through a blur that fades out
 * downward. On Android, `blurTarget` is the `BlurTargetView` around that content.
 */
export function BoardHeader({
  title,
  left,
  right,
  floating,
  blurTarget,
}: {
  title: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  floating?: boolean;
  blurTarget?: RefObject<ViewInstance | null>;
}) {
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
          {left ?? <View />}
          {right ?? <View />}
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
