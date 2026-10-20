import { Pressable, View } from 'react-native';

import { Glass } from '@/components/today/Glass';
import { Icon } from '@/components/today/Icon';
import { useTheme } from '@/theme/useTheme';

export type CalendarView = 'month' | 'map' | 'songs';

const VIEWS = [
  { view: 'month', label: 'Month', ios: 'calendar', material: 'calendar_month' },
  { view: 'map', label: 'All boards', ios: 'square.grid.2x2', material: 'grid_view' },
  { view: 'songs', label: 'Songs', ios: 'music.note', material: 'music_note' },
] as const;

/** A frosted pill of icons along the bottom, one per way of looking back over the days. */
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
