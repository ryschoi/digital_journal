import vision from '../../modules/image-labels';

import { trimScene, type Scene } from './subjects';
import type { Photo } from './types';

export { isOf, SUBJECTS, subjectsOf, type Scene, type Subject } from './subjects';

/** Whether photos can be looked at here: iOS only, and only in a build with the module in it. */
export const canSee = vision !== null;

/**
 * What's in a photo (`jpeg` is base64), worked out on the device. Undefined where that can't be done (Android, web, an
 * older build) or if Vision fails; such photos are looked at again later, where it can be done.
 */
export async function see(jpeg: string): Promise<Scene | undefined> {
  if (!vision) return undefined;
  try {
    return trimScene(await vision.label(jpeg));
  } catch {
    return undefined;
  }
}

/** Photos looked at this session that weren't when they were posted (posted before this was added, or on another device). */
const seen = new WeakMap<Photo, Scene>();

/** What's in a photo, if it's known yet. */
export const sceneOf = (photo: Photo): Scene | undefined => photo.scene ?? seen.get(photo);

/**
 * Looks at a photo posted without its scene, for this session. Like old photos' colours, it isn't saved back to the post:
 * that would re-encrypt and re-upload every old photo post.
 */
export async function seeOld(photo: Photo): Promise<void> {
  if (!canSee || sceneOf(photo)) return;
  const scene = await see(photo.jpeg);
  if (scene) seen.set(photo, scene);
}
