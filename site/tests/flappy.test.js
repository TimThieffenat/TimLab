import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Flock } from '../src/demos/flappy/game.js';
import { bestAction } from '../src/demos/neurotrain.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

test('the website Flappy follows the same rules as the training one', () => {
  const { draws, flaps, checks } = read('./flappy-games.json');
  const queue = [...draws];
  const flock = new Flock(flaps[0].length, () => queue.shift());
  assert.ok(checks.length > 10);
  for (const { step, y, score, seen } of checks) {
    while (flock.steps < step) flock.step([...flaps[flock.steps]].map(Number));
    assert.deepEqual(flock.y, y);
    assert.deepEqual(flock.score, score);
    assert.deepEqual(y.map((_, bird) => flock.observe(bird)), seen);
  }
  assert.equal(queue.length, 0);
});

test('the best bird of the last generation flies far, the first ones do not', () => {
  const timeline = read('../src/data/timelines/flappy.json');
  const gates = ({ model }) => {
    let total = 0;
    for (let flight = 0; flight < 5; flight++) {
      let seed = flight + 1;
      const flock = new Flock(1, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
      while (!flock.done && flock.passed < 100) flock.step([bestAction(model, flock.observe(0))]);
      total += flock.passed;
    }
    return total / 5;
  };
  assert.ok(gates(timeline.at(-1)) > 40);
  assert.ok(gates(timeline[0]) < 10);
});

test('the birds of every generation go from the best to the worst', () => {
  for (const { gates, genomes, model } of read('../src/data/timelines/flappy.json')) {
    assert.equal(gates.length, genomes.length);
    assert.deepEqual(gates, [...gates].sort((a, b) => b - a));
    assert.deepEqual(genomes[0].slice(0, model.layers[0].weight[0].length), model.layers[0].weight[0]); // the model is the first bird
  }
});
