import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';

import { type } from '@/theme/typography';
import { useTheme } from '@/theme/useTheme';

import { Glass } from './Glass';
import { Icon } from './Icon';

export type AddOption = 'note' | 'song' | 'photo' | 'camera' | 'stamp' | 'caption';

const OPTIONS: { key: AddOption; label: string; ios: SFSymbol; material: AndroidSymbol }[] = [
  { key: 'note', label: 'Note', ios: 'text.alignleft', material: 'notes' },
  { key: 'song', label: 'Song', ios: 'music.note', material: 'music_note' },
  { key: 'photo', label: 'Photo', ios: 'photo.fill.on.rectangle.fill', material: 'photo_library' },
  { key: 'camera', label: 'Camera', ios: 'camera.fill', material: 'photo_camera' },
  // Stickers, after the grid widgets.
  { key: 'stamp', label: 'Stamp', ios: 'seal.fill', material: 'approval' },
  { key: 'caption', label: 'Caption', ios: 'textformat', material: 'text_fields' },
];

const SLOTS = OPTIONS.length;
// From Figma (Capstone process book, node 78:133), with the circle and icon scaled up 1.25×: a 55pt glass circle.
const CIRCLE = 55;
/** A card's tap area: the circle, with a little room either side. */
const CARD_W = 80;
const CARD_H = CIRCLE;
/** Room between the middle card's top and the name of what it adds. */
const LABEL_GAP = 12;
/** Distance along the arc between card centers. */
const SPACING = 100;
/** Room between the top card and the + button. */
const ABOVE_BUTTON = 72;
/** Real Liquid Glass on iOS 26+; the board's frosted Glass everywhere else. */
const liquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
/** The most speed (radians/s) a flick keeps when it runs into either end of the wheel. */
const END_VELOCITY = 1.2;
/** Opening glides in and settles without overshoot. */
const OPEN = { duration: 420, easing: Easing.bezier(0.22, 1, 0.36, 1) };

type Geometry = { cx: number; cy: number; r: number; step: number };

/** Where a card sits on the wheel: its angle from the top. */
function angleOf(slot: number, spin: number, g: Geometry) {
  'worklet';
  return slot * g.step + spin;
}

/** The dark glass circle behind each option's icon. */
function GlassCircle({ on, children }: { on: boolean; children: ReactNode }) {
  const shape = { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, alignItems: 'center', justifyContent: 'center' } as const;
  if (liquidGlass) {
    // Glass that's switched on under opacity 0 never draws, so it's only switched on once the card has started fading in.
    return (
      <GlassView
        colorScheme="dark"
        glassEffectStyle={on ? { style: 'regular', animate: true, animationDuration: 0.3 } : 'none'}
        style={shape}
      >
        {children}
      </GlassView>
    );
  }
  return (
    <Glass style={shape}>
      {children}
    </Glass>
  );
}

function Card({
  slot,
  spin,
  progress,
  g,
  glassOn,
}: {
  slot: number;
  spin: SharedValue<number>;
  progress: SharedValue<number>;
  g: Geometry;
  glassOn: boolean;
}) {
  const { colors } = useTheme();
  const option = OPTIONS[slot % OPTIONS.length];
  const style = useAnimatedStyle(() => {
    const a = angleOf(slot, spin.value, g);
    // A short rise, a touch further for cards out on the arc, so the fan opens from the middle.
    const lift = (1 - progress.value) * (CARD_H * 0.5 + Math.abs(a) * 60);
    return {
      opacity: Math.min(1, progress.value * 1.25),
      transform: [
        { translateX: g.cx + g.r * Math.sin(a) - CARD_W / 2 },
        { translateY: g.cy - g.r * Math.cos(a) - CARD_H / 2 + lift },
        { rotate: `${a}rad` },
        { scale: 0.94 + progress.value * 0.06 },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: CARD_W, height: CARD_H }, style]}>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <GlassCircle on={glassOn}>
          <Icon ios={option.ios} material={option.material} size={24} color={colors.onBoard} />
        </GlassCircle>
      </View>
    </Animated.View>
  );
}

/**
 * What can be added, as cards fanned along a curve at the bottom of the
 * screen. Swipe to spin the wheel, tap a card to add it, tap anywhere else to close.
 */
