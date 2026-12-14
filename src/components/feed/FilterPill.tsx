import { Text as RNText, View } from 'react-native';

import { ICON_SIZE } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { Glass } from './Glass';
import { Icon } from './Icon';

/** How tall a filter pill is: a button's height. */
export const FILTER_PILL = 36;

/** A filter's glass pill, its words and a ▾ for the menu it opens: shaded, the words bright, while it's filtering (`on`). */
export function FilterPill({ label, on }: { label: string; on: boolean }) {
  const { colors, space, type } = useTheme();
  const color = on ? colors.onBoard : colors.onBoardMuted;
  return (
    <Glass style={{ height: FILTER_PILL, borderRadius: FILTER_PILL / 2 }}>
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[1],
          paddingLeft: space[4],
          paddingRight: space[3],
          backgroundColor: on ? colors.widgetFill : undefined,
        }}
      >
        <RNText style={[type.footnote, { fontWeight: '600', color }]}>{label}</RNText>
        <Icon ios="chevron.down" material="expand_more" size={ICON_SIZE.small} color={color} />
      </View>
    </Glass>
  );
}

/** What a filter menu offers: each choice, turned on and off, and clearing them all. */
export type FilterMenuProps = {
  /** The menu's name ("Type"), shown on the pill while nothing's chosen. */
  title: string;
  options: { label: string; on: boolean; onToggle: () => void }[];
  onClear: () => void;
};

/** The pill's words: the menu's name, or what's chosen ("Song", "Song +1"). */
export function pillLabel({ title, options }: FilterMenuProps) {
  const chosen = options.filter((o) => o.on);
  if (chosen.length === 0) return title;
  return chosen.length === 1 ? chosen[0].label : `${chosen[0].label} +${chosen.length - 1}`;
}
