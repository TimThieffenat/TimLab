import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { activations } from '../src/demos/network.js';
import { predict } from '../src/demos/neurotrain.js';
import { games } from '../src/demos/training/games.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));

test('the values drawn are the ones the AI uses to choose', () => {
  const { model } = read('../src/data/snake/00100.json');
  const input = [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0];
  const columns = activations(model, input);
  assert.deepEqual(columns.map((values) => values.length), [11, 64, 3]);
  assert.deepEqual(columns.at(-1), predict(model, input));
  assert.ok(Math.min(...columns[1]) >= 0, 'hidden neurons are read after their relu');
});

test('every game in the training view has a timeline that fits its labels', () => {
  for (const [name, { labels, create }] of Object.entries(games)) {
    const timeline = read(`../src/data/timelines/${name}.json`);
    assert.equal(create().observe().length, labels.inputs.length);
    timeline.forEach(({ games: played, model }, i) => {
      assert.equal(activations(model, create().observe()).at(-1).length, labels.outputs.length);
      assert.ok(i === 0 || played > timeline[i - 1].games);
    });
  }
});
