import { oklch } from './palette';

/**
 * The few colours an album cover is mostly made of, for a song card's background. Worked out in OKLCH (see palette.ts): pixels
 * are grouped by hue, each group's colour is its pixels' average, and the groups with the most pixels win, favouring
 * colourful ones a little so a bright patch on a grey cover still comes through. Picked colours are kept apart in hue, so
 * there's more than one shade of the same colour only when that's all the cover has.
 */

/** How colourful a pixel has to be to have a hue; fainter ones count as grey (and black and white). */
const NEUTRAL = 0.035;
/** Hue groups are this many degrees wide. */
const BIN = 30;
/** How much of the cover a colour has to take up to be picked; grey has to take up more. */
const MIN_SHARE = 0.03;
const MIN_NEUTRAL_SHARE = 0.1;
/** How far apart in hue the picked colours are. */
const HUE_APART = 35;
/** The most colours picked. */
const MOST = 3;

/**
 * Picked colours are toned to sit behind the card's light text: no lighter than `LIGHTEST`, no darker than `DARKEST` (a black
 * cover still reads as a colour, not a hole), and no more colourful than `MOST_CHROMA`, so a neon cover doesn't glare.
 */
const DARKEST = 0.26;
const LIGHTEST = 0.5;
const MOST_CHROMA = 0.13;

type Group = { n: number; L: number; a: number; b: number };
type Lch = { L: number; C: number; h: number };

const hueGap = (x: number, y: number) => {
  const d = Math.abs(x - y) % 360;
  return d > 180 ? 360 - d : d;
};

function average(g: Group): Lch {
  const a = g.a / g.n;
  const b = g.b / g.n;
  const h = (Math.atan2(b, a) * 180) / Math.PI;
  return { L: g.L / g.n, C: Math.hypot(a, b), h: h < 0 ? h + 360 : h };
}

/** The cover's main colours (OKLCH), most of it first, from its pixels as RGBA. Empty for a picture with no pixels. */
export function mainColors(rgba: ArrayLike<number>): Lch[] {
  const total = rgba.length / 4;
  if (total === 0) return [];
  const groups: Group[] = Array.from({ length: 360 / BIN }, () => ({ n: 0, L: 0, a: 0, b: 0 }));
  const neutral: Group = { n: 0, L: 0, a: 0, b: 0 };
  for (let i = 0; i < rgba.length; i += 4) {
    const { L, C, h } = oklch(rgba[i], rgba[i + 1], rgba[i + 2]);
    const g = C < NEUTRAL ? neutral : groups[Math.floor(h / BIN) % groups.length];
    const rad = (h * Math.PI) / 180;
    g.n += 1;
    g.L += L;
    g.a += C * Math.cos(rad);
    g.b += C * Math.sin(rad);
  }
  const candidates = groups
    .filter((g) => g.n / total >= MIN_SHARE)
    .map((g) => ({ color: average(g), share: g.n / total }))
    .map((c) => ({ ...c, score: c.share * (0.5 + c.color.C * 5) }))
    .sort((x, y) => y.score - x.score);
  const picked: { color: Lch; share: number }[] = [];
  for (const c of candidates) {
    if (picked.length === MOST) break;
    if (picked.every((p) => hueGap(p.color.h, c.color.h) >= HUE_APART)) picked.push(c);
  }
  // Grey, black or white makes up the rest, when there's a lot of it (or when it's all there is).
  const greyShare = neutral.n / total;
  if (neutral.n > 0 && picked.length < MOST && (greyShare >= MIN_NEUTRAL_SHARE || picked.length === 0)) picked.push({ color: average(neutral), share: greyShare });
  // By how much of the cover each is, so a mostly black cover is mostly black.
  return picked.sort((x, y) => y.share - x.share).map((p) => p.color);
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

const gamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** An OKLCH colour in sRGB (0 to 255 each), or null if it's outside what a screen can show. */
function toRgb({ L, C, h }: Lch): [number, number, number] | null {
  const rad = (h * Math.PI) / 180;
  const A = C * Math.cos(rad);
  const B = C * Math.sin(rad);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  if (rgb.some((v) => v < -0.0005 || v > 1.0005)) return null;
  return rgb.map((v) => Math.round(clamp(gamma(clamp(v, 0, 1)), 0, 1) * 255)) as [number, number, number];
}

/** A colour toned for behind light text (see `LIGHTEST`), as CSS `rgb()`. Made less colourful until a screen can show it. */
export function tone(color: Lch): string {
  const L = clamp(color.L, DARKEST, LIGHTEST);
  let C = Math.min(color.C, MOST_CHROMA);
  let rgb = toRgb({ L, C, h: color.h });
  while (!rgb) {
    C *= 0.9;
    rgb = toRgb({ L, C: C < 0.002 ? 0 : C, h: color.h });
  }
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

/** A cover's main colours, toned for a song card's background, most of it first. */
export const coverTones = (rgba: ArrayLike<number>) => mainColors(rgba).map(tone);
