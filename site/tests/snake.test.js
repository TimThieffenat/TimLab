import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bestAction, predict } from '../src/demos/neurotrain.js';
import { Snake } from '../src/demos/snake/game.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

test('the website Snake follows the same rules as the training one', () => {
  for (const { options, draws, turns, score } of read('./snake-games.json')) {
    const queue = [...draws];
    const game = new Snake(() => queue.shift(), options);
    for (const [action, reward, seen] of turns) {
      assert.equal(game.step(action), reward);
      assert.deepEqual(game.observe(), seen);
    }
    assert.ok(game.done);
    assert.equal(game.score, score);
    assert.equal(queue.length, 0);
  }
});

test('the snake starts in the middle of any board, and dies at its edge', () => {
  for (const size of [6, 8, 20]) {
    const game = new Snake(() => 0, { size });
    assert.ok(game.body.every(([x, y]) => x >= 0 && y === size / 2));
    let steps = 0;
    while (!game.done) {
      game.step(0);
      steps++;
    }
    assert.equal(steps, size / 2 + 1); // straight on, to the wall
  }
});

test('predict computes Linear then relu, and rejects an unknown layer', () => {
  const linear = { type: 'Linear', out_features: 2, weight: [[1, -1], [2, -2]], bias: [0.5, 0] };
  const relu = { type: 'Activation', name: 'relu' };
  assert.deepEqual(predict({ layers: [linear, relu] }, [1, 1]), [3.5, 0]);
  assert.throws(() => predict({ layers: [{ type: 'BatchNorm' }] }, [1]), /BatchNorm/);
});

test('each checkpoint plays on the website at the level measured in training', () => {
  const folder = '../src/data/snake/';
  for (const file of readdirSync(new URL(folder, import.meta.url))) {
    const { score, model } = read(folder + file);
    let total = 0;
    for (let i = 0; i < 40; i++) {
      const game = new Snake();
      while (!game.done) game.step(bestAction(model, game.observe()));
      total += game.score;
    }
    const average = total / 40;
    assert.ok(Math.abs(average - score) < Math.max(1, score * 0.3), `${file}: ${average} instead of ${score}`);
  }
});
