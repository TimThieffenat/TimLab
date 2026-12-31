import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { activations } from '../src/demos/network.js';
import { mine as parkour } from '../src/demos/parkour/labels.js';
import { heightFor, layerView, lettersFor, linkWidth, neuronView, strongest, whole } from '../src/demos/network-layout.js';
import { predict } from '../src/demos/neurotrain.js';
import { Snake } from '../src/demos/snake/game.js';
import { labels } from '../src/demos/snake/labels.js';
import { NETWORKS } from '../src/demos/snake/networks.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));

test('the values drawn are the ones the AI uses to choose', () => {
  const { model } = read('../src/data/timelines/snake/1-32.json').at(-1);
  const input = new Snake(undefined, { vision: 1 }).observe();
  const columns = activations(model, input);
  assert.deepEqual(columns.map((values) => values.length), [18, 32, 3]);
  assert.deepEqual(columns.at(-1), predict(model, input));
  assert.ok(Math.min(...columns[1]) >= 0, 'hidden neurons are read after their relu');
});

test('every Snake network has the size its name says, and five training steps like the others', () => {
  const steps = NETWORKS.map((network) => {
    const timeline = read(`../src/data/timelines/snake/${network}.json`);
    const neurons = Number(network.split('-')[1]);
    for (const { model } of timeline) {
      const sizes = activations(model, new Snake().observe()).map((values) => values.length);
      assert.deepEqual(sizes, [labels.inputs.length, ...(neurons ? [neurons] : []), labels.outputs.length], network);
    }
    return timeline.map(({ games }) => games);
  });
  for (const games of steps) assert.deepEqual(games, steps[0]);
  assert.equal(steps[0].length, 5);
});

test('with the whole board in sight, Snake turns left as it would turn right in a mirror', () => {
  const swap = (values) => [0, 2, 1, 3, 5, 4, 6, 8, 7, 9, 11, 10, 12, 15, 14, 13, 16, 17].map((n) => values[n]);
  for (const { model } of read('../src/data/timelines/snake/0-0.json')) {
    const input = labels.inputs.map((_, n) => Math.sin(n + 1));
    const [ahead, right, left] = predict(model, input);
    assert.equal(ahead, 0);
    predict(model, swap(input)).forEach((value, n) => assert.ok(Math.abs(value - [0, left, right][n]) < 1e-9));
  }
});

test('in each view, the neurons that show stay inside the drawing and apart from each other', () => {
  const inside = (places, width, height, name) => {
    for (const column of places) {
      const shown = column.filter(([, , size]) => size);
      for (const [n, [x, y, size]] of shown.entries()) {
        assert.ok(size > 0 && x - size / 2 >= 0 && x + size / 2 <= width && y - size / 2 >= 0 && y + size / 2 <= height, `${name}: ${[x, y, size]}`);
        for (const [ox, oy] of shown.slice(0, n)) assert.ok(Math.max(Math.abs(x - ox), Math.abs(y - oy)) >= size * 0.99, `${name}: overlap`);
      }
    }
  };
  const drawings = [[[6, 12, 3], 556, 256], [[18, 32, 32, 3], 549, 505], [[18, 64, 3], 330, 480], [[78, 64, 7], 484, 896], [[81, 128, 128, 7], 330, 900], [[2, 2, 1], 330, 320]];
  for (const [sizes, width, height] of drawings) {
    inside(whole(sizes, width, height, 120, width - 60).places, width, height, `${sizes}`);
    sizes.forEach((size, layer) => {
      const named = layer === 0 || layer === sizes.length - 1;
      const { places } = layerView(sizes, width, height, layer, named ? 150 : 0);
      inside(places, width, height, `${sizes}, layer ${layer}`);
      assert.ok(places[layer].every(([, , side]) => side), 'no neuron of the layer is left out');
      const weights = { before: layer ? Array(sizes[layer - 1]).fill(1) : undefined, after: layer < sizes.length - 1 ? Array(sizes[layer + 1]).fill(1) : undefined };
      inside(neuronView(sizes, width, height, { layer, neuron: size - 1 }, weights, { before: width * 0.4, middle: width * 0.57, after: width * 0.73 }).places, width, height, `${sizes}, neuron of ${layer}`);
    });
  }
});

test('the fewer the neurons, the larger they are, with their names and their links', () => {
  const [few, many] = [[6, 3], [78, 32, 4]].map((sizes) => whole(sizes, 550, 480, 150, 450).places[0][0][2]);
  assert.ok(few > 24 && many < 10);
  assert.equal(whole([6, 3], 0, 480, 150, 450).places[1][0][2], 24, 'no growth without the room for it');
  assert.ok(lettersFor(110, 550) > 18 && lettersFor(20, 550) === 15 && lettersFor(110, 300) === 15);
  assert.ok(linkWidth([6, 3]) === 2.5 && linkWidth([78, 32, 4]) === 1);
});

test('a neuron shows its strongest links, in the order of the network', () => {
  assert.deepEqual(strongest([0.1, -3, 0, 2, 1], 3), [1, 3, 4]);
  assert.deepEqual(strongest([0.1, -3], 3), [0, 1]);
});

test('the families of inputs hold every input, and their names keep a line each', () => {
  const { inputs, families } = parkour;
  assert.equal(families.reduce((a, b) => a + b), inputs.length);
  const { places, gaps } = whole([inputs.length, 64, 7], 500, heightFor(inputs.length, families), 150, 400, families);
  assert.ok(gaps[0] >= 12.99);
  places[0].slice(1).forEach(([, y], n) => assert.ok(y - places[0][n][1] >= 12.99));
});
