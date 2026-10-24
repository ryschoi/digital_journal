import assert from 'node:assert/strict';
import { test } from 'node:test';

import { captionSize } from './caption';
import { FREE_HEIGHT, GAP, layout, makeRoom, place, resizeTo, sizeOf, withPositions } from './layout';
import type { GridWidget, Widget } from './types';

/** The tests only place grid widgets. */
const grid = (w: Widget) => w as GridWidget;

const note = (id: string, size: Widget['size'], top?: number, col?: number): Widget => ({ id, kind: 'note', size, text: '', top, col });
/** A widget saved when widgets sat in rows. */
const rowNote = (id: string, size: Widget['size'], row?: number, col?: number): Widget => ({ id, kind: 'note', size, text: '', row, col });
const at = (w: Widget) => [grid(w).top, grid(w).col];

test('Figma sizes', () => {
  assert.deepEqual(sizeOf('xs'), { width: 167, height: 60, span: 1 });
  assert.deepEqual(sizeOf('medium'), { width: 346, height: 137, span: 2 });
});

test('widgets sit at any height in their column', () => {
  const { rects, height } = layout([note('a', 'medium', 0, 0), note('b', 'small', 400, 1)]);
  assert.deepEqual(rects.a, { x: 0, y: 0, width: 346, height: 137 });
  assert.deepEqual(rects.b, { x: 179, y: 400, width: 167, height: 167 });
  assert.equal(height, 567);
});

test('widgets never overlap: one too close below another is drawn GAP under it', () => {
  // b is saved overlapping a (in a column a covers); it's drawn just below.
  const { rects } = layout([note('a', 'medium', 0, 0), note('b', 'small', 50, 1)]);
  assert.equal(rects.b.y, 137 + GAP);
  // Side by side in different columns is fine.
  assert.equal(layout([note('a', 'small', 0, 0), note('b', 'small', 20, 1)]).rects.b.y, 20);
});

test('across, drops snap to a column and stay within the two', () => {
  const ws = [note('a', 'small', 0, 0), note('b', 'medium', 300, 0)];
  assert.deepEqual(at(place(ws, 'a', 900, 0)[0]), [0, 1]);
  assert.deepEqual(at(place(ws, 'a', -900, 0)[0]), [0, 0]);
  // A wide widget can't start in the second column.
  assert.equal(grid(place(ws, 'b', 179, 300)[1]).col, 0);
});

test('down, a drop lands exactly where it is let go, but not above the top', () => {
  const ws = [note('a', 'small', 0, 0), note('b', 'small', 0, 1)];
  assert.deepEqual(at(place(ws, 'b', 179, 523)[1]), [523, 1]);
  assert.deepEqual(at(place(ws, 'b', 179, -40)[1]), [0, 1]);
});

test('a drop onto another widget moves to the nearest height with room, GAP apart', () => {
  const ws = [note('a', 'small', 100, 0), note('b', 'small', 0, 1)];
  // Let go a little below a's top: below a is nearer than above it.
  assert.equal(grid(place(ws, 'b', 0, 150)[1]).top, 100 + 167 + GAP);
  // A little above a's top: there's no room above (it would go past the top), so below.
  assert.equal(grid(place(ws, 'b', 0, 90)[1]).top, 100 + 167 + GAP);
  // With room above, a drop near a's top goes just above it.
  const roomy = [note('a', 'small', 300, 0), note('b', 'small', 0, 1)];
  assert.equal(grid(place(roomy, 'b', 0, 290)[1]).top, 300 - 167 - GAP);
});

test('a widget that grows pushes what it now covers down, and keeps its place', () => {
  const ws = [note('a', 'medium', 100, 0), note('b', 'small', 0, 1)];
  // a is widened in place at 100; b, in the right column from 0 to 167, is in its way.
  const after = makeRoom(ws, 'a');
  assert.deepEqual(at(after[0]), [100, 0]);
  assert.equal(grid(after[1]).top, 100 + 137 + GAP);
  // Without the overlap, nothing moves.
  const apart = [note('a', 'medium', 400, 0), note('b', 'small', 0, 1)];
  assert.deepEqual(makeRoom(apart, 'a').map(at), [
    [400, 0],
    [0, 1],
  ]);
});

