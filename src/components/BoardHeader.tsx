import { useState, type ReactNode, type RefObject } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { READABLE, TopBlur } from './TopBlur';
import { PRESSED_OPACITY, TEXT_HIT_SLOP } from '@/theme/controls';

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

/** Room kept between the title and the buttons either side of it. */
const TITLE_GAP = 12;

/** Room the bottom button (new post) takes, above the safe area. */
export const BOTTOM_SPACE = 36 + 16 * 2;
/** How far down the feed the middle of what's clear of its header (`topInset` tall) and its bottom is: where a centred post goes. */
export const clearMiddleOf = (topInset: number, height: number, bottomInset: number) =>
  (topInset + height - bottomInset - BOTTOM_SPACE) / 2;

/** How tall a header is, from the top of the screen. */
export const useHeaderHeight = () => useSafeAreaInsets().top + 10 + HEADER_ROW;
/** How tall a header that floats over scrolling content is. */
export const useFloatingHeaderHeight = () => useSafeAreaInsets().top + 10 + HEADER_ROW + GAP * 2;

/**
 * A title in the middle, with buttons either side. `floating` pins it over
 * content that scrolls under it, which shows through a blur that fades out
 * downward. On Android, `blurTarget` is the `BlurTargetView` around that content.
 * `onTitlePress` makes the title tappable.
 */
export function BoardHeader({
  title,
  left,
  right,
  floating,
  blurTarget,
  onTitlePress,
}: {
  title: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  floating?: boolean;
  blurTarget?: RefObject<ViewInstance | null>;
  onTitlePress?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const height = useFloatingHeaderHeight();
  // How wide the buttons either side are, and the title, so a long title can use all the room between them (off the middle if
  // it must) rather than stopping short of the wider side's buttons, and still be tapped wherever it's drawn.
  const [row, setRow] = useState(0);
  const [leftWidth, setLeftWidth] = useState(0);
  const [rightWidth, setRightWidth] = useState(0);
  const [titleWidth, setTitleWidth] = useState(0);
  const from = leftWidth + TITLE_GAP;
  const to = row - rightWidth - TITLE_GAP;
  // Centred if it fits there; otherwise as close as it can get, inside the room between the buttons.
  const middle = row / 2 - titleWidth / 2;
  const shift = row === 0 || titleWidth === 0 ? 0 : Math.min(Math.max(middle, from), Math.max(from, to - titleWidth)) - middle;
  return (
    <>
      {/* Reaches a little past the header, so the fade ends below the title rather than at it. */}
      {/* Darkened too, so the title and buttons stay readable over light photos scrolling under. */}
      {floating ? <TopBlur height={height + HEADER_ROW} target={blurTarget} {...READABLE} /> : null}
      <View
        pointerEvents="box-none"
        style={[
          { paddingTop: insets.top + 10, paddingHorizontal: PAD },
          floating ? { position: 'absolute', left: 0, right: 0, top: 0, height } : null,
        ]}
      >
        <View
          pointerEvents="box-none"
          onLayout={(e) => setRow(e.nativeEvent.layout.width)}
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: HEADER_ROW }}
        >
          <View onLayout={(e) => setLeftWidth(e.nativeEvent.layout.width)}>{left ?? <View />}</View>
          <View onLayout={(e) => setRightWidth(e.nativeEvent.layout.width)}>{right ?? <View />}</View>
          <View
            pointerEvents={onTitlePress ? 'box-none' : 'none'}
            style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }]}
          >
            {onTitlePress ? (
              <Pressable
                onPress={onTitlePress}
                onLayout={(e) => setTitleWidth(e.nativeEvent.layout.width)}
                accessibilityRole="button"
                hitSlop={TEXT_HIT_SLOP}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  gap: 4,
                  alignItems: 'center',
                  opacity: pressed ? PRESSED_OPACITY : 1,
                  maxWidth: row > 0 ? to - from : undefined,
                  transform: [{ translateX: shift }],
                })}
              >
                {title}
              </Pressable>
            ) : (
              <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>{title}</View>
            )}
          </View>
        </View>
      </View>
    </>
  );
}
