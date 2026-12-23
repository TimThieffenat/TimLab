import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Mover, ROOMS } from '../src/demos/mover/game.js';
import { randomRoom } from '../src/demos/mover/random.js';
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

test('rooms drawn at random can be played: nothing overlaps, and what has to be reached is on a floor', () => {
  let seed = 1;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const { name, helpers, route } of ROOMS) {
    for (let n = 0; n < 200; n++) {
      const room = randomRoom(name, rng);
      assert.deepEqual([room.helpers.length, room.route.map((leg) => Object.keys(leg)[0])], [helpers.length, route.map((leg) => Object.keys(leg)[0])]);
      const solid = [...room.blocks, ...[room.cargo, ...room.helpers].map(([x, y, z]) => [x - 0.4, y, z - 0.4, x + 0.4, y + 0.8, z + 0.4])];
      const [x, y, z] = room.start;
      solid.push([x - 0.3, y, z - 0.3, x + 0.3, y + 0.6, z + 0.3]);
      solid.forEach((a, i) => solid.slice(i + 1).forEach((b) => {
        assert.ok(![0, 1, 2].every((k) => a[k] < b[k + 3] - 1e-9 && b[k] < a[k + 3] - 1e-9), `${name}: overlap`);
      }));
      for (const [px, py, pz] of [room.start, room.cargo, room.goal, ...room.helpers, ...room.route.flatMap((leg) => (leg.to ? [leg.to] : []))]) {
        assert.ok(Math.abs(px) < 5 && Math.abs(pz) < 5);
        const tops = room.blocks.filter((b) => px >= b[0] && px <= b[3] && pz >= b[2] && pz <= b[5]).map((b) => b[4]);
        assert.equal(py, Math.max(0, ...tops), name);
      }
    }
  }
});
