import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Dogfight, HEALTH, INPUTS, RANGE, X, Z } from '../src/demos/dogfight/game.js';
import { pilot } from '../src/demos/dogfight/bot.js';

const rounds = JSON.parse(readFileSync(new URL('./dogfight-games.json', import.meta.url)));
const plain = (value) => JSON.parse(JSON.stringify(value)); // -0 and 0 are the same
const WHY = ['', 'shot', 'crash', 'left', 'time'];

test('a duel plays exactly as in Python', () => {
  for (const { seed, controls, seen, end, winner, why } of rounds) {
    const game = new Dogfight(seed);
    const looks = [];
    controls.forEach((moves, clock) => {
      if (clock % 50 === 0) looks.push([0, 1].map((n) => game.observe(n)));
      game.step(moves);
    });
    assert.deepEqual(plain(looks), plain(seen));
    assert.deepEqual(plain(game.planes.map((plane) => [...plane])), plain(end));
    assert.equal(game.winner, winner);
    assert.equal(game.why, WHY[why]);
  }
});

test('every input of the network has a name', () => {
  assert.equal(new Dogfight(3).observe(0).length, INPUTS.length);
});

test('the scripted pilot can touch its rival', () => {
  let touched = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const game = new Dogfight(seed);
    while (!game.over) game.step([0, 1].map((n) => pilot(game.heights, game.planes[n], game.planes[1 - n])));
    if (Math.min(...game.planes.map((plane) => plane[HEALTH])) < 16) touched++;
  }
  assert.ok(touched >= 3, String(touched));
});

test('the planes start in the zone, out of range, with a whole plane', () => {
  const { planes: [a, b] } = new Dogfight(5);
  assert.ok(Math.hypot(a[X] - b[X], a[Z] - b[Z]) > 2 * RANGE);
  assert.equal(a[HEALTH], 16);
});
