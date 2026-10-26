import { Calendar } from '@/components/calendar/Calendar';
import { useHome } from '@/components/home/Home';

export default function CalendarScreen() {
  const { posts } = useHome();
  return <Calendar posts={posts} />;
}
