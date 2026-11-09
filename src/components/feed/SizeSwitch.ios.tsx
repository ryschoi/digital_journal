import { Host, Picker, Text } from '@expo/ui/swift-ui';
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';

import type { SongSize } from '@/posts/types';

import { SIZES } from './coverSizes';

/** The system's segmented control, for a song's cover size. */
export function SizeSwitch({ value, onChange }: { value: SongSize; onChange: (size: SongSize) => void }) {
  return (
    <Host colorScheme="dark" style={{ height: 32 }}>
      <Picker modifiers={[pickerStyle('segmented')]} label="Cover size" selection={value} onSelectionChange={onChange}>
        {SIZES.map((s) => (
          <Text key={s.size} modifiers={[tag(s.size)]}>
            {s.label}
          </Text>
        ))}
      </Picker>
    </Host>
  );
}
