import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Modal, Platform, PlatformColor, Pressable, StyleSheet, Text as RNText, useWindowDimensions, View, type ViewInstance } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { SongSize } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { CoverIcon } from './CoverIcon';
import { SIZES } from './coverSizes';
import { Icon } from './Icon';
import type { PostAction, PostChoices } from './postActions';

// The iOS menu's measurements (Figma 106:696).
const MENU_WIDTH = 250;
const MENU_RADIUS = 34;
const MENU_PAD_Y = 10;
const TILE_HEIGHT = 56;
const SEPARATOR_HEIGHT = 21;
const ROW_HEIGHT = 40;
/** Between the lifted post and its menu, once the post has grown. */
const MENU_GAP = 8;
/** How much the post grows when it lifts. */
const LIFT = 1.03;

/**
 * On iOS the menu takes the system's own menu colors and font, to match the
 * context menus everywhere else on the phone. Elsewhere it falls back to the theme.
 */
const menuColors =
  Platform.OS === 'ios'
    ? {
        label: PlatformColor('label'),
        destructive: PlatformColor('systemRed'),
        separator: PlatformColor('separator'),
        selected: PlatformColor('tertiarySystemFill'),
        pressed: PlatformColor('systemFill'),
      }
    : {};
const ios = Platform.OS === 'ios';

type Frame = { x: number; y: number; width: number; height: number };

/**
 * Holding a post opens its menu, like holding an app on the Home Screen: a haptic
 * tap, everything else blurs slightly, the post lifts a little, and its choices show under
 * it (or above, near the bottom of the screen). Drawn in React Native rather than
 * the system menu so the feed's layout stays the feed's own.
 *
 * Put `ref` on the post and call `open` when it's held; `menu` draws a copy of
 * `lifted` (the post again, which may leave things out) over everything while it's
 * open. Hide the post itself while `opened`, or it shows blurred around the copy.
 */
export function usePostMenu(choices: PostChoices) {
  const ref = useRef<ViewInstance>(null);
  const [frame, setFrame] = useState<Frame | null>(null);

  const open = useCallback(() => {
    ref.current?.measureInWindow((x, y, width, height) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setFrame({ x, y, width, height });
    });
  }, []);

  const menu = (lifted: ReactElement) =>
    frame ? (
      <LiftedPost frame={frame} choices={choices} onClose={() => setFrame(null)}>
        {lifted}
      </LiftedPost>
    ) : null;

  return { ref, open, opened: frame !== null, menu };
}

function LiftedPost({ frame, choices, onClose, children }: { frame: Frame; choices: PostChoices; onClose: () => void; children: ReactElement }) {
  const { colors, shadow } = useTheme();
  const { height: screen } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const shown = useSharedValue(0);
  // Starts once mounted, so the first frame matches the post in the feed. Eases, without a bounce, as the system menu does.
  useEffect(() => {
    shown.set(withTiming(1, { duration: 250, easing: Easing.out(Easing.cubic) }));
  }, [shown]);

  const { cover, actions } = choices;
  // The copy can be shorter than the post (it leaves the time out), so the menu goes under what's drawn.
  const [liftedHeight, setLiftedHeight] = useState(frame.height);
  // It grows from its middle, so its bottom edge moves down by half of that.
  const height = liftedHeight * LIFT - (liftedHeight * (LIFT - 1)) / 2;
  // Moved up just enough for the menu to fit under it; a post taller than that keeps its top on screen.
  const menuHeight = MENU_PAD_Y * 2 + (cover ? TILE_HEIGHT + SEPARATOR_HEIGHT : 0) + actions.length * ROW_HEIGHT;
  const bottom = screen - insets.bottom - MENU_GAP;
  const overflow = frame.y + height + MENU_GAP + menuHeight - bottom;
  const below = height + MENU_GAP + menuHeight <= bottom - insets.top;
  const shift = below ? Math.max(0, overflow) : Math.max(0, frame.y - insets.top);
  const top = frame.y - shift;
  const menuTop = below ? top + height + MENU_GAP : Math.min(top + height + MENU_GAP, bottom - menuHeight);

  const backdrop = useAnimatedStyle(() => ({ opacity: shown.value }));
  const post = useAnimatedStyle(() => ({
    transform: [{ translateY: -shift * shown.value }, { scale: 1 + (LIFT - 1) * shown.value }],
  }));
  const menu = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ scale: 0.8 + 0.2 * shown.value }],
  }));

  function close(then?: () => void) {
    shown.set(
      withTiming(0, { duration: 180, easing: Easing.out(Easing.cubic) }, (done) => {
        if (done) runOnJS(onClose)();
      }),
    );
    // Choices that open something (Edit's composer, Delete's confirm) wait until the menu has gone.
    if (then) setTimeout(then, 200);
  }

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={() => close()}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Close menu">
        {/* A light blur, barely dimmed. Android's blur needs a target view, so it only dims there. */}
        <Animated.View style={[StyleSheet.absoluteFill, backdrop]}>
          {ios ? (
            <BlurView intensity={12} tint="default" style={StyleSheet.absoluteFill} />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.boardScrim, opacity: 0.4 }]} />
          )}
        </Animated.View>
      </Pressable>

      <Animated.View
        pointerEvents="none"
        onLayout={(e) => setLiftedHeight(e.nativeEvent.layout.height)}
        style={[{ position: 'absolute', left: frame.x, top: frame.y, width: frame.width }, post]}
      >
        {children}
      </Animated.View>

      <Animated.View
        style={[
          {
            position: 'absolute',
            left: frame.x,
            top: menuTop,
            width: MENU_WIDTH,
            borderRadius: MENU_RADIUS,
            boxShadow: shadow.high,
            transformOrigin: below ? 'top left' : 'bottom left',
          },
          menu,
        ]}
      >
        <MenuGlass>
          <View style={{ paddingVertical: MENU_PAD_Y }}>
            {cover ? (
              <>
                <View style={{ height: TILE_HEIGHT, flexDirection: 'row', gap: 6, paddingHorizontal: 10 }}>
                  {SIZES.map((s) => (
                    <CoverTile key={s.size} size={s.size} selected={s.size === cover.size} onPress={() => close(s.size === cover.size ? undefined : () => cover.onChange(s.size))} />
                  ))}
                </View>
                <View style={{ height: SEPARATOR_HEIGHT, justifyContent: 'center', paddingHorizontal: 16 + 8 }}>
                  <View style={{ height: 1, backgroundColor: menuColors.separator ?? colors.line }} />
                </View>
              </>
            ) : null}
            {actions.map((a) => (
              <MenuRow key={a.label} action={a} onPress={() => close(a.onPress)} />
            ))}
          </View>
        </MenuGlass>
      </Animated.View>
    </Modal>
  );
}

