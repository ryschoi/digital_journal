import type { SongInfo } from './song';
import { songsOf, textOf, type Photo, type Post } from './types';

/**
 * Playing a collection back (see the play screen): its photos one at a time, oldest first, so it unfolds in the order it
 * happened. What was written comes back over the photos from around then, and the song that was playing then plays under them.
 */
export type Frame = {
  key: string;
  postId: string;
  photo: Photo;
  /** When its post was posted. */
  at: number;
  /** What was written then: the photos' own note, and notes (or songs' notes) posted nearest this photo in time. */
  words: string[];
  /** The song by then: the latest posted at or before it, or, before any, the first one in the collection. */
  song?: SongInfo;
  /** How long it's shown: long enough to look, and longer the more there is to read. */
  ms: number;
};

/** How long a photo's shown with nothing to read, and how much longer for each letter to read, up to `MAX_READ_MS`. */
export const LOOK_MS = 4500;
const READ_MS_PER_CHAR = 55;
const MAX_READ_MS = 7000;

/** The frames for `posts` (any order), oldest first. Posts without photos aren't frames of their own: see `words`, `song`. */
export function framesOf(posts: Post[]): Frame[] {
  const oldestFirst = [...posts].sort((a, b) => a.createdAt - b.createdAt);
  const frames: Frame[] = oldestFirst.flatMap((p) =>
    p.kind === 'photo'
      ? p.photos.map((photo, i) => ({
          key: `${p.id}-${i}`,
          postId: p.id,
          photo,
          at: p.createdAt,
          words: i === 0 && p.note?.trim() ? [p.note.trim()] : [],
          ms: 0,
        }))
      : [],
  );
  if (frames.length === 0) return [];

  // Notes, and what was written with songs, come back on the photo nearest them in time (the earlier one, if it's a tie).
  for (const p of oldestFirst) {
    if (p.kind === 'photo') continue;
    const words = textOf(p).trim();
    if (!words) continue;
    let nearest = frames[0];
    for (const f of frames) if (Math.abs(f.at - p.createdAt) < Math.abs(nearest.at - p.createdAt)) nearest = f;
    nearest.words.push(words);
  }

  const songs = songsOf(oldestFirst);
  for (const f of frames) {
    const playing = songs.filter((s) => s.createdAt <= f.at).at(-1) ?? songs[0];
    f.song = playing?.song;
    const letters = f.words.reduce((n, w) => n + w.length, 0);
    f.ms = LOOK_MS + Math.min(MAX_READ_MS, letters * READ_MS_PER_CHAR);
  }
  return frames;
}
