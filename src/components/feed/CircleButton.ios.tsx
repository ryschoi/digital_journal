import { Button, Host, Image } from '@expo/ui/swift-ui';
import { buttonBorderShape, buttonStyle, controlSize, frame, labelStyle } from '@expo/ui/swift-ui/modifiers';

import type { CircleButtonProps } from './CircleButton';

const SYMBOL_BOX = 22;

/** A round glass button with a symbol, the same as the ✕ and ✓ on a sheet's toolbar (SheetToolbar.ios.tsx). */
export function CircleButton({ systemImage, label, onPress, uniform }: CircleButtonProps) {
  const modifiers = [labelStyle('iconOnly'), buttonStyle('glass'), buttonBorderShape('circle'), controlSize('large')];
  return (
    <Host matchContents colorScheme="dark">
      {uniform ? (
        <Button onPress={onPress} modifiers={modifiers}>
          <Image systemName={systemImage} modifiers={[frame({ width: SYMBOL_BOX, height: SYMBOL_BOX, alignment: 'center' })]} />
        </Button>
      ) : (
        <Button label={label} systemImage={systemImage} onPress={onPress} modifiers={modifiers} />
      )}
    </Host>
  );
}
