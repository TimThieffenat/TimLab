import assert from 'node:assert/strict';
import test from 'node:test';
import { Flock } from '../src/home/scenes/flock.js';

const sky = { x: 10, z: 5, width: 16, depth: 8 };
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('a flock stays in its sky and flies the same way', () => {
  const flock = new Flock(120, sky, random);
  for (let n = 0; n < 1800; n++) flock.step(1 / 60, null);
  for (const { x, z } of flock.birds) {
    assert.ok(Math.abs(x - sky.x) < sky.width * 0.65 && Math.abs(z - sky.z) < sky.depth * 0.65, `a bird at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
  // Each bird against its nearest neighbor.
  const same = flock.birds.map((bird) => {
    const near = flock.birds.filter((other) => other !== bird).sort((a, b) => Math.hypot(a.x - bird.x, a.z - bird.z) - Math.hypot(b.x - bird.x, b.z - bird.z))[0];
    return (bird.vx * near.vx + bird.vz * near.vz) / Math.hypot(bird.vx, bird.vz) / Math.hypot(near.vx, near.vz);
  });
  const mean = same.reduce((sum, value) => sum + value) / same.length;
  assert.ok(mean > 0.6, `neighbors agree at ${mean.toFixed(2)}`);
});

test('the birds follow the pointer from a distance', () => {
  const wide = { x: 20, z: 10, width: 40, depth: 20 };
  const flock = new Flock(120, wide, random);
  const pointer = { x: 32, z: 12 };
  const away = () => flock.birds.map(({ x, z }) => Math.hypot(x - pointer.x, z - pointer.z)).sort((a, b) => a - b);
  const before = away()[60];
  for (let n = 0; n < 900; n++) flock.step(1 / 60, pointer, true);
  const after = away();
  assert.ok(after[60] < 8 && after[60] < before, `half of them within ${after[60].toFixed(1)}, ${before.toFixed(1)} before`);
  assert.ok(after[6] > 1.5, `some at ${after[6].toFixed(1)}`);
});

test('left behind by the scroll, the birds come back', () => {
  const flock = new Flock(120, sky, random);
  const inView = () => flock.birds.filter(({ z }) => Math.abs(z - sky.z) < sky.depth / 2).length;
  flock.slide(500, 10);
  assert.equal(inView(), 0);
  for (let n = 0; n < 480; n++) flock.step(1 / 60, null);
  assert.ok(inView() > 90, `${inView()} birds back after 8 seconds`);
});

test('the birds leave the pointer', () => {
  const flock = new Flock(120, sky, random);
  for (let n = 0; n < 300; n++) flock.step(1 / 60, null);
  const danger = { x: flock.birds[0].x, z: flock.birds[0].z };
  const near = () => flock.birds.filter(({ x, z }) => Math.hypot(x - danger.x, z - danger.z) < 1.5).length;
  const before = near();
  for (let n = 0; n < 60; n++) flock.step(1 / 60, danger);
  assert.ok(before > 3 && near() < before / 3, `${before} birds, then ${near()}`);
});
