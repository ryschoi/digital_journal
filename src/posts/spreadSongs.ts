/**
 * Puts a collection's photos in the order to step or tour through them so the music doesn't change too often: the photos
 * that come with a song are spread out, with the photos that have none between them (the music plays on through those).
 *
 * `items` are in time order. A post's photos always stay together, in their order; and posts that carry the same song are
 * kept together too, since the song carries on through them rather than starting again. Everything else stays in time order,
 * photos with songs and without alike. Spaced by how many photos there are, not how many posts.
 */
export function spreadSongs<T extends { postId: string }>(items: T[], songOf: (postId: string) => string | undefined): T[] {
  // A post's photos together, posts in order of their first photo.
  const posts = new Map<string, T[]>();
  for (const item of items) posts.set(item.postId, [...(posts.get(item.postId) ?? []), item]);

  // Posts with the same song, together (after the first of them), into one block each; posts with none are blocks of one.
  const blocks: { song?: string; items: T[] }[] = [];
  const bySong = new Map<string, { song?: string; items: T[] }>();
  for (const [postId, photos] of posts) {
    const song = songOf(postId);
    const block = song ? bySong.get(song) : undefined;
    if (block) block.items.push(...photos);
    else {
      const made = { song, items: [...photos] };
      blocks.push(made);
      if (song) bySong.set(song, made);
    }
  }

  const withSong = blocks.filter((b) => b.song);
  const without = blocks.filter((b) => !b.song);
  if (!withSong.length || !without.length) return blocks.flatMap((b) => b.items);

  // Each song block goes in once this many photos have gone before it, so they're evenly spread, the first not at the very start.
  const gap = items.length / withSong.length;
  const out: T[] = [];
  let k = 0;
  while (k < withSong.length || without.length) {
    const due = k < withSong.length && (out.length >= (k + 0.5) * gap || !without.length);
    const next = due ? withSong[k++] : without.shift();
    if (next) out.push(...next.items);
  }
  return out;
}
