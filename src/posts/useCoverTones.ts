import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { decode } from 'jpeg-js';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { base64ToBytes } from '@/crypto/encoding';

import { coverTones } from './coverTones';

/** A cover's colours are read off a copy this many pixels across, which is plenty and quick. */
const SAMPLE = 32;

/** Covers' colours, by artwork URL, worked out this session: as they're being read, and once they're known (for drawing at once). */
const reading = new Map<string, Promise<string[]>>();
const known = new Map<string, string[]>();

async function read(url: string): Promise<string[]> {
  // Native: from expo-image's own cache (it's the picture already on the card), decoded small. Web: straight from the URL.
  const source = Platform.OS === 'web' ? url : await Image.loadAsync(url, { maxWidth: SAMPLE * 2, maxHeight: SAMPLE * 2 });
  const small = await ImageManipulator.manipulate(source).resize({ width: SAMPLE, height: SAMPLE }).renderAsync();
  const saved = await small.saveAsync({ format: SaveFormat.JPEG, compress: 1, base64: true });
  if (!saved.base64) return [];
  const { data } = decode(base64ToBytes(saved.base64), { useTArray: true, formatAsRGBA: true });
  return coverTones(data);
}

/** Starts reading a cover's colours, if they aren't known or being read. A cover that can't be read has none. */
function load(url: string): Promise<string[]> {
  let p = reading.get(url);
  if (!p) {
    p = read(url).catch(() => []);
    void p.then((tones) => known.set(url, tones));
    reading.set(url, p);
  }
  return p;
}

/**
 * The main colours of the cover at `url` (see coverTones.ts), toned for behind light text, most of it first. Empty until
 * they're read (at once, for a cover read before this session), and for no cover or one that can't be read. Nothing leaves
 * the device: the cover's the one already downloaded to show.
 */
export function useCoverTones(url: string | undefined): string[] {
  const [tones, setTones] = useState<{ url?: string; tones: string[] }>(() => ({ url, tones: (url && known.get(url)) || [] }));
  useEffect(() => {
    if (!url) return;
    let live = true;
    void load(url).then((t) => live && setTones({ url, tones: t }));
    return () => {
      live = false;
    };
  }, [url]);
  // A different cover's colours aren't shown while this one's are read.
  if (tones.url !== url) return (url && known.get(url)) || [];
  return tones.tones;
}
