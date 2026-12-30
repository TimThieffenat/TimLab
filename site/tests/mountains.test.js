import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.document ??= { documentElement: null };
globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => '#000' });
globalThis.matchMedia ??= () => ({ matches: false });
const { ground } = await import('../src/home/scenes/mountains.js');
const { Search, WIDTH } = await import('../src/home/scenes/search.js');

const height = ([x, y]) => ground(x * 10, y * 10 + (WIDTH * 10 - 10) / 2);

test('the beacons stay in the valley, below the high mountains', () => {
  let highest = 0;
  for (let n = 0; n < 300; n++) {
    const { hidden, stops } = new Search();
    highest = Math.max(highest, ...[hidden, ...stops].map(height));
  }
  let peak = 0;
  for (let x = -6; x < 22; x += 0.5) for (let z = -8; z < 2; z += 0.5) peak = Math.max(peak, ground(x, z));
  assert.ok(highest < 2.5, `a beacon ${highest.toFixed(1)} high`);
  assert.ok(peak > highest + 1, `mountains only ${peak.toFixed(1)} high`);
});
