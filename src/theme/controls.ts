import type { Insets } from 'react-native';

/**
 * The rules every control follows, so buttons look and feel the same across the app.
 *
 * Buttons come in two sizes. `regular` (36pt) is every button you'd reach for: the new post +, header buttons, sheet ✕ and ✓,
 * playback. `small` (28pt) is a button sitting on something else: on a photo, on a tile.
 */
export const BUTTON_SIZE = { regular: 36, small: 28 } as const;
export type ButtonSize = keyof typeof BUTTON_SIZE;

/**
 * Icon sizes.
 * - In a button: `regular` 16, `small` 12 (a little under half the button, so every symbol has the same room round it).
 * - On its own, with no glass round it (the header's grid/map/feed switch): `bare` 20, drawn at a regular weight
 *   rather than semibold, so it doesn't look heavier than the glass buttons' smaller symbols.
 * - Beside text (a row's trailing trash, a menu row's symbol): the text's own font size, so the two line up.
 * - A disclosure chevron after a title: about 0.7× the title's size.
 */
export const ICON_SIZE = { regular: 16, small: 12, bare: 20 } as const;

/** How faded anything tappable gets while it's held down. (List and menu rows shade their background instead, as iOS's do.) */
export const PRESSED_OPACITY = 0.6;
/** How faded a control is when it can't be used yet. */
export const DISABLED_OPACITY = 0.4;

/** Apple's smallest comfortable touch target. */
export const MIN_TOUCH = 44;
/** How far past its edges a control of `size` takes touches, so it reaches MIN_TOUCH. */
export const hitSlopFor = (size: number): Insets | undefined => {
  const d = Math.max(0, (MIN_TOUCH - size) / 2);
  return d ? { top: d, bottom: d, left: d, right: d } : undefined;
};
/** For a text link or bare icon, which is shorter than MIN_TOUCH. */
export const TEXT_HIT_SLOP = 8;
