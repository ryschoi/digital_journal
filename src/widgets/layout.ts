import { captionSize } from './caption';
import { onGrid, type GridWidget, type StickerWidget, type Widget, type WidgetSize } from './types';

/**
 * The day is a grid that can have gaps: widgets sit in cells, and cells (or
 * whole rows) can stay empty. It's two columns wide, as on the Home Screen, and
 * extends down as far as it's used.
 *
 * Columns are the width of a small widget. Each row is as tall as the tallest
 * widget in it; an empty row is as tall as a small widget.
 *
 * Sizes are fixed points (from Figma, Capstone process book) so a layout looks
 * the same on every phone:
 *   xs     167×60   1 column, song only (58:280)
 *   small  167×167  1 column
 *   medium 346×137  2 columns (63:297, 63:299)
 *   large  346×346  2 columns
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
const EMPTY_ROW = COLUMN;
export const COLUMNS = 2;

const SIZES: Record<WidgetSize, { width: number; height: number; span: number }> = {
  xs: { width: COLUMN, height: 60, span: 1 },
  small: { width: COLUMN, height: COLUMN, span: 1 },
  medium: { width: COLUMN * 2 + GAP, height: 137, span: 2 },
  large: { width: COLUMN * 2 + GAP, height: COLUMN * 2 + GAP, span: 2 },
};

export const sizeOf = (size: WidgetSize) => SIZES[size];

export type Rect = { x: number; y: number; width: number; height: number };
type Cell = { row: number; col: number };

// A wide widget in the right column (say, mid-resize) shifts left so it stays on screen.
const cellOf = (w: GridWidget): Cell => ({ row: w.row ?? 0, col: Math.min(w.col ?? 0, COLUMNS - SIZES[w.size].span) });
const key = (row: number, col: number) => `${row}:${col}`;

function cellsCovered(size: WidgetSize, { row, col }: Cell): string[] {
  return Array.from({ length: SIZES[size].span }, (_, i) => key(row, col + i));
}

function occupied(widgets: GridWidget[], exceptId?: string): Set<string> {
  const taken = new Set<string>();
  for (const w of widgets) if (w.id !== exceptId) cellsCovered(w.size, cellOf(w)).forEach((k) => taken.add(k));
  return taken;
}

/** The free cell nearest to `want` that a widget of this size fits in. */
function nearestFreeCell(widgets: GridWidget[], id: string, size: WidgetSize, want: Cell): Cell {
  const taken = occupied(widgets, id);
  const fits = (c: Cell) =>
    c.row >= 0 && c.col >= 0 && c.col + SIZES[size].span <= COLUMNS && cellsCovered(size, c).every((k) => !taken.has(k));
  if (fits(want)) return want;
  const rows = Math.max(want.row, ...widgets.map((w) => cellOf(w).row)) + 2;
  let best: Cell = { row: rows, col: 0 };
  let bestDist = Infinity;
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col < COLUMNS; col++) {
      // Prefer staying in the same row: moving sideways reads as a smaller change.
      const d = (row - want.row) ** 2 * 1.5 + (col - want.col) ** 2;
      if (d < bestDist && fits({ row, col })) {
        best = { row, col };
        bestDist = d;
      }
    }
  }
  return best;
}

/** Top of each row, in points, up to `count` rows. */
function rowTops(widgets: GridWidget[], count: number): number[] {
  const heights = Array.from({ length: count }, () => 0);
  for (const w of widgets) {
    const { row } = cellOf(w);
    if (row < count) heights[row] = Math.max(heights[row], SIZES[w.size].height);
  }
  const tops: number[] = [];
  let y = 0;
  for (const h of heights) {
    tops.push(y);
    y += (h || EMPTY_ROW) + GAP;
  }
  tops.push(y); // where the next row would start
  return tops;
}

const rowCount = (widgets: GridWidget[]) => Math.max(0, ...widgets.map((w) => cellOf(w).row + 1));

/** How far a sticker may hang past either side of the grid. */
export const STICKER_SLACK = 10;
/** The stamp's paper is 84×114 (Figma 67:401), scaled to the full height of its small cell and centered across it. */
const STAMP_PAPER = { width: (COLUMN * 84) / 114, height: COLUMN };
const STAMP_INSET = (COLUMN - STAMP_PAPER.width) / 2;

const GRID_WIDTH = COLUMNS * PITCH - GAP;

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

