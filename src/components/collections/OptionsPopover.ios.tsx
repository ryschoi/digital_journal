import { Group, Host, Picker, Popover, Rectangle, Text, Toggle, VStack } from '@expo/ui/swift-ui';
import { foregroundStyle, frame, padding, pickerStyle, preferredColorScheme, tag } from '@expo/ui/swift-ui/modifiers';
import { StyleSheet, View } from 'react-native';

import { SPEEDS, type OptionsPopoverProps } from './PlaybackOptions';

/** The system's popover (with its own arrow and transition) is used on iOS, rather than the card drawn in OptionsPopover.tsx. */
export const NATIVE_OPTIONS = true;

/**
 * The playback options as a system popover pointing at `children` (the options button), from its left: a segmented control for
 * the speed and a switch for reducing movement. Tapping outside closes it, as the system does for any popover.
 */
export function OptionsPopover({ open, onClose, speed, onSpeed, reduceMovement, onReduceMovement, children }: OptionsPopoverProps) {
  const at = Math.max(0, SPEEDS.findIndex((s) => s.value === speed));
  return (
    <View>
      {children}
      {/* Behind the button, the same size: what the popover points at. It takes no touches, so the button's tap still works. */}
      <Host pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Popover
          isPresented={open}
          onIsPresentedChange={(p) => {
            if (!p) onClose();
          }}
          attachmentAnchor="leading"
          arrowEdge="trailing"
        >
          <Popover.Trigger>
            <Rectangle modifiers={[foregroundStyle('clear')]} />
          </Popover.Trigger>
          <Popover.Content>
            {/* The board's always dark, and so is what's in here. */}
            <Group modifiers={[preferredColorScheme('dark')]}>
              <VStack spacing={14} modifiers={[padding({ all: 16 }), frame({ width: 260 })]}>
                <Picker selection={at} onSelectionChange={(i: number) => onSpeed(SPEEDS[i]?.value ?? 1)} modifiers={[pickerStyle('segmented')]}>
                  {SPEEDS.map((s, i) => (
                    <Text key={s.label} modifiers={[tag(i)]}>
                      {s.label}
                    </Text>
                  ))}
                </Picker>
                <Toggle isOn={reduceMovement} label="Reduce Movement" onIsOnChange={onReduceMovement} />
              </VStack>
            </Group>
          </Popover.Content>
        </Popover>
      </Host>
    </View>
  );
}
