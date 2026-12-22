import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Pong } from '../src/demos/pong/game.js';

test('the website Pong follows the same rules as the training one', () => {
  const games = JSON.parse(readFileSync(new URL('./pong-games.json', import.meta.url), 'utf8'));
  assert.ok(games.length > 0);
  for (const { draws, turns, score } of games) {
    const queue = [...draws];
    const game = new Pong(() => queue.shift());
    for (const [actions, rewards, seen] of turns) {
      assert.deepEqual(game.step(actions), rewards);
      assert.deepEqual([game.observe(0), game.observe(1)], seen);
    }
    assert.ok(game.done);
    assert.deepEqual(game.score, score);
    assert.equal(queue.length, 0);
  }
});
