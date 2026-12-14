import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  type ImagePickerAsset,
  type ImagePickerResult,
} from 'expo-image-picker';

import { measure } from './colors';
import { see } from './scene';
import { makeThumb } from './thumbs';
import type { Photo } from './types';

/** Big enough for a full-width photo on a 3x screen. */
const MAX_EDGE = 1200;
/** The most photos one post holds. */
export const MAX_PHOTOS = 10;
/** The most photos that can be picked at once to post (as one post of up to MAX_PHOTOS, or as many). */
export const BULK_PHOTOS = 30;
/** How many are shrunk at once: each is a full-size decode, so a big pick done all together can run the phone out of memory. */
const SHRINK_AT_ONCE = 4;

/**
 * When a picked photo was taken, from its EXIF (`2024:05:01 13:22:10`, in the camera's local time, or with an offset when it has one).
 * Undefined if it has none.
 */
function takenAt(asset: ImagePickerAsset): number | undefined {
  const exif = asset.exif as Record<string, unknown> | null | undefined;
  const raw = exif?.DateTimeOriginal ?? exif?.DateTimeDigitized;
  const m = typeof raw === 'string' ? /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(raw) : null;
  if (!m) return undefined;
  const [y, mo, d, h, mi, sec] = m.slice(1).map(Number);
  const offset = typeof exif?.OffsetTimeOriginal === 'string' ? /^([+-])(\d{2}):(\d{2})$/.exec(exif.OffsetTimeOriginal) : null;
  const t = offset
    ? Date.UTC(y, mo - 1, d, h, mi, sec) - (offset[1] === '-' ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) * 60000
    : new Date(y, mo - 1, d, h, mi, sec).getTime();
  return Number.isNaN(t) ? undefined : t;
}

/**
 * Shrinks a picked photo to a JPEG. The result is stored inside the post's
 * encrypted entry, so the original never leaves the device.
 */
async function shrink(asset: ImagePickerAsset): Promise<Photo> {
  const landscape = asset.width >= asset.height;
  const resize = landscape
    ? { width: Math.min(MAX_EDGE, asset.width), height: null }
    : { width: null, height: Math.min(MAX_EDGE, asset.height) };
  const rendered = await ImageManipulator.manipulate(asset.uri).resize(resize).renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
  if (!saved.base64) throw new Error("Couldn't read that photo.");
  // Its colours, what's in it and its thumbnail go in the encrypted entry with it; if any can't be worked out, it's done again later.
  const [palette, scene, thumb] = await Promise.all([
    measure(saved.uri).catch(() => undefined),
    see(saved.base64),
    makeThumb(saved.uri, saved.width, saved.height).catch(() => undefined),
  ]);
  return { jpeg: saved.base64, thumb, width: saved.width, height: saved.height, palette, scene, takenAt: takenAt(asset) };
}

async function shrinkAll(picked: ImagePickerResult): Promise<Photo[]> {
  if (picked.canceled) return [];
  const assets = picked.assets ?? [];
  const photos: Photo[] = [];
  for (let i = 0; i < assets.length; i += SHRINK_AT_ONCE) {
    photos.push(...(await Promise.all(assets.slice(i, i + SHRINK_AT_ONCE).map(shrink))));
  }
  return photos;
}

/** The system photo picker, for up to `limit` photos, in the order they were picked. Empty if cancelled. */
export async function pickPhotos(limit = MAX_PHOTOS): Promise<Photo[]> {
  return shrinkAll(
    await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: limit, orderedSelection: true, exif: true }),
  );
}

/** The system camera. Empty if cancelled. */
export async function takePhoto(): Promise<Photo[]> {
  const { granted } = await requestCameraPermissionsAsync();
  if (!granted) throw new Error('To take a photo, allow camera access in Settings.');
  return shrinkAll(await launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: true }));
}