/** Liquid Glass where the system has it, the regular menu blur before that. */
function MenuGlass({ children }: { children: ReactNode }) {
  const style = { borderRadius: MENU_RADIUS, overflow: 'hidden' as const };
  if (ios && isLiquidGlassAvailable()) {
    return (
      <GlassView glassEffectStyle="regular" style={style}>
        {children}
      </GlassView>
    );
  }
  return (
    <BlurView intensity={80} tint="systemMaterial" style={style}>
      {children}
    </BlurView>
  );
}

/** One of the pair of cover sizes along the top of a song's menu, shaded when it's the one in use. */
function CoverTile({ size, selected, onPress }: { size: SongSize; selected: boolean; onPress: () => void }) {
  const { colors, type } = useTheme();
  const label = size === 'large' ? 'Large' : 'Small';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} cover`}
      accessibilityState={{ selected }}
      style={({ pressed }) => ({
        flex: 1,
        borderRadius: 20,
        alignItems: 'center',
        gap: 5,
        paddingTop: 6,
        paddingBottom: 6,
        paddingHorizontal: 4,
        backgroundColor: selected ? (menuColors.selected ?? colors.surfaceSunk) : pressed ? (menuColors.pressed ?? colors.surfaceSunk) : undefined,
      })}
    >
      {/* The icons are drawn in the theme's text color; expo-image can only tint with a plain color. */}
      <View style={{ height: 22, justifyContent: 'center' }}>
        <CoverIcon size={size} color={colors.text} />
      </View>
      <RNText
        numberOfLines={1}
        style={[ios ? { fontSize: 12, lineHeight: 18, fontWeight: '500' } : type.small, { color: menuColors.label ?? colors.text }]}
      >
        {label}
      </RNText>
    </Pressable>
  );
}

/** A row under the cover sizes: its symbol in front, then its label. */
function MenuRow({ action, onPress }: { action: PostAction; onPress: () => void }) {
  const { colors, type } = useTheme();
  const color = action.destructive ? (menuColors.destructive ?? colors.dangerFg) : (menuColors.label ?? colors.text);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        height: ROW_HEIGHT,
        marginHorizontal: 16,
        paddingLeft: 6,
        paddingRight: 8,
        borderRadius: ROW_HEIGHT / 2,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: pressed ? (menuColors.pressed ?? colors.surfaceSunk) : undefined,
      })}
    >
      <View style={{ width: 28, alignItems: 'center' }}>
        <Icon ios={action.systemImage} material={action.materialIcon} size={17} color={color} />
      </View>
      <RNText style={[ios ? { fontSize: 17, lineHeight: 20, letterSpacing: -0.43 } : type.body, { color }]}>{action.label}</RNText>
    </Pressable>
  );
}
