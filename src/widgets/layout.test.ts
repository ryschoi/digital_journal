import assert from 'node:assert/strict';
import { test } from 'node:test';

import { captionSize } from './caption';
import { cellAt, layout, makeRoom, place, sizeOf, withCells } from './layout';
import type { GridWidget, Widget } from './types';

/** The tests only place grid widgets. */
const grid = (w: Widget) => w as GridWidget;

const note = (id: string, size: Widget['size'], row?: number, col?: number): Widget => ({ id, kind: 'note', size, text: '', row, col });

test('Figma sizes', () => {
  assert.deepEqual(sizeOf('xs'), { width: 167, height: 60, span: 1 });
  assert.deepEqual(sizeOf('medium'), { width: 346, height: 137, span: 2 });
});

test('rows are as tall as their tallest widget; empty rows are small-height', () => {
  const { rects, height } = layout([note('a', 'medium', 0, 0), note('b', 'small', 2, 1)]);
  assert.deepEqual(rects.a, { x: 0, y: 0, width: 346, height: 137 });
  // Row 1 is empty (167 tall), so row 2 starts at 137 + 12 + 167 + 12.
  assert.deepEqual(rects.b, { x: 179, y: 328, width: 167, height: 167 });
  assert.equal(height, 495);
});

test('the grid is two columns: drops past the right edge land in the last column', () => {
  const ws = [note('a', 'small', 0, 0), note('b', 'medium', 1, 0)];
  const moved = place(ws, 'a', 900, 0);
  assert.deepEqual([grid(moved[0]).row, grid(moved[0]).col], [0, 1]);
  // A wide widget can't start in the second column.
  const wide = place(ws, 'b', 179, 0);
  assert.equal(grid(wide[1]).col, 0);
});

test('widgets placed past the second column are brought back in', () => {
  const placed = withCells([note('a', 'small', 0, 0), note('b', 'small', 0, 3), note('c', 'medium', 1, 1)]);
  assert.deepEqual(
    placed.map((w) => [grid(w).row, grid(w).col]),
    [
      [0, 0],
      [0, 1],
      [1, 0],
    ],
  );
});

test('cellAt finds rows and columns, including empty rows below', () => {
  const ws = [note('a', 'medium', 0, 0)];
  assert.deepEqual(cellAt(ws, 200, 50), { row: 0, col: 1 });
  assert.deepEqual(cellAt(ws, 10, 160), { row: 1, col: 0 });
  assert.deepEqual(cellAt(ws, 10, 160 + 179 + 20), { row: 2, col: 0 });
});

test('dropping into a free cell, leaving an empty row', () => {
  const ws = [note('a', 'small', 0, 0), note('b', 'small', 0, 1)];
  const moved = place(ws, 'b', 0, 179 * 2);
  assert.deepEqual([grid(moved[1]).row, grid(moved[1]).col], [2, 0]);
});

test('dropping onto a taken cell moves to the nearest free one', () => {
  const ws = [note('a', 'small', 0, 0), note('b', 'small', 1, 0)];
  const moved = place(ws, 'b', 5, 5);
  assert.deepEqual([grid(moved[1]).row, grid(moved[1]).col], [0, 1]);
});

test('a widget that grows pushes what it covers', () => {
  const ws = [note('a', 'medium', 0, 0), note('b', 'small', 0, 1)];
  const after = makeRoom(ws, 'a');
  assert.notDeepEqual([grid(after[1]).row, grid(after[1]).col], [0, 1]);
});

test('a widget widened in the right column shifts left to fit', () => {
  const ws = [note('a', 'medium', 0, 1), note('b', 'small', 0, 0)];
  assert.equal(layout(ws).rects.a.x, 0);
  const after = makeRoom(ws, 'a');
  assert.deepEqual([grid(after[0]).row, grid(after[0]).col], [0, 0]);
  assert.notEqual(grid(after[1]).row, 0);
});

test('older widgets get the two-column layout', () => {
  const placed = withCells([note('a', 'small'), note('b', 'small'), note('c', 'medium'), note('d', 'small')]);
  assert.deepEqual(
    placed.map((w) => [grid(w).row, grid(w).col]),
    [
      [0, 0],
      [0, 1],
      [1, 0],
      [2, 0],
    ],
  );
});

const stamp = (id: string, x?: number, y?: number): Widget => ({ id, kind: 'stamp', size: 'small', jpeg: '', width: 1, height: 1, x, y });
// The stamp's paper is about 123pt wide, centered in its 167pt cell: about 22pt in from each side.
const PAPER_INSET = (167 - (167 * 84) / 114) / 2;

test('a stamp stays where it is dropped, on top of other widgets', () => {
  const ws = [note('a', 'medium', 0, 0), note('b', 'small', 1, 0), stamp('s')];
  const moved = place(ws, 's', 100, 40);
  assert.deepEqual(layout(moved).rects.s, { x: 100, y: 40, width: 167, height: 167 });
  // The grid widgets don't move out of its way.
  assert.deepEqual(moved.slice(0, 2), ws.slice(0, 2));
});

test("a stamp's paper stays within the grid's columns, give or take 10pt, but can go down as far as you like", () => {
  // The grid is 346 across.
  const ws = [note('a', 'medium', 0, 0), stamp('s')];
  const farLeftUp = layout(place(ws, 's', -500, -500)).rects.s;
  assert.ok(Math.abs(farLeftUp.x + PAPER_INSET - -10) < 1e-9);
  // Not above the top of the canvas.
  assert.equal(farLeftUp.y, 0);
  const placed = place(ws, 's', 900, 2000);
  const farRightDown = layout(placed).rects.s;
  assert.ok(Math.abs(farRightDown.x + 167 - PAPER_INSET - 356) < 1e-9);
  assert.equal(farRightDown.y, 2000);
  // The used area reaches down to it, so the canvas grows to fit.
  assert.equal(layout(placed).height, 2167);
});

test('stamps never take a grid cell', () => {
  const ws = [stamp('s', 0, 0), note('a', 'small')];
  const placed = withCells(ws);
  assert.deepEqual([grid(placed[1]).row, grid(placed[1]).col], [0, 0]);
  assert.equal(placed[0], ws[0]);
});

const caption = (id: string, text: string, x?: number, y?: number): Widget => ({
  id,
  kind: 'caption',
  size: 'xs',
  text,
  tone: 'white',
  x,
  y,
});

test('a caption is as wide as its text in Fragment Mono, and its placeholder while empty', () => {
  // 13pt Fragment Mono is 8.034pt a character, plus 8pt of padding each side.
  assert.deepEqual(captionSize('hello'), { width: 59, height: 26 });
  assert.deepEqual(captionSize(''), captionSize('Add a caption'));
  // Even at the 40-character limit, it fits across the grid.
  assert.ok(captionSize('x'.repeat(40)).width <= 346);
});

test('a caption floats like a stamp, kept within the grid across', () => {
  const ws = [note('a', 'medium', 0, 0), caption('c', 'hello')];
  assert.deepEqual(layout(place(ws, 'c', 60, 20)).rects.c, { x: 60, y: 20, width: 59, height: 26 });
  // Its right edge stops 10pt past the grid's.
  const right = layout(place(ws, 'c', 900, 20)).rects.c;
  assert.equal(right.x + right.width, 356);
  // It doesn't take a cell.
  assert.deepEqual(
    withCells([caption('c', 'x', 0, 0), note('a', 'small')]).map((w) => w.kind === 'note' && [w.row, w.col]),
    [false, [0, 0]],
  );
});
