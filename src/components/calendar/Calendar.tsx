import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAD } from '@/components/BoardHeader';
import { byDay } from '@/posts/days';
import type { Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { MonthView } from './MonthView';
import { PhotoMap } from './PhotoMap';
import { SongStack } from './SongStack';
import { ViewSwitcher, type CalendarView } from './ViewSwitcher';

/** Looking back over your posts: a month at a time, every song, or every photo. */
export function Calendar({ posts }: { posts: Post[] }) {
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<CalendarView>('month');
  const days = useMemo(() => byDay(posts), [posts]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      {view === 'month' ? <MonthView days={days} /> : null}
      {view === 'songs' ? <SongStack posts={posts} /> : null}
      {view === 'photos' ? <PhotoMap posts={posts} /> : null}

      <View pointerEvents="box-none" style={{ position: 'absolute', right: PAD, bottom: insets.bottom + space[4] }}>
        <ViewSwitcher value={view} onChange={setView} />
      </View>
    </View>
  );
}
