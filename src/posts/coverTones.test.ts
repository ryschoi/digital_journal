import assert from 'node:assert/strict';
import { test } from 'node:test';

import { coverTones, mainColors } from './coverTones';

/** A picture made of runs of plain colours: [r, g, b, how many pixels]. */
const picture = (...runs: [number, number, number, number][]) =>
  Uint8Array.from(runs.flatMap(([r, g, b, n]) => Array.from({ length: n }, () => [r, g, b, 255]).flat()));

const rgb = (s: string) => s.match(/\d+/g)!.map(Number);

test('picks the main colours, most of the cover first', () => {
  const colors = mainColors(picture([20, 40, 200, 600], [220, 30, 30, 300], [240, 220, 40, 100]));
  assert.equal(colors.length, 3);
  // Blue, then red, then yellow, by their hues in OKLCH.
  assert.ok(colors[0].h > 240 && colors[0].h < 290, `blue first, got ${colors[0].h}`);
  assert.ok(colors[1].h < 40 || colors[1].h > 350, `red second, got ${colors[1].h}`);
  assert.ok(colors[2].h > 80 && colors[2].h < 120, `yellow third, got ${colors[2].h}`);
});

test('a speck of colour is left out', () => {
  assert.equal(mainColors(picture([20, 40, 200, 990], [220, 30, 30, 10])).length, 1);
});

test('a mostly black cover is mostly black, with its colour after', () => {
  const colors = mainColors(picture([5, 5, 5, 800], [220, 30, 30, 200]));
  assert.equal(colors.length, 2);
  assert.ok(colors[0].C < 0.035);
});

test('a grey cover still gives a colour', () => {
  assert.equal(coverTones(picture([128, 128, 128, 100])).length, 1);
});

test('tones are dark enough for light text, and not black', () => {
  for (const tone of coverTones(picture([255, 255, 255, 500], [255, 240, 120, 300], [0, 0, 0, 200]))) {
    const [r, g, b] = rgb(tone);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    assert.ok(lum < 140, `${tone} too light`);
    assert.ok(lum > 15, `${tone} too dark`);
  }
});

test('no pixels, no colours', () => {
  assert.deepEqual(coverTones(new Uint8Array()), []);
});
