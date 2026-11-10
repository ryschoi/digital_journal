import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hasHue, hueOf } from './palette';

// Colours picked from real photos that were sorted wrong before.
test('browns, beiges and skin have no colour', () => {
  for (const rgb of [[120, 100, 85], [180, 140, 100], [200, 195, 185], [225, 185, 160], [170, 120, 95]] as [number, number, number][])
    assert.equal(hueOf(...rgb), null, `${rgb}`);
});

test('a dusk sky is blue, and grass is green in sun or shade', () => {
  assert.equal(hueOf(160, 170, 195), 'blue');
  assert.equal(hueOf(120, 150, 70), 'green');
  assert.equal(hueOf(40, 60, 35), 'green');
  assert.equal(hueOf(150, 160, 110), 'green');
});

test('plain colours', () => {
  assert.equal(hueOf(220, 40, 30), 'red');
  assert.equal(hueOf(240, 150, 40), 'red');
  assert.equal(hueOf(240, 210, 60), 'yellow');
  assert.equal(hueOf(90, 160, 230), 'blue');
  assert.equal(hueOf(140, 70, 200), 'purple');
  assert.equal(hueOf(235, 110, 180), 'purple');
  assert.equal(hueOf(245, 245, 240), 'mono');
  assert.equal(hueOf(15, 15, 20), 'mono');
});

test('a photo has a colour if there is a lot of it, or it is the main one', () => {
  assert.ok(hasHue({ blue: 0.3, mono: 0.5 }, 'blue'));
  assert.ok(hasHue({ green: 0.07, red: 0.02 }, 'green'));
  assert.ok(!hasHue({ green: 0.07, red: 0.09 }, 'green'));
  assert.ok(!hasHue({ mono: 0.2 }, 'mono'));
});
