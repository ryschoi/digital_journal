import { dayKey, parseDayKey } from './days';
import type { PostContent } from './types';

/**
 * What entries held before posts, read only to turn them into posts: a day's
 * board of widgets, or before that, a title and body. Stamps and captions
 * aren't carried over.
 */
type OldWidget = {
  id: string;
  kind: string;
  text?: string;
  jpeg?: string;
  width?: number;
  height?: number;
  url?: string;
  title?: string;
  artist?: string;
  artworkUrl?: string;
  /** Where it sat: `top` (points down) and `col`, or before that a `row`. */
  top?: number;
  row?: number;
  col?: number;
};
export type DayContent = { day: string; widgets: OldWidget[] };
export type TitleBodyContent = { title: string; body: string };
export type OldContent = DayContent | TitleBodyContent;

/** A post made from an old entry. `key` tells it apart from the entry's other posts, the same on every device. */
export type Converted = { key: string; createdAt: number; content: PostContent };

function toPost(w: OldWidget): PostContent | null {
  if (w.kind === 'note' && w.text?.trim()) return { kind: 'note', text: w.text };
  if (w.kind === 'photo' && w.jpeg) return { kind: 'photo', photos: [{ jpeg: w.jpeg, width: w.width ?? 1, height: w.height ?? 1 }] };
  if (w.kind === 'spotify' && w.url) {
    const song = { url: w.url, title: w.title ?? '', ...(w.artist ? { artist: w.artist } : {}), ...(w.artworkUrl ? { artworkUrl: w.artworkUrl } : {}) };
    return { kind: 'song', song };
  }
  return null;
}

/**
 * A day's widgets as posts on that day, in the order the board read (top to
 * bottom, then left to right), so the feed shows them in the same order: the
 * first is the newest. They're timed a second apart from when the day's entry
 * was made, or from noon if that wasn't on the day.
 */
export function postsFromDay({ day, widgets }: DayContent, entryCreatedAt: number): Converted[] {
  const place = (w: OldWidget) => w.top ?? (w.row ?? 0) * 1000;
  const ordered = widgets
    .map((w, i) => ({ w, i }))
    .sort((a, b) => place(a.w) - place(b.w) || (a.w.col ?? 0) - (b.w.col ?? 0) || a.i - b.i)
    .map(({ w }) => ({ w, content: toPost(w) }))
    .filter((x): x is { w: OldWidget; content: PostContent } => x.content !== null);
  const noon = parseDayKey(day).getTime() + 12 * 60 * 60 * 1000;
  const last = entryCreatedAt + ordered.length * 1000;
  const base = dayKey(entryCreatedAt) === day && dayKey(last) === day ? entryCreatedAt : noon;
  return ordered.map(({ w, content }, i) => ({ key: w.id, createdAt: base + (ordered.length - 1 - i) * 1000, content }));
}

export function postsFromOld(content: OldContent, entryCreatedAt: number): Converted[] {
  if ('widgets' in content) return postsFromDay(content, entryCreatedAt);
  const text = [content.title, content.body].filter(Boolean).join('\n\n');
  return text ? [{ key: 'note', createdAt: entryCreatedAt, content: { kind: 'note', text } }] : [];
}
