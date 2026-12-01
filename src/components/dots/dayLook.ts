import { useEffect, useMemo, useState } from 'react';

import { photoUri } from '@/components/feed/PostView';
import { HUES, measureOld, paletteOf, type Hue } from '@/posts/colors';
import type { Day } from '@/posts/days';
import { useTheme } from '@/theme/useTheme';

/** How a day looks on the timeline: how many posts it has, and the colour its photos are mostly, if it has any. */
export type DayLook = { count: number; hue: Hue | null };

/** A hue needs this much of a day's photos (summed) to be the day's colour; white and black need more, to count at all. */
const HUE_FROM = 0.05;
const MONO_FROM = 0.2;

/** The colour a day's photos are mostly: the colour (not white or black) with the most of them, or else white and black if they're mostly that. */
function hueOfDay(day: Day): Hue | null {
  const total: Partial<Record<Hue, number>> = {};
  for (const post of day.posts) {
    if (post.kind !== 'photo') continue;
    for (const photo of post.photos) {
      const palette = paletteOf(photo);
      if (!palette) continue;
      for (const hue of HUES) total[hue] = (total[hue] ?? 0) + (palette[hue] ?? 0);
    }
  }
  let best: Hue | null = null;
  let most = 0;
  for (const hue of HUES) {
    const amount = total[hue] ?? 0;
    if (hue !== 'mono' && amount > most) {
      best = hue;
      most = amount;
    }
  }
  if (best && most >= HUE_FROM) return best;
  return (total.mono ?? 0) >= MONO_FROM ? 'mono' : null;
}

/** How many photos are measured at once, and how long after the page opens it starts (it's slow, and nothing's waiting on it). */
const MEASURE_AT_ONCE = 2;
const MEASURE_AFTER_MS = 1500;

/**
 * How each day looks (see DayLook), by day. Photos posted before colours were stored with them are measured in the background,
 * a few at a time, and the days they're in take on their colour as they are.
 */
export function useDayLooks(days: Day[]): Map<string, DayLook> {
  const [version, setVersion] = useState(0);
  const todo = useMemo(
    () => days.flatMap((d) => d.posts.flatMap((p) => (p.kind === 'photo' ? p.photos : []))).filter((photo) => !paletteOf(photo)),
    [days],
  );
  useEffect(() => {
    if (!todo.length) return;
    let stopped = false;
    const start = setTimeout(async () => {
      for (let i = 0; i < todo.length && !stopped; i += MEASURE_AT_ONCE) {
        await Promise.all(todo.slice(i, i + MEASURE_AT_ONCE).map((photo) => measureOld(photo, photoUri(photo))));
        if (!stopped) setVersion((v) => v + 1);
      }
    }, MEASURE_AFTER_MS);
    return () => {
      stopped = true;
      clearTimeout(start);
    };
  }, [todo]);
  return useMemo(() => {
    // Measured since: read again.
    void version;
    return new Map(days.map((d) => [d.day, { count: d.posts.length, hue: hueOfDay(d) }]));
  }, [days, version]);
}

/** The colour a hue is shown as: the swatches the colour filters use. */
export function useHueColors(): Record<Hue, string> {
  const { colors } = useTheme();
  return useMemo(
    () => ({ red: colors.swatchRed, yellow: colors.swatchYellow, green: colors.swatchGreen, blue: colors.swatchBlue, purple: colors.swatchPurple, mono: colors.swatchWhite }),
    [colors],
  );
}
