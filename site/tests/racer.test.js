import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Racer } from '../src/demos/racer/game.js';

test('the website Racer follows the same rules as the training one', () => {
  const games = JSON.parse(readFileSync(new URL('./racer-games.json', import.meta.url), 'utf8'));
  assert.ok(games.length > 0);
  for (const { draws, turns, score } of games) {
    const queue = [...draws];
    const game = new Racer(() => queue.shift());
    assert.equal(queue.length, 0);
    for (const [action, reward, seen] of turns) {
      assert.equal(game.step(action), reward);
      assert.deepEqual(game.observe(), seen);
    }
    assert.ok(game.done);
    assert.equal(game.score, score);
  }
});

test('a forgiving Racer puts the car back on the road instead of ending the run', () => {
  const game = new Racer(Math.random, undefined, true);
  let rescued = 0;
  for (let i = 0; i < 600; i++) {
    const { lost } = game;
    game.step(0);
    if (lost > 0 && game.lost === 0) rescued++;
  }
  assert.equal(game.done, false);
  assert.ok(rescued > 1);
});
