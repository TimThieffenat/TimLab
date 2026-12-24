import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createReader } from '../src/demos/digits/cnn.js';
import { createEar, pitches, SIDE } from '../src/demos/rocket/ear.js';
import { evidence, flows, ROWS, SIGHT, spotOf, voiceOf } from '../src/demos/rocket/evidence.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { model } = read('../src/data/rocket/0600000.json');
const look = createReader(model);
const words = [];
const ear = createEar(model, 48000);
for (const moment of read('../src/data/rocket-voice.json')) ear.look(moment, (word) => words.push({ word, picture: ear.picture }));

test('the recorded voices show the three words', () => assert.deepEqual(words.map(({ word }) => word), ['go', 'left', 'right']));

test('what the maps send to the answers adds up to the scores', () => {
  for (const { picture } of words) {
    const layers = look(picture);
    const [first, second, third, last] = flows(model, picture, layers);
    assert.deepEqual([first, second, third, last].map((rows) => [rows.length, rows[0].length]), [[8, 1], [16, 8], [24, 16], [4, 24]]);
    const free = layers.at(-1).map((score, n) => score - model.layers.at(-1).bias[n]); // links leave the bias out
    const mean = free.reduce((a, b) => a + b) / 4;
    last.forEach((row, n) => assert.ok(Math.abs(row.reduce((a, b) => a + b) - (free[n] - mean)) < 1e-6));
  }
});

test('without the squares that speak for it, the answer loses ground', () => {
  words.forEach(({ picture }, n) => {
    const layers = look(picture);
    const proof = evidence(model, picture, layers, n);
    assert.ok(Math.max(...proof) === 1 && Math.min(...proof) >= 0);
    const lead = ([...scores]) => scores[n] - Math.max(...scores.filter((_, k) => k !== n));
    const without = picture.map((value, k) => (proof[k] > 0.4 ? 0 : value));
    assert.ok(lead(look(without).at(-1)) < lead(layers.at(-1)));
  });
});

test('a square of a map only looks inside its frame', () => {
  const { picture } = words[1];
  SIGHT.forEach(({ after, side, step }, n) => {
    const count = model.layers[after - 1].out_channels;
    const width = Math.sqrt(look(picture)[after].length / count);
    assert.equal((width - 1) * step + side, SIDE);
    const [row, column] = [1, 1];
    const [top, left] = spotOf(n, row, column);
    const outside = picture.map((value, k) => {
      const [y, x] = [Math.floor(k / SIDE) - top, (k % SIDE) - left];
      return y >= 0 && x >= 0 && y < side && x < side ? value : 0;
    });
    const [before, now] = [picture, outside].map((seen) => look(seen)[after]);
    for (let map = 0; map < count; map++) assert.ok(Math.abs(before[map * width ** 2 + row * width + column] - now[map * width ** 2 + row * width + column]) < 1e-9);
  });
});

test('every pitch has a name', () => {
  assert.equal(pitches.length, SIDE);
  assert.equal(ROWS.flat().length, SIDE);
  assert.ok(ROWS.every((rows) => rows.length));
  assert.equal(voiceOf(0), 0);
});
