import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Mover, ROOMS } from '../src/demos/mover/game.js';
import { namesFor } from '../src/demos/mover/networks.js';
import { randomRoom } from '../src/demos/mover/random.js';
import { predict } from '../src/demos/neurotrain.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const plain = (value) => JSON.parse(JSON.stringify(value)); // -0 and 0 are the same

test('it sees and moves exactly as in Python', () => {
  for (const { room, stretch, seen, outs, slider, boxes } of read('./mover-games.json')) {
    const game = new Mover(ROOMS[room], stretch);
    outs.forEach((out, t) => {
      const saw = game.observe();
      if (t % 10 === 0) assert.deepEqual(plain(saw), plain(seen[t / 10].map((value) => value + 0)), `${ROOMS[room].name} ${t}`);
      game.step(out);
    });
    assert.deepEqual(plain([game.slider, game.world.boxes.slice(game.world.fixed)]), plain([slider, boxes]));
  }
});

test('it presses the button about as often as the page says, and every input has a name', () => {
  const { won, model } = read('../src/data/timelines/mover.json').at(-1);
  const { inputs, families } = namesFor(1000);
  assert.equal(new Set(inputs).size, model.layers[0].in_features);
  assert.equal(families.reduce((sum, many) => sum + many), inputs.length);
  let seed = 1;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  won.forEach((share, n) => {
    const { name } = ROOMS[n];
    let count = 0;
    for (let i = 0; i < 30; i++) {
      const game = new Mover(randomRoom(name, rng));
      while (!game.done) game.step(predict(model, game.observe()));
      count += Number(game.won);
    }
    assert.ok(Math.abs((100 * count) / 30 - share) < 25, `${name}: ${count} of 30, ${share}%`);
  });
});

test('rooms drawn at random can be played: nothing overlaps, and what has to be reached is on a floor', () => {
  let seed = 1;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const { name, helpers } of ROOMS) {
    for (let n = 0; n < 200; n++) {
      const room = randomRoom(name, rng);
      assert.equal(room.helpers.length, helpers.length);
      const solid = [...room.blocks, ...[room.cargo, ...room.helpers].map(([x, y, z]) => [x - 0.4, y, z - 0.4, x + 0.4, y + 0.8, z + 0.4])];
      const [x, y, z] = room.start;
      solid.push([x - 0.3, y, z - 0.3, x + 0.3, y + 0.6, z + 0.3]);
      solid.forEach((a, i) => solid.slice(i + 1).forEach((b) => {
        assert.ok(![0, 1, 2].every((k) => a[k] < b[k + 3] - 1e-9 && b[k] < a[k + 3] - 1e-9), `${name}: overlap`);
      }));
      for (const [px, py, pz] of [room.start, room.cargo, room.button, ...room.helpers]) {
        assert.ok(Math.abs(px) < 5 && Math.abs(pz) < 5);
        const tops = room.blocks.filter((b) => px >= b[0] && px <= b[3] && pz >= b[2] && pz <= b[5]).map((b) => b[4]);
        assert.equal(py, Math.max(0, ...tops), name);
      }
    }
  }
});
