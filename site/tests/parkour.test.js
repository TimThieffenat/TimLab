import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { predict } from '../src/demos/neurotrain.js';
import { landings } from '../src/demos/blocks/physics.js';
import { blocks, COURSES, randomCourse, Runner } from '../src/demos/parkour/game.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const timeline = read('../src/data/timelines/parkour.json');

function play(model, course, every = 1) {
  const game = new Runner(course, every);
  while (!game.done && game.steps < 400) game.step(predict(model, game.observe()));
  return game;
}

test('the courses are the same as in Python', () => {
  const python = read('./parkour-courses.json');
  assert.deepEqual(COURSES, python.courses);
  const { level, draws, course } = python.random;
  assert.deepEqual(randomCourse(level, 16, () => draws.shift()), course);
});

test('the platforms around are the same as in Python', () => {
  for (const { course, slider, way, seen } of read('./parkour-landings.json')) {
    const found = landings({ sliders: [slider], boxes: blocks(course) }, 0, ...way);
    assert.deepEqual(found.map((value) => value + 0), seen.map((value) => value + 0));
  }
});

test('a checkpoint every 3 platforms: 3, 6, 9, 12, then the last one', () => {
  const game = new Runner(COURSES.slalom, 3);
  const targets = [];
  while (!game.finished) {
    targets.push(game.target);
    const [x, y, z] = game.course[game.target];
    game.world.sliders[0].splice(0, 6, x, y, z, 0, 0, 0);
    game.observe();
    game.step([0, 0, -1, -1]);
  }
  assert.deepEqual(targets, [3, 6, 9, 12, 14]);
});

test('it leaves out the platforms where it has already landed', () => {
  const game = new Runner(COURSES.line, 20);
  game.observe();
  const [x, y, z] = game.course[1];
  game.world.sliders[0] = [x, y, z, 0, 0, 0, 1, -1];
  game.observe();
  const found = game.sensors(game.slider).filter(({ at }) => at);
  assert.ok(found.length);
  for (const { at } of found) assert.ok(at[0] > x);
});

test('the trained block finishes the four courses, the beginner does not', () => {
  for (const [name, course] of Object.entries(COURSES)) {
    for (const every of [1, 2, 3, 5, 20]) assert.ok(play(timeline.at(-1).model, course, every).finished, `${name}, every ${every}`);
    assert.ok(!play(timeline[0].model, course).finished, name);
  }
});

test('every size of network finishes the four courses once trained', () => {
  for (const [size, neurons] of Object.entries({ 128: [128], '32x32': [32, 32], '64x64': [64, 64] })) {
    const { model } = read(`../src/data/timelines/parkour/${size}.json`).at(-1);
    const layers = model.layers.filter(({ type }) => type === 'Linear').map(({ out_features: out }) => out);
    assert.deepEqual(layers, [...neurons, 4]);
    for (const [name, course] of Object.entries(COURSES)) {
      for (const every of [1, 2, 3, 5, 20]) assert.ok(play(model, course, every).finished, `${size}, ${name}, every ${every}`);
    }
  }
});
