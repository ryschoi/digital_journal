/** The colours photos can be filtered by. `mono` is white and black. */
export const HUES = ['red', 'yellow', 'green', 'blue', 'purple', 'mono'] as const;
export type Hue = (typeof HUES)[number];

/** How much of a photo (0 to 1) is each colour. What's left over is greys, browns and other muted colours. */
export type Palette = Partial<Record<Hue, number>>;

/**
 * Colours are judged in OKLab, which is close to how people see them: L is lightness (0 black to 1 white), C is how colourful
 * (chroma), h the hue's angle. Unlike plain saturation, a dark or pale pixel isn't made out to be more colourful than it looks.
 *
 * Each hue, as an angle in OKLCH (red is about 29, orange 60, yellow 105, green 142, cyan 195, blue 265, purple 305, pink 350),
 * and how colourful a pixel has to be to count as it. Warm colours need much more, as wood, skin, beige walls and indoor light
 * are all faintly orange; cool colours count from fainter, as a hazy sky or grass in shade is still plainly blue or green.
 */
const BANDS: { hue: Exclude<Hue, 'mono'>; from: number; to: number; chroma: number }[] = [
  { hue: 'red', from: 10, to: 75, chroma: 0.11 },
  { hue: 'yellow', from: 75, to: 110, chroma: 0.08 },
  { hue: 'green', from: 110, to: 185, chroma: 0.035 },
  { hue: 'blue', from: 185, to: 285, chroma: 0.022 },
  { hue: 'purple', from: 285, to: 370, chroma: 0.06 },
];
/** Black: darker than this. White: lighter than `WHITE`, and less colourful than `GREY`. */
const BLACK = 0.22;
const WHITE = 0.9;
const GREY = 0.03;

/**
 * How much of a photo a colour has to take up to count as one of its colours. White and black need more, as most photos
 * have some shadow or bright sky in them.
 */
const LARGE: Record<Hue, number> = { red: 0.12, yellow: 0.12, green: 0.12, blue: 0.12, purple: 0.12, mono: 0.35 };
/** A photo's own main colour (the one with the most of it, not counting white and black) counts with less than that. */
const MAIN = 0.06;

const linear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** A pixel in OKLCH. */
export function oklch(r: number, g: number, b: number) {
  const lr = linear(r);
  const lg = linear(g);
  const lb = linear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const h = (Math.atan2(B, A) * 180) / Math.PI;
  return { L, C: Math.hypot(A, B), h: h < 0 ? h + 360 : h };
}

/** Which colour a pixel is, if any. */
export function hueOf(r: number, g: number, b: number): Hue | null {
  const { L, C, h } = oklch(r, g, b);
  if (L < BLACK || (L > WHITE && C < GREY)) return 'mono';
  // Pink runs on past 360 into the reds' start.
  const angle = h < 10 ? h + 360 : h;
  const band = BANDS.find((b) => angle >= b.from && angle < b.to);
  return band && C >= band.chroma ? band.hue : null;
}

/** How much of a picture is each colour, from its pixels as RGBA. */
export function paletteOfPixels(rgba: ArrayLike<number>): Palette {
  const counts: Palette = {};
  const pixels = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) {
    const hue = hueOf(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (hue) counts[hue] = (counts[hue] ?? 0) + 1;
  }
  // Rounded, as they're stored with the photo.
  return Object.fromEntries(Object.entries(counts).map(([h, n]) => [h, Math.round((n / pixels) * 100) / 100]));
}

/** Whether `palette` has a large area of `hue`, or `hue` is its main colour. */
export function hasHue(palette: Palette, hue: Hue) {
  const amount = palette[hue] ?? 0;
  if (amount >= LARGE[hue]) return true;
  if (hue === 'mono' || amount < MAIN) return false;
  return HUES.every((other) => other === 'mono' || other === hue || (palette[other] ?? 0) <= amount);
}
