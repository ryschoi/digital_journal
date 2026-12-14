import type { Post } from '@/posts/types';

/** What a post can include: a song (its own, or one with photos or a note), photos, or a note (its own, not words written with something else). */
export type PostType = 'song' | 'photo' | 'note';
/** When in the day a post was made. */
export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

/** Which posts the Posts page shows: those including any type that's on, made at any time that's on. With none on, any. */
export type PostFilter = { types: PostType[]; times: TimeOfDay[] };
export const NO_FILTER: PostFilter = { types: [], times: [] };

export const TYPE_FILTERS: { value: PostType; label: string }[] = [
  { value: 'song', label: 'Song' },
  { value: 'photo', label: 'Photo' },
  { value: 'note', label: 'Note' },
];

/** Each time of day, from the hour it starts (until the next one's); night runs on past midnight. */
export const TIME_FILTERS: { value: TimeOfDay; label: string; from: number }[] = [
  { value: 'morning', label: 'Morning', from: 5 },
  { value: 'afternoon', label: 'Afternoon', from: 12 },
  { value: 'evening', label: 'Evening', from: 17 },
  { value: 'night', label: 'Night', from: 21 },
];

/** How far below the header the filter sits, how tall it is (a button's height), and the room under it, so what's below starts clear of it. */
export const FILTER_DROP = 12;
export const FILTER_HEIGHT = 36;
export const FILTER_ROOM = 12;

const includes = (p: Post, type: PostType) =>
  type === 'song' ? p.kind === 'song' || !!p.song : p.kind === type;

/** The time of day a post was made, by its hour on this device. */
export function timeOfDay(createdAt: number): TimeOfDay {
  const hour = new Date(createdAt).getHours();
  const [morning, afternoon, evening, night] = TIME_FILTERS;
  if (hour >= night.from || hour < morning.from) return 'night';
  if (hour >= evening.from) return 'evening';
  if (hour >= afternoon.from) return 'afternoon';
  return 'morning';
}

export const isFiltered = (filter: PostFilter) => filter.types.length > 0 || filter.times.length > 0;

/** A stable name for a filter, to key what should start afresh when it changes. */
export const filterKey = (filter: PostFilter) => `${[...filter.types].sort().join(',')}|${[...filter.times].sort().join(',')}`;

export function filterPosts(posts: Post[], filter: PostFilter) {
  if (!isFiltered(filter)) return posts;
  return posts.filter(
    (p) =>
      (filter.types.length === 0 || filter.types.some((t) => includes(p, t))) &&
      (filter.times.length === 0 || filter.times.includes(timeOfDay(p.createdAt))),
  );
}

/** `list` with `value` turned on if it was off, or off if it was on. */
export const toggled = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
