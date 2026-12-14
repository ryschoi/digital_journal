import { View } from 'react-native';

import { useTheme } from '@/theme/useTheme';

import { FilterMenu } from './FilterMenu';
import { NO_FILTER, TIME_FILTERS, toggled, TYPE_FILTERS, type PostFilter } from './postFilters';

/**
 * Which posts show on the Posts page: a Type pill (what a post includes: a song, photos, a note) and a Time pill (when in the
 * day it was made), each opening a menu of choices to turn on and off. See PostFilter for how they combine.
 */
export function PostFilterSwitch({ value, onChange }: { value: PostFilter; onChange: (filter: PostFilter) => void }) {
  const { space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: space[2] }}>
      <FilterMenu
        title="Type"
        options={TYPE_FILTERS.map((f) => ({
          label: f.label,
          on: value.types.includes(f.value),
          onToggle: () => onChange({ ...value, types: toggled(value.types, f.value) }),
        }))}
        onClear={() => onChange({ ...value, types: NO_FILTER.types })}
      />
      <FilterMenu
        title="Time"
        options={TIME_FILTERS.map((f) => ({
          label: f.label,
          on: value.times.includes(f.value),
          onToggle: () => onChange({ ...value, times: toggled(value.times, f.value) }),
        }))}
        onClear={() => onChange({ ...value, times: NO_FILTER.times })}
      />
    </View>
  );
}
