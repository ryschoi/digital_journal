import { Button, Host, Menu, Rectangle } from '@expo/ui/swift-ui';
import { accessibilityLabel as a11yLabel, contentShape, foregroundStyle, preferredColorScheme, shapes } from '@expo/ui/swift-ui/modifiers';
import { Image } from 'expo-image';
import { View } from 'react-native';

import type { KebabMenuProps } from './KebabMenu';

/**
 * A ⋮ that opens the system's pull-down menu from it, the small box iOS shows over a button. The dots are the feed's own; an
 * unseen SwiftUI menu sits over them, reaching well past them since they're tiny, and takes the taps.
 */
export function KebabMenu({ actions, accessibilityLabel }: KebabMenuProps) {
  return (
    <View style={{ width: 2, height: 10 }}>
      <Image source={require('../../../assets/icons/kebab.svg')} style={{ width: 2, height: 10 }} />
      <Host style={{ position: 'absolute', top: -12, bottom: -12, left: -16, right: -16 }}>
        {/* The board's always dark, and so is the menu. */}
        <Menu
          label={<Rectangle modifiers={[foregroundStyle('clear'), contentShape(shapes.rectangle())]} />}
          modifiers={[preferredColorScheme('dark'), a11yLabel(accessibilityLabel)]}
        >
          {actions.map((action) => (
            <Button
              key={action.label}
              label={action.label}
              systemImage={action.systemImage}
              role={action.destructive ? 'destructive' : 'default'}
              onPress={action.onPress}
            />
          ))}
        </Menu>
      </Host>
    </View>
  );
}
