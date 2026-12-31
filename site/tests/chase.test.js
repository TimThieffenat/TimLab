import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { aim } from '../src/demos/blocks/physics.js';
import { Chase, RULES } from '../src/demos/chase/game.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const rooms = read('../src/demos/chase/rooms.json');
const before = read('../src/demos/chase/rooms-before.json').noNooks;
const plain = (value) => JSON.parse(JSON.stringify(value)); // -0 and 0 are the same

function replay(file, places, rules) {
  for (const { room, starts, outputs, seen, end, caught } of read(file)) {
    const game = new Chase(places[room], starts, rules);
    const views = outputs.map((outs) => {
      const looks = [0, 1].map((n) => game.observe(n));
      game.step(looks.map(({ dx, dz }, n) => aim(outs[n], dx, dz)));
      return looks.map((view) => view.seen);
    });
    assert.deepEqual(plain(views.filter((_, t) => t % 10 === 0)), plain(seen));
    const ends = game.sliders.map((s) => s.with(7, s[7] < 0 ? -1 : s[7] - game.fixed));
    assert.deepEqual(plain(ends), plain(end));
    assert.equal(game.caught, caught);
  }
}

test('a chase plays exactly as in Python', () => replay('./chase-games.json', rooms, RULES));

test('so does the version where the mouse was told where to go', () => replay('./chase-games-guided.json', rooms, { ...RULES, vigor: 0.75, fastest: 5.5, guided: true, swing: 0, rival: true }));

test('so does the first version of the game', () => replay('./chase-games-before.json', before, { wait: 0, vigor: 0.48, fastest: 4.4, solid: false, guided: true, swing: 0, rival: true }));

test('both start on the floor, far from each other, in every room', () => {
  for (const room of Object.values(rooms)) {
    const { sliders: [cat, mouse] } = new Chase(room);
    assert.ok(Math.hypot(cat[0] - mouse[0], cat[2] - mouse[2]) >= 6);
  }
});
