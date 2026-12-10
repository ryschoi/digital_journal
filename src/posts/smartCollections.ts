import type { Collection, Post } from './types';

/** A premade collection's id starts with this, so it can't be mistaken for one you made. */
export const SMART_PREFIX = 'smart:';

/**
 * The premade collections: each is a rule, and its posts are whichever of yours fit it right now. They're worked out from
 * your posts as they are, never saved, so nothing in them is added or removed by hand and they can't be renamed or deleted.
 */
const RULES: { id: string; name: string; has: (post: Post, now: Date) => boolean }[] = [
  {
    id: 'past-week',
    name: 'This past week',
    has: (post, now) => post.createdAt >= now.getTime() - 7 * 24 * 60 * 60 * 1000 && post.createdAt <= now.getTime(),
  },
  {
    id: 'past-month',
    name: 'This past month',
    has: (post, now) => {
      const since = new Date(now);
      since.setMonth(since.getMonth() - 1);
      return post.createdAt >= since.getTime() && post.createdAt <= now.getTime();
    },
  },
  // Posted any time before noon (in the phone's time zone).
  { id: 'morning', name: 'Morning time', has: (post) => new Date(post.createdAt).getHours() < 12 },
];

/** The premade collections that have something in them, from `posts`, in the order above. */
export function smartCollections(posts: Post[], now: Date = new Date()): Collection[] {
  return RULES.flatMap((rule) => {
    const postIds = posts.filter((p) => rule.has(p, now)).map((p) => p.id);
    if (postIds.length === 0) return [];
    return [{ kind: 'collection' as const, id: `${SMART_PREFIX}${rule.id}`, name: rule.name, postIds, createdAt: 0, updatedAt: 0, smart: true as const }];
  });
}