export function AddFan({ visible, onChoose, onClose }: { visible: boolean; onChoose: (o: AddOption) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const screen = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // A big circle whose top peeks up from the bottom of the screen.
  const r = Math.max(screen.width * 1.1, 420);
  const top = screen.height - insets.bottom - ABOVE_BUTTON - CARD_H / 2;
  const step = SPACING / r;
  const g: Geometry = { cx: screen.width / 2, cy: top + r, r, step };
  // The wheel stops with the first card in the middle at one end, the last at the other.
  const minSpin = -(SLOTS - 1) * step;
  // Opens on a card near the middle of the set (Song).
  const restSpin = -Math.floor((SLOTS - 1) / 2) * step;

  const spin = useSharedValue(0);
  const startSpin = useSharedValue(0);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      // Slide a little along the curve as it rises (from the side that keeps the same card in the middle).
      spin.set(restSpin + step * 0.5);
      spin.set(withTiming(restSpin, OPEN));
      progress.set(withTiming(1, OPEN));
    } else {
      progress.set(withTiming(0, { duration: 180 }));
    }
  }, [visible, spin, progress, step, restSpin]);

  // On while the cards are at least a little visible (see GlassCircle).
  const [glassOn, setGlassOn] = useState(false);
  useAnimatedReaction(
    () => progress.value > 0.05,
    (on, before) => {
      if (on !== before) runOnJS(setGlassOn)(on);
    },
  );

  // The card in the middle names itself above the fan, with a tick each time one passes, like a picker wheel.
  const [middle, setMiddle] = useState(0);
  const tick = () => void Haptics.selectionAsync();
  useAnimatedReaction(
    () => Math.min(SLOTS - 1, Math.max(0, Math.round(-spin.value / step))),
    (now, before) => {
      if (now === before) return;
      runOnJS(setMiddle)(now);
      if (before !== null && progress.value > 0.95) runOnJS(tick)();
    },
  );

  const pan = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .onStart(() => {
      startSpin.set(spin.value);
    })
    .onUpdate((e) => {
      // Past either end, drag with resistance.
      const raw = startSpin.value + e.translationX / g.r;
      const clamped = Math.min(0, Math.max(minSpin, raw));
      spin.set(clamped + (raw - clamped) * 0.3);
    })
    .onEnd((e) => {
      // Coast a little, then settle with a card in the middle.
      const velocity = e.velocityX / g.r;
      const target = Math.min(0, Math.max(minSpin, Math.round((spin.value + velocity * 0.25) / g.step) * g.step));
      // A hard flick into either end carries only a little of its speed, so it bounces softly.
      const atEnd = target === 0 || target === minSpin;
      const carry = atEnd ? Math.max(-END_VELOCITY, Math.min(END_VELOCITY, velocity)) : velocity;
      spin.set(withSpring(target, { damping: atEnd ? 24 : 20, stiffness: 140, velocity: carry }));
    });

  const tap = Gesture.Tap().onEnd((e, success) => {
    if (!success) return;
    // The card under the finger, if any (front-most first: the ones nearest the middle).
    let hit = -1;
    let nearest = Infinity;
    for (let slot = 0; slot < SLOTS; slot++) {
      const a = angleOf(slot, spin.value, g);
      const dx = e.x - (g.cx + g.r * Math.sin(a));
      const dy = e.y - (g.cy - g.r * Math.cos(a));
      // Into the card's own (rotated) frame.
      const along = dx * Math.cos(a) + dy * Math.sin(a);
      const across = -dx * Math.sin(a) + dy * Math.cos(a);
      if (Math.abs(along) <= CARD_W / 2 && Math.abs(across) <= CARD_H / 2 && Math.abs(a) < nearest) {
        hit = slot;
        nearest = Math.abs(a);
      }
    }
    if (hit >= 0) runOnJS(onChoose)(OPTIONS[hit % OPTIONS.length].key);
    else runOnJS(onClose)();
  });

  const scrim = useAnimatedStyle(() => ({ opacity: progress.value }));
  const label = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * CARD_H * 0.5 }],
  }));

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'auto' : 'none'}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.boardScrim }, scrim]} />
        {Array.from({ length: SLOTS }, (_, slot) => (
          <Card key={slot} slot={slot} spin={spin} progress={progress} g={g} glassOn={glassOn} />
        ))}
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: top - CARD_H / 2 - LABEL_GAP - type.fanLabel.lineHeight }, label]}>
          <Text numberOfLines={1} style={[type.fanLabel, { color: colors.onBoard, textAlign: 'center' }]}>
            {OPTIONS[middle].label}
          </Text>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
