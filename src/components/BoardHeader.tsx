import type { ReactNode, RefObject } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { READABLE, TopBlur } from './TopBlur';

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
        <View pointerEvents="box-none" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: HEADER_ROW }}>
          {left ?? <View />}
          {right ?? <View />}
          <View
            pointerEvents={onTitlePress ? 'box-none' : 'none'}
            style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }]}
          >
            {onTitlePress ? (
              <Pressable
                onPress={onTitlePress}
                accessibilityRole="button"
                hitSlop={8}
                style={({ pressed }) => ({ flexDirection: 'row', gap: 4, alignItems: 'center', opacity: pressed ? 0.6 : 1 })}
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
