import { Host, Image, Picker } from '@expo/ui/swift-ui';
import { accessibilityLabel, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';

import { Glass } from '@/components/feed/Glass';

import { VIEWS, type CalendarView } from './views';

export type { CalendarView };

/** Room for each icon in the control. */
const SEGMENT = 60;

/**
 * The system's segmented control, with an icon per way of looking back over
 * your posts, on a frosted pill so it reads over whatever's under it. Always
 * dark, to sit on the board.
 */
export function ViewSwitcher({ value, onChange }: { value: CalendarView; onChange: (view: CalendarView) => void }) {
  return (
    <Glass style={{ borderRadius: 18, padding: 2 }}>
      <Host colorScheme="dark" alignment="center" style={{ width: SEGMENT * VIEWS.length, height: 32 }}>
        <Picker modifiers={[pickerStyle('segmented')]} label="View" selection={value} onSelectionChange={onChange}>
          {VIEWS.map((v) => (
            <Image key={v.view} systemName={v.ios} modifiers={[tag(v.view), accessibilityLabel(v.label)]} />
          ))}
        </Picker>
      </Host>
    </Glass>
  );
}
