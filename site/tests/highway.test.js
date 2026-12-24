// The rules of Highway: games played in Python by workshop/games/highway.py must end the same way here, to the last digit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Highway } from '../src/demos/highway/game.js';

const games = JSON.parse(readFileSync(new URL('highway-games.json', import.meta.url)));

test('the same games as in Python', () => {
  for (const { seed, first, changes, steps, car, traffic, passed, crashed } of games) {
    const game = new Highway(seed, first);
    for (let n = 0; n < steps; n++) game.step(changes[Math.floor(n / 10)]);
    assert.deepEqual(Object.values(game.car), car);
    assert.deepEqual(game.traffic.filter(({ used }) => used).map((t) => Object.values(t).map(Number)), traffic);
    assert.equal(game.passed, passed);
    assert.equal(game.crashed, crashed);
  }
});

test('a jump clears a car, and thrusters a truck', () => {
  for (const [tall, thrust] of [[0.4, -1], [1.1, 1]]) {
    const game = new Highway(5);
    let highest = 0;
    for (let n = 0; n < 40; n++) {
      game.step([0, 1, n ? -1 : 1, thrust]);
      highest = Math.max(highest, game.car.y);
    }
    assert.ok(highest > tall + 0.1, `${highest} for ${tall}`);
  }
});
