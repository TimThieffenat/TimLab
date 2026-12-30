import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.document ??= { documentElement: null };
globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => '#888' });
globalThis.matchMedia ??= () => ({ matches: false });
const { daylight, openness, stones } = await import('../src/demos/rocks.js');

test('stones are about 1 wide, stand in the ground and stay cheap to draw in great number', () => {
  const shape = stones();
  shape.computeBoundingBox();
  const { min, max } = shape.boundingBox;
  assert.ok(max.x - min.x > 0.8 && max.x - min.x < 1.1, `${max.x - min.x} wide`);
  assert.ok(min.y < 0 && min.y > -0.2 && max.y > 0.2, `from ${min.y} to ${max.y}`);
  assert.ok(shape.getAttribute('position').count / 3 < 100, 'too many triangles');
  assert.equal(shape.getAttribute('cover').count, shape.getAttribute('position').count);
});

test('hollows see less of the sky than ridges, and flat ground is 1', () => {
  const valley = Float32Array.from({ length: 21 * 21 }, (_, n) => Math.abs((n % 21) - 10));
  const open = openness(valley, 21, 21, false, 0.12);
  assert.ok(open[10 * 21 + 10] < 0.9);
  assert.equal(openness(new Float32Array(9), 3, 3, true, 0.12)[4], 1);
});

test('a wall leaves a shadow on its right only, softer and softer, and flat ground gets all the light', () => {
  const wall = Float32Array.from({ length: 80 * 9 }, (_, n) => (n % 80 > 14 && n % 80 < 21 ? 12 : 0));
  const light = [...daylight(wall, 80, 9, false, { low: 0.6 })].slice(4 * 80, 5 * 80);
  assert.ok(light[24] < light[11] * 0.7, `${light[24]} on the right, ${light[11]} on the left`);
  assert.ok(light[24] < light[38] && light[38] < light[60]);
  const flat = daylight(new Float32Array(80 * 9), 80, 9, true, { low: 0.6 });
  assert.ok(flat.every((v) => Math.abs(v - 1.15) < 1e-6));
});
