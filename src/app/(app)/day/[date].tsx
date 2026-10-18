import { useLocalSearchParams } from 'expo-router';

import { DayBoard } from '@/components/today/DayBoard';
import { dayKey } from '@/entries/entries';

export default function Day() {
  const { date } = useLocalSearchParams<{ date: string }>();
  return <DayBoard day={date} isToday={date === dayKey()} />;
}
