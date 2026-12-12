import { Button, Host, Image } from '@expo/ui/swift-ui';
import { buttonBorderShape, buttonStyle, controlSize, frame, labelStyle } from '@expo/ui/swift-ui/modifiers';

import type { CircleButtonProps } from './CircleButton';

const SYMBOL_BOX = 22;
const SMALL_SYMBOL_BOX = 18;
/** The symbol's own size when small (the large button's is the system's default), so it has room round it rather than filling the button. */
const SMALL_SYMBOL = 14;

/** A round glass button with a symbol, the same as the ✕ and ✓ on a sheet's toolbar (SheetToolbar.ios.tsx). */
export function CircleButton({ systemImage, label, onPress, uniform, small }: CircleButtonProps) {
  const modifiers = [labelStyle('iconOnly'), buttonStyle('glass'), buttonBorderShape('circle'), controlSize(small ? 'regular' : 'large')];
  const box = small ? SMALL_SYMBOL_BOX : SYMBOL_BOX;
  return (
    <Host matchContents colorScheme="dark">
      {uniform || small ? (
        <Button onPress={onPress} modifiers={modifiers}>
          <Image systemName={systemImage} size={small ? SMALL_SYMBOL : undefined} modifiers={[frame({ width: box, height: box, alignment: 'center' })]} />
        </Button>
      ) : (
        <Button label={label} systemImage={systemImage} onPress={onPress} modifiers={modifiers} />
      )}
    </Host>
  );
}
