import { Text as RNText, View } from 'react-native';

import { useTheme } from '@/theme/useTheme';

import { GlassButton } from './Glass';

export type SheetToolbarProps = { title: string; doneLabel: string; canDone: boolean; onCancel: () => void; onDone: () => void };

/**
 * The top of a sheet, as in iOS's own, on every platform: a round glass ✕ to cancel, the title, and a matching ✓ to finish,
 * dimmed until there's something to finish. `doneLabel` is what the ✓ is read out as.
 */
export function SheetToolbar({ title, doneLabel, canDone, onCancel, onDone }: SheetToolbarProps) {
  const { colors, space, type } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space[4], paddingTop: space[4] }}>
      <GlassButton ios="xmark" material="close" accessibilityLabel="Cancel" onPress={onCancel} />
      <RNText numberOfLines={1} style={[type.sheetTitle, { color: colors.onBoard, flexShrink: 1, marginHorizontal: space[3] }]}>
        {title}
      </RNText>
      <GlassButton ios="checkmark" material="check" accessibilityLabel={doneLabel} onPress={onDone} disabled={!canDone} />
    </View>
  );
}