test('a widget widened in the right column shifts left to fit', () => {
  const ws = [note('a', 'medium', 0, 1), note('b', 'small', 0, 0)];
  assert.equal(layout(ws).rects.a.x, 0);
  const after = makeRoom(ws, 'a');
  assert.deepEqual(at(after[0]), [0, 0]);
  assert.equal(grid(after[1]).top, 137 + GAP);
});

test('days saved in rows keep their look', () => {
  // Row 1 is empty (167 tall), so row 2 starts at 137 + 12 + 167 + 12.
  const placed = withPositions([rowNote('a', 'medium', 0, 0), rowNote('b', 'small', 2, 1)]);
  assert.deepEqual(placed.map(at), [
    [0, 0],
    [328, 1],
  ]);
  assert.equal(grid(placed[1]).row, undefined);
});

test('older widgets get the two-column layout', () => {
  const placed = withPositions([rowNote('a', 'small'), rowNote('b', 'small'), rowNote('c', 'medium'), rowNote('d', 'small')]);
  assert.deepEqual(placed.map(at), [
    [0, 0],
    [0, 1],
    [179, 0],
    [179 + 137 + GAP, 0],
  ]);
});

test('widgets saved past the second column are brought back in', () => {
  const placed = withPositions([rowNote('a', 'small', 0, 0), rowNote('b', 'small', 0, 3), rowNote('c', 'medium', 1, 1)]);
  assert.deepEqual(placed.map(at), [
    [0, 0],
    [0, 1],
    [179, 0],
  ]);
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

test('stamps never take room from grid widgets', () => {
  const ws = [stamp('s', 0, 0), rowNote('a', 'small')];
  const placed = withPositions(ws);
  assert.deepEqual(at(placed[1]), [0, 0]);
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
  // It doesn't take room from grid widgets.
  assert.deepEqual(
    withPositions([caption('c', 'x', 0, 0), rowNote('a', 'small')]).map((w) => w.kind === 'note' && at(w)),
    [false, [0, 0]],
  );
});

test('full-width notes and photos take the dragged height, pushing what is below down', () => {
  const tall = resizeTo(note('a', 'medium', 0, 0), 346, 250.4);
  assert.equal(tall.size, 'large'); // nearest full-width size, for anything that only reads `size`
  const { rects } = layout([tall, note('b', 'small', 149, 0)], 'a');
  assert.deepEqual(rects.a, { x: 0, y: 0, width: 346, height: 250 });
  assert.equal(rects.b.y, 262);
});

test('free heights stay within FREE_HEIGHT', () => {
  const short = resizeTo(note('a', 'large', 0, 0), 346, 10);
  const long = resizeTo(note('a', 'large', 0, 0), 346, 5000);
  assert.equal(layout([short]).rects.a.height, FREE_HEIGHT.min);
  assert.equal(layout([long]).rects.a.height, FREE_HEIGHT.max);
});

test('at half width, notes and photos keep the small size whatever the height', () => {
  const narrow = resizeTo(resizeTo(note('a', 'medium', 0, 0), 346, 400), 170, 400);
  assert.equal(narrow.size, 'small');
  assert.deepEqual(layout([narrow]).rects.a, { x: 0, y: 0, width: 167, height: 167 });
});

test('songs still snap to their preset sizes', () => {
  const song: Widget = { id: 's', kind: 'spotify', size: 'medium', url: '', title: '', row: 0, col: 0 };
  const resized = resizeTo(song, 346, 250);
  assert.equal(resized.size, 'large');
  assert.equal(layout([resized]).rects.s.height, 346);
});
