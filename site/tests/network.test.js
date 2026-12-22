import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { activations } from '../src/demos/network.js';
import { predict } from '../src/demos/neurotrain.js';
import { Snake } from '../src/demos/snake/game.js';
import { labels } from '../src/demos/snake/labels.js';
import { closest, describe, optionsOf } from '../src/demos/snake/networks.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));

test('the values drawn are the ones the AI uses to choose', () => {
  const { model } = read('../src/data/snake/00100.json');
  const input = [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0];
  const columns = activations(model, input);
  assert.deepEqual(columns.map((values) => values.length), [11, 64, 3]);
  assert.deepEqual(columns.at(-1), predict(model, input));
  assert.ok(Math.min(...columns[1]) >= 0, 'hidden neurons are read after their relu');
});

const folder = new URL('../src/data/timelines/snake/', import.meta.url);
const networks = readdirSync(folder).filter((file) => file.includes('-')).map(describe);

test('every Snake network has the size its file name says, and five training steps like the others', () => {
  const steps = networks.map(({ path }) => {
    const timeline = read(`../src/data/timelines/snake/${path}`);
    const hidden = path.replace('.json', '').split('-')[2].split('x').map(Number);
    for (const { model } of timeline) {
      const sizes = activations(model, new Snake().observe()).map((values) => values.length);
      assert.deepEqual(sizes, [labels.inputs.length, ...hidden, labels.outputs.length], path);
    }
    return timeline.map(({ games }) => games);
  });
  for (const games of steps) assert.deepEqual(games, steps[0]);
  assert.equal(steps[0].length, 5);
});

test('a choice that has no network moves the other choices, never the one just made', () => {
  const some = ['12-1-8.json', '12-1-64.json', '12-0-32x32.json', '6-1-8.json'].map(describe);
  assert.deepEqual(optionsOf(some, 'vision'), ['1', '0']);
  assert.deepEqual(optionsOf(some, 'board'), ['6', '12']);
  const wanted = { board: '12', vision: '1', layers: '2', neurons: '64' };
  assert.equal(closest(some, wanted, 'layers').path, '12-0-32x32.json');
  assert.equal(closest(some, wanted, 'neurons').path, '12-1-64.json');
  assert.equal(closest(some, { ...some[3] }).path, '6-1-8.json');
});