/** Where each widget is drawn, and how big the used area is (stamps included). */
export function layout(all: Widget[]): { rects: Record<string, Rect>; width: number; height: number } {
  const widgets = all.filter(onGrid);
  const tops = rowTops(widgets, rowCount(widgets));
  const rects: Record<string, Rect> = {};
  let width = 0;
  for (const w of widgets) {
    const { row, col } = cellOf(w);
    const { width: ww, height } = SIZES[w.size];
    rects[w.id] = { x: col * PITCH, y: tops[row], width: ww, height };
    width = Math.max(width, col * PITCH + ww);
  }
  let stickerBottom = 0;
  for (const w of all) {
    if (onGrid(w)) continue;
    const { width: sw, height: sh } = stickerShape(w);
    rects[w.id] = { ...keepStickerIn(w, w.x ?? 0, w.y ?? 0), width: sw, height: sh };
    stickerBottom = Math.max(stickerBottom, rects[w.id].y + sh);
  }
  return { rects, width, height: Math.max(0, tops[tops.length - 1] - GAP, stickerBottom) };
}

/** The cell under a point. Below the last row, empty rows are assumed. */
export function cellAt(all: Widget[], x: number, y: number): Cell {
  const widgets = all.filter(onGrid);
  const col = Math.min(COLUMNS - 1, Math.max(0, Math.floor((x + GAP / 2) / PITCH)));
  const tops = rowTops(widgets, rowCount(widgets));
  const last = tops.length - 1;
  if (y < tops[last]) {
    let row = 0;
    while (row + 1 < last && y >= tops[row + 1] - GAP / 2) row++;
    return { row: Math.max(0, row), col };
  }
  return { row: last + Math.floor((y - tops[last]) / (EMPTY_ROW + GAP)), col };
}

/**
 * Moves a widget to the cell under its dropped position (the middle of its
 * first cell), or the nearest free one. A sticker stays where it's dropped, kept across the grid's columns.
 */
export function place(widgets: Widget[], id: string, x: number, y: number): Widget[] {
  const target = widgets.find((w) => w.id === id);
  if (!target) return widgets;
  const grid = widgets.filter(onGrid);
  if (!onGrid(target)) {
    const at = keepStickerIn(target, x, y);
    return widgets.map((w) => (w.id === id ? { ...target, ...at } : w));
  }
  // Find the cell without the moved widget, so its old row doesn't skew the rows.
  const rest = grid.filter((w) => w.id !== id);
  const want = cellAt(rest, x + COLUMN / 2, y + Math.min(SIZES[target.size].height, EMPTY_ROW) / 2);
  const cell = nearestFreeCell(grid, id, target.size, want);
  return widgets.map((w) => (w.id === id ? { ...w, ...cell } : w));
}

/** After a widget grows, moves anything it now covers to the nearest free cell. */
export function makeRoom(all: Widget[], id: string): Widget[] {
  const widgets = all.filter(onGrid);
  const grown = widgets.find((w) => w.id === id);
  if (!grown) return all;
  const covered = new Set(cellsCovered(grown.size, cellOf(grown)));
  let result = widgets.map((w) => (w.id === id ? { ...w, ...cellOf(w) } : w));
  for (const w of widgets) {
    if (w.id === id || !cellsCovered(w.size, cellOf(w)).some((k) => covered.has(k))) continue;
    const cell = nearestFreeCell(result, w.id, w.size, cellOf(w));
    result = result.map((o) => (o.id === w.id ? { ...o, ...cell } : o));
  }
  return withGrid(all, result);
}

/** Puts updated grid widgets back among the stamps, in the original order. */
function withGrid(all: Widget[], grid: GridWidget[]): Widget[] {
  const byId = new Map(grid.map((w) => [w.id, w]));
  return all.map((w) => byId.get(w.id) ?? w);
}

/**
 * Gives cells to widgets saved before they could be placed freely, in the old
 * two-column order: two one-column widgets per row, wide ones on their own row.
 * Widgets placed past the second column (when the grid extended right) move to
 * the nearest free cell that fits.
 */
export function withCells(all: Widget[]): Widget[] {
  const widgets = all.filter(onGrid);
  if (widgets.every((w) => w.row !== undefined && w.col !== undefined)) {
    let result = widgets;
    for (const w of widgets) {
      if ((w.col ?? 0) + SIZES[w.size].span <= COLUMNS) continue;
      const cell = nearestFreeCell(result, w.id, w.size, { row: cellOf(w).row, col: 0 });
      result = result.map((o) => (o.id === w.id ? { ...o, ...cell } : o));
    }
    return withGrid(all, result);
  }
  // Widgets placed during the brief freeform version have x/y: keep their top-to-bottom order.
  const legacy = (w: GridWidget) => w as GridWidget & { x?: number; y?: number };
  const ordered = [...widgets].sort((a, b) => (legacy(a).y ?? 0) - (legacy(b).y ?? 0) || (legacy(a).x ?? 0) - (legacy(b).x ?? 0));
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
  return withGrid(all, placed);
}
