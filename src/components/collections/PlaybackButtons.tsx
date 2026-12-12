import { memo, useState } from 'react';
import { Pressable } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { useTheme } from '@/theme/useTheme';

import { CircleButton } from '../feed/CircleButton';
import { NATIVE_OPTIONS, OptionsPopover } from './OptionsPopover';

/**
 * The buttons at the bottom right of a collection's map: play or pause the tour, mute (while it's playing), and the playback options
 * (a popover to their left: the system's on iOS, a card elsewhere). Whether it's open is kept here, not by the screen, so opening it
 * doesn't redraw the map under it. While it's open, a tap anywhere else puts it away.
 */
export const PlaybackButtons = memo(function PlaybackButtons({
  bottom,
  touring,
  showMute,
  muted,
  onToggleMute,
  onTogglePlay,
  speed,
  onSpeed,
  reduceMovement,
  onReduceMovement,
}: {
  /** How far up from the bottom of the screen the lowest button sits. */
  bottom: number;
  touring: boolean;
  /** Whether there's anything to mute: the tour's going, or a song's playing. */
  showMute: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onTogglePlay: () => void;
  speed: number;
  onSpeed: (speed: number) => void;
  reduceMovement: boolean;
  onReduceMovement: (on: boolean) => void;
}) {
  const { space } = useTheme();
  const [options, setOptions] = useState(false);
  return (
    <>
      {options && !NATIVE_OPTIONS ? (
        <Pressable
          onPress={() => setOptions(false)}
          accessibilityRole="button"
          accessibilityLabel="Close playback options"
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />
      ) : null}
      <Animated.View
        entering={FadeIn.duration(200)}
        exiting={FadeOut.duration(200)}
        pointerEvents="box-none"
        style={{ position: 'absolute', right: space[4], bottom, gap: space[3], alignItems: 'center' }}
      >
        <OptionsPopover
          open={options}
          onClose={() => setOptions(false)}
          speed={speed}
          onSpeed={onSpeed}
          reduceMovement={reduceMovement}
          onReduceMovement={onReduceMovement}
        >
          <CircleButton
            systemImage="slider.horizontal.3"
            materialIcon="tune"
            label={options ? 'Hide playback options' : 'Playback options'}
            small
            onPress={() => setOptions((o) => !o)}
          />
        </OptionsPopover>
        {showMute ? (
          <CircleButton
            systemImage={muted ? 'speaker.slash.fill' : 'speaker.wave.2.fill'}
            materialIcon={muted ? 'volume_off' : 'volume_up'}
            label={muted ? 'Unmute' : 'Mute'}
            small
            onPress={onToggleMute}
          />
        ) : null}
        <CircleButton
          systemImage={touring ? 'pause.fill' : 'play.fill'}
          materialIcon={touring ? 'pause' : 'play_arrow'}
          label={touring ? 'Pause' : 'Play'}
          uniform
          onPress={onTogglePlay}
        />
      </Animated.View>
    </>
  );
});
