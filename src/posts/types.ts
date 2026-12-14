import type { Palette } from './palette';
import type { SongInfo } from './song';
import type { Scene } from './subjects';

/**
 * A post is one note, song or set of photos, posted whenever. Songs and photos
 * can have a note written with them. Everything here lives inside the post's
 * encrypted blob (see posts.ts), so new kinds can be added without any server
 * changes. A post's date is when it was created, unless it was set to another (`date`).
 */
/** The date a post was set to, when it isn't the one it was posted on (epoch ms). Kept in the blob, as the server pins `created_at`. */
type Dated = { date?: number };

export type Photo = {
  /** JPEG, base64, resized on the device before it's stored. */
  jpeg: string;
  /**
   * A small copy (base64 JPEG, at most THUMB_EDGE across; see thumbs.ts), for where photos are drawn small and many at once:
   * the map and the calendar. Missing on photos posted before this was added; they get one made each session.
   */
  thumb?: string;
  width: number;
  height: number;
  /** When it was taken (epoch ms), from the photo's own data when it was picked. Missing on photos added before this, and ones without it. */
  takenAt?: number;
  /**
   * How much of it is each colour, for filtering by colour. Missing on photos posted before this was added. (An older
   * `colors`, measured a different way, may also be in some photos' entries; it's ignored.)
   */
  palette?: Palette;
  /** What's in it (food, people, and so on), for sorting by subject. Only photos picked on iOS have one; see `scene.ts`. */
  scene?: Scene;
};

export type NotePost = Dated & {
  kind: 'note';
  text: string;
  /** A song to go with it, shown above the words. */
  song?: SongInfo;
};
export type SongPost = Dated & {
  kind: 'song';
  song: SongInfo;
  note?: string;
  /** A small cover beside the title, or a large one above it. Missing means small. */
  size?: SongSize;
};
export type SongSize = 'default' | 'large';
export type PhotoPost = Dated & {
  kind: 'photo';
  photos: Photo[];
  note?: string;
  /** Where they were taken, as typed: a place name, not coordinates. */
  location?: string;
  /** A song to go with them, shown above the photos. */
  song?: SongInfo;
};

export type PostContent = NotePost | SongPost | PhotoPost;
export type PostKind = PostContent['kind'];

export type Post = PostContent & {
  id: string;
  /** The post's date (epoch ms): when it was posted, or the date it was set to. Its day is this, in the device's time zone. */
  createdAt: number;
  updatedAt: number;
};

/** The text a post carries: a note's own text, or the note written with a song or photos. */
export const textOf = (p: PostContent) => (p.kind === 'note' ? p.text : (p.note ?? ''));

/** Just what a post says, without its id and times. */
export function contentOf(p: Post): PostContent {
  if (p.kind === 'note') return { kind: 'note', text: p.text, song: p.song, date: p.date };
  if (p.kind === 'song') return { kind: 'song', song: p.song, note: p.note, size: p.size, date: p.date };
  return { kind: 'photo', photos: p.photos, note: p.note, location: p.location, song: p.song, date: p.date };
}

/** A song post, or a song with some photos or a note (as if posted on its own, with the photos' note or the note's words, and the same id). */
export type SongOf = SongPost & Omit<Post, keyof PostContent>;

/** Every song in `posts`, in the same order: song posts, and the songs added to photos and notes. For the Songs page and collections. */
export function songsOf(posts: Post[]): SongOf[] {
  return posts.flatMap((p): SongOf[] => {
    if (p.kind === 'song') return [p];
    if (p.kind === 'photo' && p.song) return [{ kind: 'song', song: p.song, note: p.note, id: p.id, createdAt: p.createdAt, updatedAt: p.updatedAt }];
    if (p.kind === 'note' && p.song) return [{ kind: 'song', song: p.song, note: p.text, id: p.id, createdAt: p.createdAt, updatedAt: p.updatedAt }];
    return [];
  });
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
/** `smart`: a premade one, its posts picked by a rule rather than by you (see smartCollections.ts): not saved, so not editable. */
export type Collection = CollectionContent & { id: string; createdAt: number; updatedAt: number; smart?: true };
