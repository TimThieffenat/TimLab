import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Mover, ROOMS } from '../src/demos/mover/game.js';
import { Planned } from '../src/demos/mover/plan.js';
import { randomRoom } from '../src/demos/mover/random.js';
import { predict } from '../src/demos/neurotrain.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const plain = (value) => JSON.parse(JSON.stringify(value)); // -0 and 0 are the same

test('the block is carried exactly as in Python', () => {
  for (const { room, stretch, errands, slider, boxes } of read('./mover-games.json')) {
    const game = new Mover(ROOMS[room], stretch);
    errands.forEach(({ count, chosen, view, seen, outs }, n) => {
      const all = game.choices();
      assert.equal(all.length, count, `${ROOMS[room].name} ${n}`);
      assert.deepEqual(plain(game.weigh(all)[chosen]), plain(view.map((value) => value + 0)), `${ROOMS[room].name} ${n}`);
      game.start(all[chosen]);
      outs.forEach((out, t) => {
        const saw = game.observe();
        if (t % 20 === 0) assert.deepEqual(plain(saw), plain(seen[t / 20].map((value) => value + 0)), `${ROOMS[room].name} ${n} ${t}`);
        game.step(out);
      });
    });
    assert.deepEqual(plain([game.slider, game.world.boxes.slice(game.world.fixed)]), plain([slider, boxes]));
  }
});

const FOLDER = '../src/data/timelines/mover/';
for (const file of ['../src/data/timelines/mover.json', ...readdirSync(new URL(FOLDER, import.meta.url)).map((name) => FOLDER + name)]) {
  const { version, legs, timeline } = read(file);
  test(`${version}: it presses the button about as often as the page says`, () => {
    const last = timeline.at(-1);
    let seed = 1;
    const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    last.won.forEach((share, n) => {
      const { name } = ROOMS[n];
      let count = 0;
      for (let i = 0; i < 15; i++) {
        const game = new (legs ? Mover : Planned)(randomRoom(name, rng));
        while (!game.done) {
          if (legs && !game.errand) game.think(last.head);
          game.step(predict(legs ?? last.legs, game.observe()));
        }
        count += Number(game.won);
      }
      assert.ok(Math.abs((100 * count) / 15 - share) < 40, `${name}: ${count} of 15, ${share}%`);
    });
  });
}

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
