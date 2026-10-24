import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync, type ImagePickerResult } from 'expo-image-picker';

/** Big enough for a large widget on a 3x screen. */
const MAX_EDGE = 1200;

export type PickedPhoto = { jpeg: string; width: number; height: number };

/**
 * Shrinks the picked photo to a JPEG. The result is stored inside the day's
 * encrypted entry, so the original never leaves the device.
 */
async function shrink(picked: ImagePickerResult): Promise<PickedPhoto | null> {
  if (picked.canceled || !picked.assets?.length) return null;
  const asset = picked.assets[0];
  const landscape = asset.width >= asset.height;
  const resize = landscape
    ? { width: Math.min(MAX_EDGE, asset.width), height: null }
    : { width: null, height: Math.min(MAX_EDGE, asset.height) };
  const rendered = await ImageManipulator.manipulate(asset.uri).resize(resize).renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
  if (!saved.base64) throw new Error("Couldn't read that photo.");
  return { jpeg: saved.base64, width: saved.width, height: saved.height };
}

/** The system photo picker. */
export async function pickPhoto(): Promise<PickedPhoto | null> {
  return shrink(await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 }));
}

/** The system camera. */
export async function takePhoto(): Promise<PickedPhoto | null> {
  const { granted } = await requestCameraPermissionsAsync();
  if (!granted) throw new Error('To take a photo, allow camera access in Settings.');
  return shrink(await launchCameraAsync({ mediaTypes: ['images'], quality: 1 }));
}
