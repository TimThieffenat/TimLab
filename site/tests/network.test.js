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
  const { model } = read('../src/data/timelines/snake/0-32.json').at(-1);
  const input = new Snake().observe();
  const columns = activations(model, input);
  assert.deepEqual(columns.map((values) => values.length), [18, 32, 3]);
  assert.deepEqual(columns.at(-1), predict(model, input));
  assert.ok(Math.min(...columns[1]) >= 0, 'hidden neurons are read after their relu');
});

const folder = new URL('../src/data/timelines/snake/', import.meta.url);
const networks = readdirSync(folder).map(describe).filter(Boolean);

test('every Snake network has the size its file name says, and five training steps like the others', () => {
  const steps = networks.map(({ path }) => {
    const timeline = read(`../src/data/timelines/snake/${path}`);
    const hidden = path.replace('.json', '').split('-')[1].split('x').map(Number);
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
  const some = ['1-8.json', '1-64.json', '0-32x32.json', '3-8.json'].map(describe);
  assert.deepEqual(optionsOf(some, 'vision'), ['1', '3', '0']);
  assert.equal(describe('12-1-8.json'), undefined); // the old names, with a board
  const wanted = { vision: '1', layers: '2', neurons: '64' };
  assert.equal(closest(some, wanted, 'layers').path, '0-32x32.json');
  assert.equal(closest(some, wanted, 'neurons').path, '1-64.json');
  assert.equal(closest(some, { ...some[3] }).path, '3-8.json');
});
