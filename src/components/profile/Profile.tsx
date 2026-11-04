import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_SPACE } from '@/components/BoardHeader';
import { MonthView, type Month } from '@/components/calendar/MonthView';
import { CollectionGrid } from '@/components/collections/CollectionGrid';
import type { Day } from '@/posts/days';
import type { Collection, Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

/**
 * Your profile, where the calendar was: the calendar at the top (its months scroll inside it), then your collections
 * under it; the page scrolls down to them. `active` and `onMonth` are the calendar's (see MonthView).
 */
export function Profile({
  days,
  posts,
  collections,
  active,
  onMonth,
}: {
  days: Day[];
  posts: Post[];
  collections: Collection[];
  active: boolean;
  onMonth: (month: Month | null) => void;
}) {
  const { space } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_SPACE, gap: space[1] }}>
      <MonthView days={days} active={active} onMonth={onMonth} />
      <CollectionGrid collections={collections} posts={posts} />
    </ScrollView>
  );
}
