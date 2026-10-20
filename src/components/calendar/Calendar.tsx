import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDays } from '@/entries/useEntries';
import { useTheme } from '@/theme/useTheme';

import { MapView } from './MapView';
import { MonthView } from './MonthView';
import { SongStack } from './SongStack';
import { ViewSwitcher, type CalendarView } from './ViewSwitcher';

/** All days, three ways: a month at a time, every board as one long board, or every song. */
export function Calendar() {
  const { days } = useDays();
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<CalendarView>('month');

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      {view === 'month' ? <MonthView days={days} /> : null}
      {view === 'map' ? <MapView days={days} /> : null}
      {view === 'songs' ? <SongStack days={days} /> : null}

      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + space[4], alignItems: 'center' }}>
        <ViewSwitcher value={view} onChange={setView} />
      </View>
    </View>
  );
}
