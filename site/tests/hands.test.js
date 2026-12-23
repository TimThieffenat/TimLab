import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { advance, look } from '../src/demos/blocks/physics.js';

const { boxes, fixed, games } = JSON.parse(readFileSync(new URL('./hands-games.json', import.meta.url)));

test('a block held anywhere around the body moves exactly as in Python', () => {
  for (const { slider, actions, seen, end, boxes: last } of games) {
    const world = { sliders: [slider], boxes: structuredClone(boxes), fixed, falling: Array(boxes.length - fixed).fill(0) };
    const views = [];
    actions.forEach((action, t) => {
      advance(world, [action]);
      if (t % 8 === 7) views.push(look(world, 0, [2, 0.8, -2, 0, 0], [2, -2]).seen);
    });
    const plain = (value) => JSON.parse(JSON.stringify(value)); // -0 and 0 are the same
    assert.deepEqual(plain(views), plain(seen.map((view) => view.map((v) => v + 0))));
    assert.deepEqual(plain([world.sliders[0], world.boxes]), plain([end, last]));
  }
});
