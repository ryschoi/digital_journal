import { captionSize } from './caption';
import { hasFreeHeight, onGrid, sizesFor, type GridWidget, type StickerWidget, type Widget, type WidgetSize } from './types';

/**
 * The day is two columns wide, as on the Home Screen, and extends down as far
 * as it's used. Across, widgets sit in a column (or both); down, they can sit
 * at any height, at least GAP apart, and never on top of each other.
 *
 * Columns are the width of a small widget.
 *
 * Sizes are fixed points (from Figma, Capstone process book) so a layout looks
 * the same on every phone:
 *   xs     167×60   1 column, song only (58:280)
 *   small  167×167  1 column
 *   medium 346×137  2 columns (63:297, 63:299)
 *   large  346×346  2 columns
 *
 * Full-width notes and photos can also be any height in FREE_HEIGHT (see
 * `hasFreeHeight`).
 *
 * Stickers (stamps, captions) aren't in the grid: they float on top, wherever
 * they're dropped. Across, what you see of them stays within the grid's two
 * columns (give or take STICKER_SLACK); down, they can go as far as you like, and
 * the canvas grows to fit.
 */
export const GAP = 12;
export const RADIUS = 16;
const COLUMN = 167;
const PITCH = COLUMN + GAP;
export const COLUMNS = 2;

const SIZES: Record<WidgetSize, { width: number; height: number; span: number }> = {
  xs: { width: COLUMN, height: 60, span: 1 },
  small: { width: COLUMN, height: COLUMN, span: 1 },
  medium: { width: COLUMN * 2 + GAP, height: 137, span: 2 },
  large: { width: COLUMN * 2 + GAP, height: COLUMN * 2 + GAP, span: 2 },
};

export const sizeOf = (size: WidgetSize) => SIZES[size];

/** How far a full-width note or photo can be stretched, in points. */
export const FREE_HEIGHT = { min: 80, max: 700 };

/** A widget's size on the board: its size's, or a full-width note or photo's own height. */
export function sizeOfWidget(w: Widget) {
  const preset = SIZES[w.size];
  if (hasFreeHeight(w) && preset.span === COLUMNS && w.boardHeight !== undefined) return { ...preset, height: w.boardHeight };
  return preset;
}

const nearest = (sizes: WidgetSize[], distance: (s: { width: number; height: number }) => number) =>
  sizes.reduce((best, s) => (distance(SIZES[s]) < distance(SIZES[best]) ? s : best));

/**
 * The widget resized for a corner dragged to `width`×`height`: whichever of its
 * sizes is nearest. A note or photo picks half or full width first; at full
 * width it takes that height exactly (within FREE_HEIGHT), at half it's small.
 */
export function resizeTo(w: Widget, width: number, height: number): Widget {
  const sizes = sizesFor(w.kind);
  if (!hasFreeHeight(w)) return { ...w, size: nearest(sizes, (s) => (s.width - width) ** 2 + (s.height - height) ** 2) };
  const full = Math.abs(width - SIZES.large.width) < Math.abs(width - COLUMN);
  if (!full) {
    const half = sizes.filter((s) => SIZES[s].span === 1);
    return { ...w, size: nearest(half, (s) => (s.height - height) ** 2), boardHeight: undefined };
  }
  const boardHeight = Math.round(Math.min(Math.max(height, FREE_HEIGHT.min), FREE_HEIGHT.max));
  // Kept as the nearest of the full-width sizes, for anything that only reads `size`.
  const size = nearest(
    sizes.filter((s) => SIZES[s].span === COLUMNS),
    (s) => Math.abs(s.height - boardHeight),
  );
  return { ...w, size, boardHeight };
}


export type Rect = { x: number; y: number; width: number; height: number };

// A wide widget in the right column (say, mid-resize) shifts left so it stays on screen.
const colOf = (w: GridWidget) => Math.min(Math.max(w.col ?? 0, 0), COLUMNS - SIZES[w.size].span);
const shareColumn = (a: GridWidget, b: GridWidget) =>
  colOf(a) < colOf(b) + SIZES[b.size].span && colOf(b) < colOf(a) + SIZES[a.size].span;

/**
 * Where each grid widget is drawn: in its column, at its `top`, unless that
 * would put it on (or within GAP of) one already settled in the same column,
 * in which case it goes just below. Widgets settle top first, except `first`,
 * which keeps its place: a widget that grows pushes what it now covers down.
 */
