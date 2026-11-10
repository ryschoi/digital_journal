import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { decode } from 'jpeg-js';

import { base64ToBytes } from '@/crypto/encoding';

import { paletteOfPixels, type Palette } from './palette';
import type { Photo } from './types';

export { hasHue, HUES, type Hue, type Palette } from './palette';

/** A photo's colours are read off a copy this many pixels across, which is plenty and quick. */
const SAMPLE = 32;

/** How much of the picture at `uri` (a file, or a data URI) is each colour. */
export async function measure(uri: string): Promise<Palette> {
  // Decoded small to begin with, so the full photo's never held in memory.
  const small = await ImageManipulator.manipulate(uri, { maxWidth: SAMPLE * 2, maxHeight: SAMPLE * 2 })
    .resize({ width: SAMPLE, height: SAMPLE })
    .renderAsync();
  const saved = await small.saveAsync({ format: SaveFormat.JPEG, compress: 1, base64: true });
  if (!saved.base64) return {};
  const { data } = decode(base64ToBytes(saved.base64), { useTArray: true, formatAsRGBA: true });
  return paletteOfPixels(data);
}

/** Photos measured this session that weren't measured when they were posted (posted before this was added). */
const measured = new WeakMap<Photo, Palette>();

/** A photo's colours, if they're known yet. */
export const paletteOf = (photo: Photo): Palette | undefined => photo.palette ?? measured.get(photo);

/** Measures a photo posted before colours were stored with them, for this session. */
export async function measureOld(photo: Photo, uri: string): Promise<void> {
  if (paletteOf(photo)) return;
  try {
    measured.set(photo, await measure(uri));
  } catch {
    // Unreadable: it just never matches a colour.
    measured.set(photo, {});
  }
}
