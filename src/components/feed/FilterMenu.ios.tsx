import { Button, Divider, Host, Menu, Rectangle, Toggle } from '@expo/ui/swift-ui';
import { accessibilityLabel as a11yLabel, contentShape, foregroundStyle, preferredColorScheme, shapes } from '@expo/ui/swift-ui/modifiers';
import { View } from 'react-native';

import { FilterPill, pillLabel, type FilterMenuProps } from './FilterPill';

/**
 * A filter's pill that opens the system's pull-down menu, each choice a toggle with a ✓ while it's on. As with the ⋮ menus,
 * an unseen SwiftUI menu sits over the pill and takes the taps.
 */
export function FilterMenu(props: FilterMenuProps) {
  const { title, options, onClear } = props;
  const label = pillLabel(props);
  const anyOn = options.some((o) => o.on);
  return (
    <View>
      <FilterPill label={label} on={anyOn} />
      <Host style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}>
        {/* The board's always dark, and so is the menu. */}
        <Menu
          label={<Rectangle modifiers={[foregroundStyle('clear'), contentShape(shapes.rectangle())]} />}
          modifiers={[preferredColorScheme('dark'), a11yLabel(`${title}: ${label}`)]}
        >
          {options.map((o) => (
            <Toggle key={o.label} label={o.label} isOn={o.on} onIsOnChange={() => o.onToggle()} />
          ))}
          {anyOn ? <Divider /> : null}
          {anyOn ? <Button label="Clear" systemImage="xmark" onPress={onClear} /> : null}
        </Menu>
      </Host>
    </View>
  );
}
