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
];

/** Whether a post has a picture to be a cover: photos, or a song's album cover. */
const pictured = (p: Post) => p.kind === 'photo' || (p.kind === 'song' && !!p.song.artworkUrl);

/**
 * The premade collections that have something in them, from `posts`, in the order above. Each one's cover is a post not
 * already in one before it (so "This past month" shows one from before this past week), its newest with a picture; failing
 * that, any with a picture that isn't already a cover; failing that, its newest with a picture, as a collection's usually is.
 */
export function smartCollections(posts: Post[], now: Date = new Date()): Collection[] {
  const newestFirst = [...posts].sort((a, b) => b.createdAt - a.createdAt);
  const before = new Set<string>();
  const covers = new Set<string>();
  return RULES.flatMap((rule) => {
    const inIt = newestFirst.filter((p) => rule.has(p, now));
    if (inIt.length === 0) return [];
    const withPicture = inIt.filter(pictured);
    const coverPost =
      withPicture.find((p) => !before.has(p.id)) ?? withPicture.find((p) => !covers.has(p.id)) ?? withPicture[0];
    inIt.forEach((p) => before.add(p.id));
    if (coverPost) covers.add(coverPost.id);
    return [
      {
        kind: 'collection' as const,
        id: `${SMART_PREFIX}${rule.id}`,
        name: rule.name,
        postIds: inIt.map((p) => p.id),
        ...(coverPost ? { cover: { postId: coverPost.id, ...(coverPost.kind === 'photo' ? { photo: 0 } : {}) } } : {}),
        createdAt: 0,
        updatedAt: 0,
        smart: true as const,
      },
    ];
  });
}