function settle(widgets: GridWidget[], first?: string): Record<string, Rect> {
  const order = [...widgets].sort((a, b) => Number(b.id === first) - Number(a.id === first) || (a.top ?? 0) - (b.top ?? 0));
  const rects: Record<string, Rect> = {};
  const done: GridWidget[] = [];
  for (const w of order) {
    const { width, height } = sizeOfWidget(w);
    let y = Math.max(0, w.top ?? 0);
    // Each step only moves down, past one widget, so this ends.
    for (let moved = true; moved; ) {
      moved = false;
      for (const o of done) {
        const r = rects[o.id];
        if (shareColumn(w, o) && y < r.y + r.height + GAP && y + height + GAP > r.y) {
          y = r.y + r.height + GAP;
          moved = true;
        }
      }
    }
    rects[w.id] = { x: colOf(w) * PITCH, y, width, height };
    done.push(w);
  }
  return rects;
}

/** Stores where grid widgets are drawn as where they are, so nothing is left overlapping. */
function settled(all: Widget[], first?: string): Widget[] {
  const rects = settle(all.filter(onGrid), first);
  return all.map((w) => (onGrid(w) ? { ...w, col: colOf(w), top: rects[w.id].y, row: undefined } : w));
}

/** How far a sticker may hang past either side of the grid. */
export const STICKER_SLACK = 10;
/** The stamp's paper is 84×114 (Figma 67:401), scaled to the full height of its small cell and centered across it. */
const STAMP_PAPER = { width: (COLUMN * 84) / 114, height: COLUMN };
const STAMP_INSET = (COLUMN - STAMP_PAPER.width) / 2;

export const GRID_WIDTH = COLUMNS * PITCH - GAP;

/** A sticker's size, and how far in from its left edge what you see of it starts (a stamp's paper is narrower than its cell). */
function stickerShape(w: StickerWidget) {
  if (w.kind === 'caption') return { ...captionSize(w.text), inset: 0, visible: captionSize(w.text).width };
  return { ...SIZES[w.size], inset: STAMP_INSET, visible: STAMP_PAPER.width };
}

/** A sticker's position, moved just enough to keep it across the grid's columns and below the top of the canvas. */
function keepStickerIn(w: StickerWidget, x: number, y: number) {
  const { inset, visible } = stickerShape(w);
  const left = Math.min(Math.max(x + inset, -STICKER_SLACK), GRID_WIDTH + STICKER_SLACK - visible);
  return { x: left - inset, y: Math.max(0, y) };
}

/** Where each widget is drawn, and how big the used area is (stamps included). `first` is a widget being resized. */
export function layout(all: Widget[], first?: string): { rects: Record<string, Rect>; width: number; height: number } {
  const rects = settle(all.filter(onGrid), first);
  let width = 0;
  let height = 0;
  for (const r of Object.values(rects)) {
    width = Math.max(width, r.x + r.width);
    height = Math.max(height, r.y + r.height);
  }
  for (const w of all) {
    if (onGrid(w)) continue;
    const { width: sw, height: sh } = stickerShape(w);
    rects[w.id] = { ...keepStickerIn(w, w.x ?? 0, w.y ?? 0), width: sw, height: sh };
    height = Math.max(height, rects[w.id].y + sh);
  }
  return { rects, width, height };
}

/**
 * Moves a widget to where it's dropped (its top-left): into the nearest column,
 * at that height, or the nearest height there with room for it. A sticker stays
 * where it's dropped, kept across the grid's columns.
 */
export function place(widgets: Widget[], id: string, x: number, y: number): Widget[] {
  const target = widgets.find((w) => w.id === id);
  if (!target) return widgets;
  if (!onGrid(target)) {
    const at = keepStickerIn(target, x, y);
    return widgets.map((w) => (w.id === id ? { ...target, ...at } : w));
  }
  const moved = { ...target, col: Math.min(Math.max(Math.round(x / PITCH), 0), COLUMNS - SIZES[target.size].span) };
  const { height } = sizeOfWidget(moved);
  const rest = widgets.filter((w): w is GridWidget => onGrid(w) && w.id !== id);
  const rects = settle(rest);
  // Tops where the widget would touch (or come within GAP of) another in its columns.
  const blocked = rest.filter((o) => shareColumn(moved, o)).map((o) => ({ from: rects[o.id].y - height - GAP, to: rects[o.id].y + rects[o.id].height + GAP }));
  const fits = (top: number) => top >= 0 && blocked.every((b) => top <= b.from || top >= b.to);
  const want = Math.max(0, y);
  const candidates = [want, 0, ...blocked.flatMap((b) => [b.from, b.to])].filter(fits);
  const top = candidates.reduce((best, t) => (Math.abs(t - want) < Math.abs(best - want) ? t : best));
  return settled(widgets.map((w) => (w.id === id ? { ...moved, top } : w)), id);
}

