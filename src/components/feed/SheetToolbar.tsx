import { View } from 'react-native';

import { PAD } from '@/components/BoardHeader';
import { Text } from '@/components/ui';
import { useTheme } from '@/theme/useTheme';

import { GlassButton } from './Glass';

export type SheetToolbarProps = { title: string; doneLabel: string; canDone: boolean; onCancel: () => void; onDone: () => void };

/** The top of a sheet: Cancel, the title, and the button that finishes, dimmed until there's something to finish. iOS uses its own (SheetToolbar.ios.tsx). */
export function SheetToolbar({ title, doneLabel, canDone, onCancel, onDone }: SheetToolbarProps) {
  const { colors, space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 36, marginTop: space[4], paddingHorizontal: PAD }}>
      <GlassButton label="Cancel" onPress={onCancel} />
      <Text variant="label" style={{ color: colors.onBoard }}>
        {title}
      </Text>
      <View style={{ opacity: canDone ? 1 : 0.4 }} pointerEvents={canDone ? 'auto' : 'none'}>
        <GlassButton label={doneLabel} onPress={onDone} />
      </View>
    </View>
  );
}
