import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isOf, subjectsOf, trimScene } from './subjects';

const scene = (labels: Record<string, number>, faces = 0) => ({ labels, faces });

test('a photo is of whatever its labels say, in order', () => {
  assert.deepEqual(subjectsOf(scene({ food: 0.9, baked_goods: 0.8, croissant: 0.7 })), ['food']);
  assert.deepEqual(subjectsOf(scene({ dog: 0.8, grass: 0.6 })), ['nature', 'animals']);
  assert.deepEqual(subjectsOf(scene({ cityscape: 0.7, building: 0.9 })), ['city']);
});

test('a narrower label counts without its broad one', () => {
  assert.ok(isOf(scene({ sunset_sunrise: 0.5 }), 'nature'));
  assert.ok(isOf(scene({ dessert: 0.4 }), 'food'));
});

test('a face makes it a photo of people, with or without the label', () => {
  assert.deepEqual(subjectsOf(scene({}, 2)), ['people']);
  assert.ok(isOf(scene({ adult: 0.6 }), 'people'));
});

test('faint labels, and sky or outdoor alone, put it under nothing', () => {
  assert.deepEqual(subjectsOf(scene({ food: 0.2, tree: 0.1 })), []);
  assert.deepEqual(subjectsOf(scene({ sky: 0.95, outdoor: 0.9 })), []);
  assert.deepEqual(subjectsOf(scene({})), []);
});

test('trimming drops faint labels and rounds the rest', () => {
  assert.deepEqual(trimScene(scene({ food: 0.91234, crumb: 0.05 }, 1)), scene({ food: 0.91 }, 1));
});