/** After a widget grows, pushes anything it now covers down below it. */
export function makeRoom(all: Widget[], id: string): Widget[] {
  return settled(all, id);
}

/**
 * Gives a `top` to widgets saved when they sat in rows, where those rows put
 * them, so older days look the same. Before rows, widgets went in a two-column
 * order: two one-column widgets per row, wide ones on their own row.
 */
export function withPositions(all: Widget[]): Widget[] {
  const legacy = all.filter((w): w is GridWidget => onGrid(w) && w.top === undefined);
  if (legacy.length === 0) return settled(all);
  const inRows = withCells(legacy);
  const tops = rowTops(inRows, rowCount(inRows));
  const byId = new Map(inRows.map((w) => [w.id, { ...w, top: tops[cellOf(w).row] }]));
  return settled(all.map((w) => byId.get(w.id) ?? w));
}

// Rows, only for reading older days.

type Cell = { row: number; col: number };
const EMPTY_ROW = COLUMN;
const cellOf = (w: GridWidget): Cell => ({ row: w.row ?? 0, col: colOf(w) });
const key = (row: number, col: number) => `${row}:${col}`;

function cellsCovered(size: WidgetSize, { row, col }: Cell): string[] {
  return Array.from({ length: SIZES[size].span }, (_, i) => key(row, col + i));
}

/** The free cell nearest to `want` that a widget of this size fits in. */
function nearestFreeCell(widgets: GridWidget[], id: string, size: WidgetSize, want: Cell): Cell {
  const taken = new Set<string>();
  for (const w of widgets) if (w.id !== id) cellsCovered(w.size, cellOf(w)).forEach((k) => taken.add(k));
  const fits = (c: Cell) =>
    c.row >= 0 && c.col >= 0 && c.col + SIZES[size].span <= COLUMNS && cellsCovered(size, c).every((k) => !taken.has(k));
  if (fits(want)) return want;
  const rows = Math.max(want.row, ...widgets.map((w) => cellOf(w).row)) + 2;
  let best: Cell = { row: rows, col: 0 };
  let bestDist = Infinity;
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col < COLUMNS; col++) {
      const d = (row - want.row) ** 2 * 1.5 + (col - want.col) ** 2;
      if (d < bestDist && fits({ row, col })) {
        best = { row, col };
        bestDist = d;
      }
    }
  }
  return best;
}

/** Top of each row, in points, up to `count` rows: as tall as its tallest widget, or a small widget if empty. */
function rowTops(widgets: GridWidget[], count: number): number[] {
  const heights = Array.from({ length: count }, () => 0);
  for (const w of widgets) {
    const { row } = cellOf(w);
    if (row < count) heights[row] = Math.max(heights[row], sizeOfWidget(w).height);
  }
  const tops: number[] = [];
  let y = 0;
  for (const h of heights) {
    tops.push(y);
    y += (h || EMPTY_ROW) + GAP;
  }
  return tops;
}

const rowCount = (widgets: GridWidget[]) => Math.max(0, ...widgets.map((w) => cellOf(w).row + 1));

/** Gives rows to widgets saved before they had them, and brings back any placed past the second column. */
function withCells(widgets: GridWidget[]): GridWidget[] {
  if (widgets.every((w) => w.row !== undefined && w.col !== undefined)) {
    let result = widgets;
    for (const w of widgets) {
      if ((w.col ?? 0) + SIZES[w.size].span <= COLUMNS) continue;
      const cell = nearestFreeCell(result, w.id, w.size, { row: cellOf(w).row, col: 0 });
      result = result.map((o) => (o.id === w.id ? { ...o, ...cell } : o));
    }
    return result;
  }
  // Widgets placed during the brief freeform version have x/y: keep their top-to-bottom order.
  const old = (w: GridWidget) => w as GridWidget & { x?: number; y?: number };
  const ordered = [...widgets].sort((a, b) => (old(a).y ?? 0) - (old(b).y ?? 0) || (old(a).x ?? 0) - (old(b).x ?? 0));
  let row = 0;
  let col = 0;
  const placed = ordered.map((w) => {
    if (SIZES[w.size].span === 1) {
      const placed = { ...w, row, col };
      if (col === 1) row++;
      col = col === 0 ? 1 : 0;
      return placed;
    }
    if (col === 1) row++;
    col = 0;
    return { ...w, row: row++, col: 0 };
  });
  // Back in their original order.
  const byId = new Map(placed.map((w) => [w.id, w]));
  return widgets.map((w) => byId.get(w.id) ?? w);
}
