import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { measures, prepare, smooth, stepOf } from '../src/training/measures.js';
import { ticks } from '../src/training/plot.js';

const data = new URL('../src/data/', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, data), 'utf8'));

// One file, or a folder with one file per network.
function historyOf(project) {
  const folder = new URL(`history/${project}/`, data);
  if (!existsSync(folder)) return read(`history/${project}.json`);
  return Object.fromEntries(readdirSync(folder).map((file) => [file.replace('.json', ''), read(`history/${project}/${file}`)]));
}

test('every curve has numbers, and its moments sit on it', () => {
  for (const [project, build] of Object.entries(measures)) {
    const folder = new URL(`${project}/`, data);
    const stages = existsSync(folder) ? readdirSync(folder).sort().map((file) => read(`${project}/${file}`)) : [];
    for (const measure of build({ history: historyOf(project), stages })) {
      const { name, lines, moments } = prepare(measure);
      for (const line of lines) assert.ok(line.length === lines[0].length && line.length > 1 && line.flat().every(Number.isFinite), `${project}, ${name}`);
      for (const { at, point } of moments) assert.ok(Math.abs(point[0] - at) <= lines[0].at(-1)[0] / 50, `${name}, ${at}`);
    }
  }
});

// A file merged by hand once gave the notes of Highway to the curves of Chess.
test('no game shows the moments of another one', () => {
  const owner = new Map();
  for (const [project, build] of Object.entries(measures)) {
    const folder = new URL(`${project}/`, data);
    const stages = existsSync(folder) ? readdirSync(folder).sort().map((file) => read(`${project}/${file}`)) : [];
    for (const { name, moments = [] } of build({ history: historyOf(project), stages })) {
      if (moments.length < 2) continue; // one sentence can be true of two games, not a whole list
      const texts = moments.map(({ text }) => text).join(' ');
      assert.equal(owner.get(texts) ?? project, project, `${project}, ${name}`);
      owner.set(texts, project);
    }
  }
});

test('a row without a value is left out, not counted as 0', () => {
  const { lines: [line] } = prepare({ points: [[1, null], [2, 4], [3, 6]], moments: [] });
  assert.deepEqual(line, [[2, 5], [3, 5]]);
  assert.deepEqual(smooth([[1, 3], [2, 6], [3, 9]], 1), [[1, 4.5], [2, 6], [3, 7.5]]);
});

test('the axis goes past the highest value, in round numbers', () => {
  assert.deepEqual(ticks(69), [0, 20, 40, 60, 80]);
  assert.deepEqual(ticks(0.03), [0, 0.01, 0.02, 0.03]);
});

test('the colors of the lines are as far apart as their number allows', () => {
  assert.deepEqual([2, 3, 4].map((count) => Array.from({ length: count }, (_, line) => stepOf(line, count))), [[0, 3], [0, 2, 3], [0, 1, 2, 3]]);
});
