import { Button, Host } from '@expo/ui/swift-ui';
import { buttonBorderShape, buttonStyle, controlSize, labelStyle } from '@expo/ui/swift-ui/modifiers';

import type { CircleButtonProps } from './CircleButton';

/** A round glass button with a symbol, the same as the ✕ and ✓ on a sheet's toolbar (SheetToolbar.ios.tsx). */
export function CircleButton({ systemImage, label, onPress }: CircleButtonProps) {
  return (
    <Host matchContents colorScheme="dark">
      <Button
        label={label}
        systemImage={systemImage}
        onPress={onPress}
        modifiers={[labelStyle('iconOnly'), buttonStyle('glass'), buttonBorderShape('circle'), controlSize('large')]}
      />
    </Host>
  );
}
