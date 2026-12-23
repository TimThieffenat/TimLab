import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createReader, shares } from '../src/demos/digits/cnn.js';
import { links } from '../src/demos/digits/links.js';
import { gradient, LEVELS, project, trace } from '../src/demos/digits/trace.js';
import { createWriter, ink, placing, prepared, WRITTEN } from '../src/demos/digits/pen.js';

const data = new URL('../src/data/digits/', import.meta.url);
const read = (path, base = import.meta.url) => JSON.parse(readFileSync(new URL(path, base), 'utf8'));
const used = readFileSync(new URL('../src/demos/digits/stages.js', import.meta.url), 'utf8').match(/\d+\.json/g);
const stages = used.map((file) => read(file, data));
const last = createReader(stages.at(-1).model);
const best = (scores) => scores.indexOf(Math.max(...scores));

test('the website computes the same network as NeuroTrain, layer by layer', () => {
  for (const { image, sums, scores } of read('./digits-samples.json')) {
    const layers = last(image);
    layers.forEach((values, n) => assert.ok(Math.abs(values.reduce((a, b) => a + b, 0) - sums[n]) < 1e-4, `layer ${n}`));
    layers.at(-1).forEach((score, n) => assert.ok(Math.abs(score - scores[n]) < 1e-6));
  }
});

test('the network improves from stage to stage', () => {
  for (const [n, { score }] of stages.entries()) assert.ok(!n || score > stages[n - 1].score);
  assert.ok(stages.at(-1).score > 98);
});

test('it reads the digits that the page writes, wherever and however large', () => {
  for (const [digit, strokes] of WRITTEN.entries()) {
    for (const [zoom, x, y] of [[1, 0, 0], [0.5, 0, 0], [0.5, 13, 12], [0.7, 6, 1]]) {
      const moved = strokes.map((stroke) => stroke.map(([px, py]) => [px * zoom + x, py * zoom + y]));
      assert.equal(best(last(prepared(moved)).at(-1)), digit, `${digit}, ${zoom} at ${x}, ${y}`);
    }
  }
});

test('the drawing is centered like the digits of MNIST', () => {
  const picture = prepared([[[2, 2], [2, 8]]]);
  let [sum, x, y] = [0, 0, 0];
  picture.forEach((value, n) => { sum += value; x += value * ((n % 28) + 0.5); y += value * (Math.floor(n / 28) + 0.5); });
  assert.ok(Math.abs(x / sum - 14) < 0.05 && Math.abs(y / sum - 14) < 0.05);
  assert.ok(prepared([]).every((value) => value === 0));
  assert.ok(prepared([[[5, 5]]]).some((value) => value > 0)); // a single dot
  assert.ok(ink([[[-3, 40], [30, -2]]]).every((value) => value >= 0 && value <= 1)); // drawn past the edges
});

test('the page writes a digit little by little, then another one', () => {
  const writer = createWriter(() => 0.35);
  const inked = (ms) => writer.next(ms).flat().length;
  const [some, more] = [inked(100), inked(400)];
  assert.ok(some >= 2 && more > some);
  inked(3000);
  assert.deepEqual(writer.next(0), writer.whole);
  assert.ok(inked(4000) < 60);
});

test('shares add up to 1 and keep the order', () => {
  const [a, b, c] = shares([1000, 1001, 990]);
  assert.ok(Math.abs(a + b + c - 1) < 1e-12 && b > a && a > c);
});

test('the gradient says how much the score moves with each pixel', () => {
  const { model } = stages.at(-1);
  let seed = 1;
  const picture = Float64Array.from({ length: 784 }, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const slopes = gradient(model, picture, last(picture), 3, LEVELS.pixels.after);
  for (const n of [30, 200, 405, 406, 600, 750]) {
    const [more, less] = [1e-6, -1e-6].map((step) => last(picture.with(n, picture[n] + step)).at(-1)[3]);
    assert.ok(Math.abs((more - less) / 2e-6 - slopes[n]) < 1e-4, `pixel ${n}`);
  }
});

test('the answer is followed back to the ink, wherever it was drawn', () => {
  const strokes = WRITTEN[7].map((stroke) => stroke.map(([x, y]) => [x * 0.5 + 13, y * 0.5 + 12]));
  const picture = prepared(strokes);
  for (const level of Object.keys(LEVELS)) {
    const heat = project(trace(stages.at(-1).model, picture, last(picture), 7, level), placing(strokes));
    assert.ok(Math.abs(Math.max(...heat) - 1) < 1e-9, level);
    const [all, near] = heat.reduce(([a, b], value, n) => [a + value, b + (n % 28 >= 13 && n >= 28 * 11 ? value : 0)], [0, 0]);
    assert.ok(near / all > 0.9, level);
  }
});

test('the links tell all that the network adds up', () => {
  const { model } = stages.at(-1);
  const layers = last(prepared(WRITTEN[4]));
  const { deep, last: sent } = links(model, layers);
  const [second, linear] = [model.layers[3], model.layers[7]];
  const size = layers[4].length / second.out_channels;
  deep.forEach((row, filter) => {
    const lit = layers[4].slice(filter * size, (filter + 1) * size).filter(Boolean);
    const total = lit.reduce((a, b) => a + b, 0) - lit.length * second.bias[filter];
    assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - total) < 1e-9);
  });
  const scores = layers.at(-1).map((score, digit) => score - linear.bias[digit]);
  const usual = scores.reduce((a, b) => a + b, 0) / scores.length;
  sent.forEach((row, digit) => assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - (scores[digit] - usual)) < 1e-9));
});
