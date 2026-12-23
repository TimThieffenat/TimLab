import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Mover, ROOMS } from '../src/demos/mover/game.js';
import { predict } from '../src/demos/neurotrain.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const plain = (value) => JSON.parse(JSON.stringify(value)); // -0 and 0 are the same

test('the block is carried exactly as in Python', () => {
  for (const { room, stretch, outs, views, ats, slider, boxes } of read('./mover-games.json')) {
    const game = new Mover(ROOMS[room], stretch);
    outs.forEach((out, t) => {
      const seen = game.observe();
      if (t % 10 === 0) assert.deepEqual(plain(seen), views[t / 10].map((value) => value + 0), `${ROOMS[room].name} ${t}`);
      game.step(out);
      assert.equal(game.at, ats[t]);
    });
    assert.deepEqual(plain([game.slider, game.world.boxes.slice(game.world.fixed)]), plain([slider, boxes]));
  }
});

test('the last network delivers in the rooms where the page says so', () => {
  const { model, real } = read('../src/data/timelines/mover.json').at(-1);
  ROOMS.forEach((room, n) => {
    const game = new Mover(room);
    while (!game.done) game.step(predict(model, game.observe()));
    assert.equal(game.won, Boolean(real[n]), room.name);
  });
});
