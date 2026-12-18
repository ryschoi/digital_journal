import { Fragment, useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';

import { useTheme } from '@/theme/useTheme';

/** Matches the size set for the native launch screen in app.json, so the hand-off from it doesn't jump. */
const SIZE = 56;

/*
 * The mark's construction, in the splash picture's own units (it is 520 across, drawn SIZE wide). Three guides meet at
 * one point just below the foot of the "i": an upright (the letters' stems are upright), the line the baseline climbs
 * at 30°, and a line falling across it at 27°. Measured from assets/splash-icon.png.
 */
const ART = 520;
const UNIT = SIZE / ART; // screen px per picture unit
const CROSS = { x: 62, y: 474 };
const rad = (deg: number) => (deg * Math.PI) / 180;
/** Each guide as two arms reaching out of the crossing: direction, and how far each arm goes (picture units). */
const GUIDES = [
  { dx: 0, dy: -1, ahead: 680, behind: 200 }, // the upright
  { dx: Math.cos(rad(30)), dy: -Math.sin(rad(30)), ahead: 840, behind: 260 }, // the baseline, rising
  { dx: Math.cos(rad(27)), dy: Math.sin(rad(27)), ahead: 460, behind: 460 }, // falling across
];
/** How far the overlay reaches past the picture on every side, so no arm is cut off. */
const REACH = 420;

/** One full breath, from rest back to rest. */
const PERIOD = 3600;
/**
 * Where in the loop (0 – 1) the letters set off and where they land back home. The guides start growing as the letters
 * start out, and finish collapsing into the crossing just as the letters arrive, so the two read as one movement.
 */
const MOVE_START = 0.08;
const MOVE_END = 0.92;
/** How far the word glides up its own baseline, in screen px, and that as x/y (worked out here: worklets can't call rad). */
const GLIDE = 4;
const GLIDE_X = Math.cos(rad(30));
const GLIDE_Y = -Math.sin(rad(30));
/*
 * The word as three letters, cut from the one picture at the gaps between them (picture units across), and how much
 * further than the word's glide each one travels up the baseline (screen px): the "i" stays with the word, the "t" eases
 * a little away from it and the "o" further still, so "ito" opens out to "i t  o" and closes again.
 */
const LETTERS = [
  { from: 0, to: 122, spread: 0 },
  { from: 122, to: 254, spread: 2.5 },
  { from: 254, to: ART, spread: 6 },
];

/*
 * The loop shares one clock across every LaunchScreen on screen in a launch, so the hand-off from the auth check to
 * the journal loading (two separate LaunchScreens) carries on mid-breath instead of snapping back to the start.
 */
let epoch: number | null = null;
const phaseNow = () => {
  const now = Date.now();
  if (epoch === null) epoch = now;
  return ((now - epoch) % PERIOD) / PERIOD;
};

const AnimatedLine = Animated.createAnimatedComponent(Line);

/** 0 → 1 over [a, b] of the loop, eased; worklet. */
function span(u: number, a: number, b: number, ease: (x: number) => number) {
  'worklet';
  return ease(interpolate(u, [a, b], [0, 1], 'clamp'));
}

/** How far a guide is drawn out (0 – 1) at point u of the loop: out from the crossing, a hold, then back into it. */
function reach(u: number, i: number) {
  'worklet';
  const s = i * 0.045; // the upright first, then the baseline, then the fall
  const out = span(u, MOVE_START + s, MOVE_START + 0.26 + s, Easing.out(Easing.cubic));
  // Collapsing, they set off one after another but all land at MOVE_END, with the letters.
  const back = span(u, MOVE_END - 0.22 + s * 0.6, MOVE_END, Easing.inOut(Easing.cubic));
  return out * (1 - back);
}

function Arm({ clock, phase, i, sign, color }: { clock: SharedValue<number>; phase: number; i: number; sign: 1 | -1; color: string }) {
  const g = GUIDES[i];
  const len = sign === 1 ? g.ahead : g.behind;
  const x1 = CROSS.x + REACH;
  const y1 = CROSS.y + REACH;
  const props = useAnimatedProps(() => {
    const r = reach((clock.value + phase) % 1, i);
    return {
      x2: x1 + sign * g.dx * len * r,
      y2: y1 + sign * g.dy * len * r,
      strokeOpacity: Math.min(1, r * 3) * 0.55,
    };
  });
  // Dashes start at the crossing, so as an arm grows they stay put and the line reads as being drawn, not sliding.
  return (
    <AnimatedLine
      x1={x1}
      y1={y1}
      x2={x1}
      y2={y1}
      stroke={color}
      strokeWidth={1 / UNIT}
      strokeDasharray={[2.5 / UNIT, 2.5 / UNIT]}
      strokeLinecap="butt"
      animatedProps={props}
    />
  );
}

/** The mark with its construction drawing itself out of the crossing point, the word gliding up its thread, and back. */
function Breathing({ color }: { color: string }) {
  const clock = useSharedValue(0);
  const [phase] = useState(phaseNow);
  useEffect(() => {
    clock.set(withRepeat(withTiming(1, { duration: PERIOD, easing: Easing.linear }), -1, false));
  }, [clock]);

  const box = SIZE + 2 * REACH * UNIT;
  return (
    <View style={{ width: SIZE, height: SIZE }}>
      <Svg
        width={box}
        height={box}
        viewBox={`0 0 ${ART + 2 * REACH} ${ART + 2 * REACH}`}
        style={{ position: 'absolute', left: -REACH * UNIT, top: -REACH * UNIT }}
        pointerEvents="none"
      >
        {GUIDES.map((_, i) => (
          <Fragment key={i}>
            <Arm clock={clock} phase={phase} i={i} sign={1} color={color} />
            <Arm clock={clock} phase={phase} i={i} sign={-1} color={color} />
          </Fragment>
        ))}
      </Svg>
      <View accessible accessibilityLabel="ito" style={{ width: SIZE, height: SIZE }}>
        {LETTERS.map((l, i) => (
          <Letter key={i} clock={clock} phase={phase} {...l} />
        ))}
      </View>
    </View>
  );
}

/** One letter of the mark: its slice of the picture, gliding up the baseline with the word plus its own spread. */
function Letter({ clock, phase, from, to, spread }: { clock: SharedValue<number>; phase: number; from: number; to: number; spread: number }) {
  const style = useAnimatedStyle(() => {
    const u = (clock.value + phase) % 1;
    const d = (GLIDE + spread) * Math.sin(Math.PI * span(u, MOVE_START, MOVE_END, Easing.inOut(Easing.sin)));
    return { transform: [{ translateX: d * GLIDE_X }, { translateY: d * GLIDE_Y }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', top: 0, left: from * UNIT, width: (to - from) * UNIT, height: SIZE, overflow: 'hidden' }, style]}>
      <Image source={SPLASH} style={{ position: 'absolute', top: 0, left: -from * UNIT, width: SIZE, height: SIZE }} />
    </Animated.View>
  );
}

const SPLASH = require('../../assets/splash-icon.png');

/** The resting "ito" mark, as on the native launch screen. */
export const Mark = () => (
  <Image source={SPLASH} style={{ width: SIZE, height: SIZE }} accessibilityLabel="ito" />
);

/**
 * The "ito" mark on its own colour, in the middle of the screen: the same picture the app opens on (the native launch
 * screen), kept up while the journal is still being read, so it never shows as empty boxes. While it waits, the mark's
 * construction lines draw out of their crossing point and the word glides a little way up its baseline (ito: thread),
 * its letters opening out as it goes,
 * then everything settles back to the resting picture. With Reduce Motion on it holds still.
 */
export function LaunchScreen() {
  const { colors } = useTheme();
  const still = useReducedMotion();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.board }}>
      {still ? <Mark /> : <Breathing color={colors.onBoardMuted} />}
    </View>
  );
}
