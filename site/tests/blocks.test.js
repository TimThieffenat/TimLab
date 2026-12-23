import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { advance, look } from '../src/demos/blocks/physics.js';

const { boxes, fixed, games } = JSON.parse(readFileSync(new URL('./blocks-games.json', import.meta.url)));

test('the sliding blocks move exactly as in Python', () => {
  for (const { sliders, actions, seen, end, boxes: last } of games) {
    const world = { sliders, boxes: structuredClone(boxes), fixed, falling: Array(boxes.length - fixed).fill(0) };
    const views = [];
    actions.forEach((action, t) => {
      advance(world, action);
      if (t % 8 !== 7) return;
      for (const n of [0, 1]) {
        const [x, y, z, vx, , vz] = world.sliders[1 - n];
        views.push(look(world, n, [x, y, z, vx, vz], [1, 2]).seen);
      }
    });
    const plain = (value) => JSON.parse(JSON.stringify(value)); // -0 and 0 are the same
    assert.deepEqual(plain(views), plain(seen.map((view) => view.map((v) => v + 0))));
    assert.deepEqual(plain([world.sliders, world.boxes]), plain([end, last]));
  }
});
