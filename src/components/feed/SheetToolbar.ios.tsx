import { Button, Host } from '@expo/ui/swift-ui';
import { buttonBorderShape, buttonStyle, controlSize, disabled, labelStyle } from '@expo/ui/swift-ui/modifiers';
import { Text as RNText, View } from 'react-native';

import { useTheme } from '@/theme/useTheme';

import type { SheetToolbarProps } from './SheetToolbar';

/**
 * The top of a sheet, as in iOS's own: a round glass ✕ to cancel, the title,
 * and a matching ✓ to finish, which is dimmed until there's something to finish.
 */
export function SheetToolbar({ title, doneLabel, canDone, onCancel, onDone }: SheetToolbarProps) {
  const { colors, space, type } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space[4], paddingTop: space[4] }}>
      <Host matchContents colorScheme="dark">
        <Button
          label="Cancel"
          systemImage="xmark"
          onPress={onCancel}
          modifiers={[labelStyle('iconOnly'), buttonStyle('glass'), buttonBorderShape('circle'), controlSize('large')]}
        />
      </Host>
      <RNText style={[type.sheetTitle, { color: colors.onBoard }]}>{title}</RNText>
      <Host matchContents colorScheme="dark">
        <Button
          label={doneLabel}
          systemImage="checkmark"
          onPress={onDone}
          modifiers={[
            labelStyle('iconOnly'),
            buttonStyle('glass'),
            buttonBorderShape('circle'),
            controlSize('large'),
            disabled(!canDone),
          ]}
        />
      </Host>
    </View>
  );
}
