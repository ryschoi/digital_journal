import type { Post } from './types';

/** YYYY-MM-DD in the device's time zone. */
export function dayKey(date: Date | number = new Date()): string {
  const d = new Date(date);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDayKey(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export type Day = { day: string; posts: Post[] };

/** Posts grouped by the day they were posted, both newest first. Expects posts newest first. */
export function byDay(posts: Post[]): Day[] {
  const days: Day[] = [];
  for (const post of posts) {
    const day = dayKey(post.createdAt);
    if (days.at(-1)?.day === day) days.at(-1)!.posts.push(post);
    else days.push({ day, posts: [post] });
  }
  return days;
}
