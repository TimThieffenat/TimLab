// The AI of Bullseye sees, runs and shoots in the page as it did when it was trained: workshop/test_bullseye.py writes its runs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { COURSES, lay } from '../src/demos/bullseye/courses.js';
import { ACROSS, act, createDriver, DOWN, HOLD, targets } from '../src/demos/bullseye/driver.js';
import { Bullseye } from '../src/demos/bullseye/game.js';

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf-8'));

test('the networks play as in Python', () => {
  const { stage, seed, courses } = read('bullseye-ai.json');
  const data = '../src/data/bullseye/';
  const driver = createDriver({ eye: read(`${data}eye.json`), ...read(`${data}${stage}.json`) });
  for (const [name, rows] of Object.entries(courses)) {
    const game = new Bullseye(lay(COURSES[name]), seed);
    game.begun = true;
    driver.forget();
    rows.forEach((row, n) => {
      for (let k = 0; k < 10; k++) {
        const { action } = driver.drive(game);
        for (let step = 0; step < HOLD; step++) act(game, action);
      }
      const { x, y, z, yaw, pitch, s, steps, falls, done } = game;
      [x, y, z, yaw, pitch, s, steps, falls, +done].forEach((value, i) => assert.ok(Math.abs(value - row[i]) < 0.02, `${name}, after ${10 * (n + 1)} decisions, ${i}: ${value} instead of ${row[i]}`));
    });
  }
});

test('cells that see the same target agree on its place', () => {
  const values = new Float64Array(7 * DOWN * ACROSS);
  const [row, column] = [1.4, 7.2]; // where its middle is, in cells: high and a little to the right
  for (const i of [1, 2]) [1, 0, column - 7, i - row, 0.5].forEach((value, what) => (values[(what * DOWN + i) * ACROSS + 7] = value));
  const found = targets({ values });
  assert.equal(found.length, 1);
  assert.ok(Math.abs(found[0].right - ((column + 0.5) * 2 / ACROSS - 1)) < 1e-9);
  assert.ok(Math.abs(found[0].up - (DOWN - (row + 0.5) * 2) / ACROSS) < 1e-9);
});
