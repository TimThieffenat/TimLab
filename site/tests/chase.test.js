import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { aim } from '../src/demos/blocks/physics.js';
import { Chase } from '../src/demos/chase/game.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const rooms = read('../src/demos/chase/rooms.json');
const plain = (value) => JSON.parse(JSON.stringify(value)); // -0 and 0 are the same

test('a chase plays exactly as in Python', () => {
  for (const { room, starts, outputs, seen, end, caught } of read('./chase-games.json')) {
    const game = new Chase(rooms[room], starts);
    const views = outputs.map((outs) => {
      const looks = [0, 1].map((n) => game.observe(n));
      game.step(looks.map(({ dx, dz }, n) => aim(outs[n], dx, dz)));
      return looks.map((view) => view.seen);
    });
    assert.deepEqual(plain(views.filter((_, t) => t % 10 === 0)), plain(seen));
    assert.deepEqual(plain(game.sliders), plain(end));
    assert.equal(game.caught, caught);
  }
});

test('both start on the floor, far from each other, in every room', () => {
  for (const room of Object.values(rooms)) {
    const { sliders: [cat, mouse] } = new Chase(room);
    assert.ok(Math.hypot(cat[0] - mouse[0], cat[2] - mouse[2]) >= 6);
  }
});
