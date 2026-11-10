import type { Palette } from './palette';
import type { SongInfo } from './song';

/**
 * A post is one note, song or set of photos, posted whenever. Songs and photos
 * can have a note written with them. Everything here lives inside the post's
 * encrypted blob (see posts.ts), so new kinds can be added without any server
 * changes. A post's date is when it was created, and it never changes.
 */
export type Photo = {
  /** JPEG, base64, resized on the device before it's stored. */
  jpeg: string;
  width: number;
  height: number;
  /**
   * How much of it is each colour, for filtering by colour. Missing on photos posted before this was added. (An older
   * `colors`, measured a different way, may also be in some photos' entries; it's ignored.)
   */
  palette?: Palette;
};

export type NotePost = { kind: 'note'; text: string };
export type SongPost = {
  kind: 'song';
  song: SongInfo;
  note?: string;
  /** A small cover beside the title, or a large one above it. Missing means small. */
  size?: SongSize;
};
export type SongSize = 'default' | 'large';
export type PhotoPost = {
  kind: 'photo';
  photos: Photo[];
  note?: string;
  /** Where they were taken, as typed: a place name, not coordinates. */
  location?: string;
};

export type PostContent = NotePost | SongPost | PhotoPost;
export type PostKind = PostContent['kind'];

export type Post = PostContent & {
  id: string;
  /** When it was posted (epoch ms). Its day is this, in the device's time zone. */
  createdAt: number;
  updatedAt: number;
};

/** The text a post carries: a note's own text, or the note written with a song or photos. */
export const textOf = (p: PostContent) => (p.kind === 'note' ? p.text : (p.note ?? ''));

/** Just what a post says, without its id and times. */
export function contentOf(p: Post): PostContent {
  if (p.kind === 'note') return { kind: 'note', text: p.text };
  if (p.kind === 'song') return { kind: 'song', song: p.song, note: p.note, size: p.size };
  return { kind: 'photo', photos: p.photos, note: p.note, location: p.location };
}

/**
 * A collection: posts gathered under a name, as many as you like, a post in as many as you like. It's an entry of its own
 * holding its posts' ids (not the posts), encrypted like a post, so the server can't tell it from one.
 */
export type CollectionContent = {
  kind: 'collection';
  name: string;
  postIds: string[];
  /** The picture chosen for its cover. Missing means the newest picture in it. */
  cover?: CoverPick;
};
/** A collection's cover: a photo post and which of its photos, or a song post (no `photo`), for its album cover. */
export type CoverPick = { postId: string; photo?: number };
export type Collection = CollectionContent & { id: string; createdAt: number; updatedAt: number };
