import { ActionSheetIOS, Alert, Platform, Pressable } from 'react-native';

import { hitSlopFor, PRESSED_OPACITY } from '@/theme/controls';

import { FILTER_PILL, FilterPill, pillLabel, type FilterMenuProps } from './FilterPill';

/** A filter's pill that opens its choices. Here (Android, web) as a list, ✓ by those on; on iOS as the system's pull-down menu (see FilterMenu.ios.tsx). */
export function FilterMenu(props: FilterMenuProps) {
  const { title, options, onClear } = props;
  const label = pillLabel(props);
  const anyOn = options.some((o) => o.on);
  const rows = [
    ...options.map((o) => ({ text: `${o.on ? '✓ ' : ''}${o.label}`, onPress: o.onToggle })),
    ...(anyOn ? [{ text: 'Clear', onPress: onClear }] : []),
  ];
  const open = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ title, options: [...rows.map((r) => r.text), 'Cancel'], cancelButtonIndex: rows.length }, (i) =>
        rows[i]?.onPress(),
      );
      return;
    }
    Alert.alert(title, undefined, [...rows, { text: 'Cancel', style: 'cancel' }]);
  };
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${label}`}
      hitSlop={hitSlopFor(FILTER_PILL)}
      style={({ pressed }) => ({ opacity: pressed ? PRESSED_OPACITY : 1 })}
    >
      <FilterPill label={label} on={anyOn} />
    </Pressable>
  );
}
