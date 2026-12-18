import { View } from 'react-native';

import { PlaybackOptions, type OptionsPopoverProps } from './PlaybackOptions';

/** Whether the system's own popover is used for the options (iOS, in OptionsPopover.ios.tsx). */
export const NATIVE_OPTIONS = false;

/**
 * The playback options on web and Android: a frosted card to the left of `children` (the options button), which stays where it is.
 * (iOS has the system popover, in OptionsPopover.ios.tsx.) Tapping outside is caught by a layer from PlaybackButtons.
 */
export function OptionsPopover({ open, speed, onSpeed, reduceMovement, onReduceMovement, children }: OptionsPopoverProps) {
  return (
    <View>
      {open ? (
        <View style={{ position: 'absolute', right: 42, bottom: 0 }}>
          <PlaybackOptions speed={speed} onSpeed={onSpeed} reduceMovement={reduceMovement} onReduceMovement={onReduceMovement} />
        </View>
      ) : null}
      {children}
    </View>
  );
}
