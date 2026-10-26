import { Host, Image, Label, Menu, Picker } from '@expo/ui/swift-ui';
import { accessibilityLabel, font, foregroundStyle, frame, glassEffect, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';

import { useTheme } from '@/theme/useTheme';

import { VIEWS, type CalendarView } from './views';

export type { CalendarView };

const SIZE = 44;

/**
 * A small round glass button showing the view you're on. Tapping it opens the
 * system menu of views, with a check by the current one.
 */
export function ViewSwitcher({ value, onChange }: { value: CalendarView; onChange: (view: CalendarView) => void }) {
  const { colors } = useTheme();
  const current = VIEWS.find((v) => v.view === value) ?? VIEWS[0];
  return (
    <Host colorScheme="dark" style={{ width: SIZE, height: SIZE }}>
      <Menu
        label={
          <Image
            systemName={current.ios}
            modifiers={[
              font({ size: 17, weight: 'semibold' }),
              foregroundStyle(colors.onBoard),
              frame({ width: SIZE, height: SIZE }),
              glassEffect({ glass: { variant: 'regular', interactive: true }, shape: 'circle' }),
            ]}
          />
        }
        modifiers={[accessibilityLabel(`View: ${current.label}`)]}
      >
        <Picker modifiers={[pickerStyle('inline')]} label="View" selection={value} onSelectionChange={onChange}>
          {VIEWS.map((v) => (
            <Label key={v.view} title={v.label} systemImage={v.ios} modifiers={[tag(v.view)]} />
          ))}
        </Picker>
      </Menu>
    </Host>
  );
}
