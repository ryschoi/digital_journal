import type { Photo, PostContent } from './types';

/** How photos picked together become posts: in posts of up to a limit, or a post for each. */
export type Grouping = 'together' | 'each';

/** `items` in runs of at most `size`, in order. */
export function chunk<T>(items: T[], size: number): T[][] {
  const runs: T[][] = [];
  for (let i = 0; i < items.length; i += size) runs.push(items.slice(i, i + size));
  return runs;
}

/**
 * The photo posts for photos picked together, in the order picked. Each is dated by when its (earliest) photo was taken, if
 * any says, so it can start from that date; otherwise it has none, and is dated when it's posted.
 */
export function photoPosts(photos: Photo[], grouping: Grouping, max: number): PostContent[] {
  const runs = grouping === 'each' ? photos.map((p) => [p]) : chunk(photos, max);
  return runs.map((run) => {
    const times = run.flatMap((p) => (p.takenAt === undefined ? [] : [p.takenAt]));
    return { kind: 'photo', photos: run, date: times.length > 0 ? Math.min(...times) : undefined };
  });
}
