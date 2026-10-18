import { DayBoard } from '@/components/today/DayBoard';
import { dayKey } from '@/entries/entries';

export default function Today() {
  return <DayBoard day={dayKey()} isToday />;
}
