import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { predict } from '../src/demos/neurotrain.js';
import { COURSES, randomCourse, Runner } from '../src/demos/parkour/game.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const timeline = read('../src/data/timelines/parkour.json');

function play(model, course) {
  const game = new Runner(course);
  while (!game.done && game.steps < 400) game.step(predict(model, game.observe()));
  return game;
}

test('the courses are the same as in Python', () => {
  const python = read('./parkour-courses.json');
  assert.deepEqual(COURSES, python.courses);
  const { level, draws, course } = python.random;
  assert.deepEqual(randomCourse(level, 16, () => draws.shift()), course);
});

test('the trained block finishes the four courses, the beginner does not', () => {
  for (const [name, course] of Object.entries(COURSES)) {
    assert.ok(play(timeline.at(-1).model, course).finished, name);
    assert.ok(!play(timeline[0].model, course).finished, name);
  }
});
