import { Pressable, View } from 'react-native';

import { Glass } from '@/components/feed/Glass';
import { Icon } from '@/components/feed/Icon';
import { useTheme } from '@/theme/useTheme';

import { VIEWS, type CalendarView } from './views';

export type { CalendarView };

/** A frosted pill of icons along the bottom, one per way of looking back over your posts. iOS uses the system's segmented control instead (ViewSwitcher.ios.tsx). */
export function ViewSwitcher({ value, onChange }: { value: CalendarView; onChange: (view: CalendarView) => void }) {
  const { colors } = useTheme();
  return (
    <Glass style={{ height: 36, borderRadius: 18, flexDirection: 'row', padding: 2, gap: 2 }}>
      {VIEWS.map((v) => {
        const selected = v.view === value;
        return (
          <Pressable
            key={v.view}
            onPress={() => onChange(v.view)}
            accessibilityRole="tab"
            accessibilityLabel={v.label}
            accessibilityState={{ selected }}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            <View
              style={{
                width: 44,
                height: 32,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selected ? colors.widgetFill : undefined,
              }}
            >
              <Icon ios={v.ios} material={v.material} size={16} color={selected ? colors.onBoard : colors.onBoardMuted} />
            </View>
          </Pressable>
        );
      })}
    </Glass>
  );
}
