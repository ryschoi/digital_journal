import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useState } from 'react';

import type { Photo } from './types';

/**
 * A thumbnail's longer side, in pixels. The map draws a photo at most 100pt × 1.15 before it switches to the full photo
 * (`SHARP_FROM` in PhotoMap), which is 345px on a 3x screen; the calendar's day cells are far smaller.
 */
export const THUMB_EDGE = 360;
const THUMB_QUALITY = 0.7;

/**
 * Each photo's data URI, made once. Building one copies the whole base64 photo (a few hundred KB), and a new string each
 * render also makes every memo comparison of it read the whole thing.
 */
const fulls = new WeakMap<Photo, string>();
export function fullUri(photo: Photo): string {
  let uri = fulls.get(photo);
  if (uri === undefined) {
    uri = `data:image/jpeg;base64,${photo.jpeg}`;
    fulls.set(photo, uri);
  }
  return uri;
}

/** Thumbnails' data URIs: saved with the photo, or made this session for photos posted before thumbnails were (see `requestThumb`). */
const thumbs = new WeakMap<Photo, string>();

/** A photo's thumbnail as a data URI, if there is one yet. */
export function thumbUri(photo: Photo): string | undefined {
  let uri = thumbs.get(photo);
  if (uri === undefined && photo.thumb) {
    uri = `data:image/jpeg;base64,${photo.thumb}`;
    thumbs.set(photo, uri);
  }
  return uri;
}

/** The size a photo of `width` × `height` is shrunk to for its thumbnail (never grown). */
function thumbSize(width: number, height: number) {
  const k = Math.min(1, THUMB_EDGE / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/**
 * A thumbnail (base64 JPEG) of the picture at `uri` (a file, or a data URI) that is `width` × `height`. It's decoded at the
 * small size to begin with, so the full photo is never held in memory. The file the JPEG is written to on the way is deleted.
 */
export async function makeThumb(uri: string, width: number, height: number): Promise<string> {
  const size = thumbSize(width, height);
  const small = await ImageManipulator.manipulate(uri, { maxWidth: size.width, maxHeight: size.height }).resize(size).renderAsync();
  const saved = await small.saveAsync({ format: SaveFormat.JPEG, compress: THUMB_QUALITY, base64: true });
  forget(saved.uri);
  if (!saved.base64) throw new Error("Couldn't make a thumbnail.");
  return saved.base64;
}

/** Deletes a file the image manipulator wrote, where there's one (on the web it's a blob URL). */
function forget(uri: string) {
  if (!uri.startsWith('file:')) return;
  try {
    new File(uri).delete();
  } catch {
    // Already gone; the cache folder is the system's to clear anyway.
  }
}

/**
 * Photos posted before thumbnails were saved with them get one made here, for this session only, like old photos' colours
 * (colors.ts): saving it back would re-encrypt and re-upload every old photo post. A few at a time, in the order asked for
 * (so what's on screen first); whoever is waiting on one hears when it's ready.
 */
const AT_ONCE = 2;
const waiting = new WeakMap<Photo, Set<() => void>>();
const queue: Photo[] = [];
let running = 0;

export function requestThumb(photo: Photo, ready: () => void): () => void {
  if (thumbUri(photo)) return () => {};
  let listeners = waiting.get(photo);
  if (!listeners) {
    listeners = new Set();
    waiting.set(photo, listeners);
    queue.push(photo);
  }
  listeners.add(ready);
  pump();
  return () => void listeners.delete(ready);
}

function pump() {
  while (running < AT_ONCE && queue.length > 0) {
    const photo = queue.shift()!;
    // Nobody's waiting any more (scrolled away, or the screen closed): it's made when it's asked for again.
    if (!waiting.get(photo)?.size) {
      waiting.delete(photo);
      continue;
    }
    running++;
    makeThumb(fullUri(photo), photo.width, photo.height)
      .then((jpeg) => thumbs.set(photo, `data:image/jpeg;base64,${jpeg}`))
      // Unreadable: it keeps showing the full photo.
      .catch(() => thumbs.set(photo, fullUri(photo)))
      .finally(() => {
        running--;
        const listeners = waiting.get(photo);
        waiting.delete(photo);
        listeners?.forEach((l) => l());
        pump();
      });
  }
}

/** A photo's thumbnail as a data URI, asking for one to be made if it hasn't got one; undefined until it's ready. */
export function useThumbUri(photo: Photo | undefined): string | undefined {
  const [, ready] = useState(0);
  useEffect(() => {
    if (!photo || thumbUri(photo)) return;
    return requestThumb(photo, () => ready((n) => n + 1));
  }, [photo]);
  return photo ? thumbUri(photo) : undefined;
}
