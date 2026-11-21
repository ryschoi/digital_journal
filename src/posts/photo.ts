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
import type { Photo } from './types';

/** Big enough for a full-width photo on a 3x screen. */
const MAX_EDGE = 1200;
/** The most photos one post holds. */
export const MAX_PHOTOS = 10;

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
  // Its colours and what's in it go in the encrypted entry with it; if either can't be worked out, it's done again later.
  const [palette, scene] = await Promise.all([measure(saved.uri).catch(() => undefined), see(saved.base64)]);
  return { jpeg: saved.base64, width: saved.width, height: saved.height, palette, scene };
}

const shrinkAll = async (picked: ImagePickerResult) => (picked.canceled ? [] : Promise.all((picked.assets ?? []).map(shrink)));

/** The system photo picker, for up to `limit` photos, in the order they were picked. Empty if cancelled. */
export async function pickPhotos(limit = MAX_PHOTOS): Promise<Photo[]> {
  return shrinkAll(
    await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: limit, orderedSelection: true }),
  );
}

/** The system camera. Empty if cancelled. */
export async function takePhoto(): Promise<Photo[]> {
  const { granted } = await requestCameraPermissionsAsync();
  if (!granted) throw new Error('To take a photo, allow camera access in Settings.');
  return shrinkAll(await launchCameraAsync({ mediaTypes: ['images'], quality: 1 }));
}
