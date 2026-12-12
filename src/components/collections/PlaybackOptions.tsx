import type { ReactNode } from 'react';
import { Pressable, Switch, Text as RNText, View } from 'react-native';

import { Glass } from '../feed/Glass';
import { useTheme } from '@/theme/useTheme';

/** How fast the tour goes from photo to photo: its multiplier (1 is as designed). */
export const SPEEDS = [
  { label: 'Slow', value: 0.6 },
  { label: 'Normal', value: 1 },
  { label: 'Fast', value: 1.7 },
] as const;

/**
 * The playback's options, in a small frosted card over the map: how fast it moves from photo to photo, and whether to
 * reduce movement (go to the next photo along the spiral, straight there, instead of jumping about in time order).
 */
export function PlaybackOptions({
  speed,
  onSpeed,
  reduceMovement,
  onReduceMovement,
}: {
  speed: number;
  onSpeed: (speed: number) => void;
  reduceMovement: boolean;
  onReduceMovement: (on: boolean) => void;
}) {
  const { colors, space, type } = useTheme();
  return (
    <Glass style={{ width: 248, borderRadius: 20, borderCurve: 'continuous' }}>
      <View style={{ padding: space[3], gap: space[3] }}>
        <View style={{ gap: space[2] }}>
          <RNText style={[type.widgetCaption, { color: colors.onBoardMuted }]}>Speed</RNText>
          <View style={{ flexDirection: 'row', gap: 4, padding: 3, borderRadius: 12, borderCurve: 'continuous', backgroundColor: 'rgba(255,255,255,0.1)' }}>
            {SPEEDS.map((s) => {
              const on = s.value === speed;
              return (
                <Pressable
                  key={s.label}
                  onPress={() => onSpeed(s.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={{ flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 9, borderCurve: 'continuous', backgroundColor: on ? 'rgba(255,255,255,0.22)' : 'transparent' }}
                >
                  <RNText style={[type.widgetCaption, { color: colors.onBoard, opacity: on ? 1 : 0.7 }]}>{s.label}</RNText>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <RNText style={[type.widgetText, { color: colors.onBoard, flex: 1 }]}>Reduce Movement</RNText>
          <Switch value={reduceMovement} onValueChange={onReduceMovement} accessibilityLabel="Reduce movement" />
        </View>
      </View>
    </Glass>
  );
}

/** What an options popover (OptionsPopover.tsx, and the system's on iOS in OptionsPopover.ios.tsx) is given. */
export type OptionsPopoverProps = {
  open: boolean;
  onClose: () => void;
  speed: number;
  onSpeed: (speed: number) => void;
  reduceMovement: boolean;
  onReduceMovement: (on: boolean) => void;
  /** What it points at: the options button. */
  children: ReactNode;
};
