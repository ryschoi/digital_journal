/**
 * A day's entry is a grid of widgets, like the iOS Today View. Everything here
 * lives inside the entry's encrypted blob (see src/entries/entries.ts).
 */
/** `xs` is a short half-width strip, only for songs. */
export type WidgetSize = 'xs' | 'small' | 'medium' | 'large';

/**
 * Where a widget sits: in a column across, and at `top` points down. Missing
 * `top` means it was saved when widgets sat in rows (`row`) and it's given a
 * `top` on load; missing `col` means it was saved before even that.
 */
type Placement = { row?: number; col?: number; top?: number };

export type NoteWidget = Placement & {
  id: string;
  kind: 'note';
  size: WidgetSize;
  text: string;
  /** False for text straight on the board, without the card. Missing means boxed. */
  boxed?: boolean;
  /** See `hasFreeHeight`. */
  boardHeight?: number;
};

export type PhotoWidget = Placement & {
  id: string;
  kind: 'photo';
  size: WidgetSize;
  /** JPEG, base64, resized on the device before it's stored. */
  jpeg: string;
  width: number;
  height: number;
  /** See `hasFreeHeight`. */
  boardHeight?: number;
};

/**
 * Stickers aren't in the grid: they float where they're dropped, on top of other
 * widgets, at `x`/`y` points (their top-left) on the canvas. They come in one size.
 */
type Floating = { x?: number; y?: number };

/** A photo framed as a postage stamp, the size of a small widget. */
export type StampWidget = Floating & {
  id: string;
  kind: 'stamp';
  size: WidgetSize;
  /** JPEG, base64, resized on the device before it's stored. */
  jpeg: string;
  width: number;
  height: number;
};

/** A short line of text on a white or black strip, sized to fit it (see caption.ts). */
export type CaptionWidget = Floating & {
  id: string;
  kind: 'caption';
  /** Not used for its size; always 'xs'. */
  size: WidgetSize;
  text: string;
  tone: 'white' | 'black';
};

/** A song, album or playlist from Spotify or Apple Music. Kept as `spotify` so saved entries still load. */
export type SpotifyWidget = Placement & {
  id: string;
  kind: 'spotify';
  size: WidgetSize;
  url: string;
  title: string;
  artist?: string;
  artworkUrl?: string;
};

export type Widget = NoteWidget | PhotoWidget | StampWidget | CaptionWidget | SpotifyWidget;
export type WidgetKind = Widget['kind'];
export type StickerWidget = StampWidget | CaptionWidget;
/** Widgets that sit in the grid's cells; stickers float over it. */
export type GridWidget = Exclude<Widget, StickerWidget>;
export const onGrid = (w: Widget): w is GridWidget => w.kind !== 'stamp' && w.kind !== 'caption';

/**
 * Notes and photos can be stretched to any height while they're full width:
 * `boardHeight` is that height in points. Missing means the size's own height,
 * and it's ignored at half width, where they keep the small size.
 */
export const hasFreeHeight = (w: Widget): w is NoteWidget | PhotoWidget => w.kind === 'note' || w.kind === 'photo';

const ALL_SIZES: WidgetSize[] = ['xs', 'small', 'medium', 'large'];

/** Sizes a kind of widget comes in, smallest first. */
export function sizesFor(kind: WidgetKind): WidgetSize[] {
  if (kind === 'spotify') return ALL_SIZES;
  if (kind === 'stamp') return ['small'];
  if (kind === 'caption') return ['xs'];
  return ALL_SIZES.filter((s) => s !== 'xs');
}
