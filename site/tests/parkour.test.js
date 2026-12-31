import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { predict } from '../src/demos/neurotrain.js';
import { landings } from '../src/demos/blocks/physics.js';
import { blocks, COURSES, randomCourse, Runner, USED } from '../src/demos/parkour/game.js';
import { mine } from '../src/demos/parkour/labels.js';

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

test('the network has 32 neurons at every stage, and a name for each input and output', () => {
  for (const { model } of timeline) {
    const layers = model.layers.filter(({ type }) => type === 'Linear').map((layer) => [layer.in_features, layer.out_features]);
    assert.deepEqual(layers, [[mine.inputs.length, 32], [32, mine.outputs.length]]);
  }
  assert.equal(new Runner(COURSES.line).observe().length, mine.inputs.length);
  assert.ok(mine.inputs.every(Boolean));
});

test('the inputs left out are always 0 on a course', () => {
  const game = new Runner(COURSES.spiral);
  while (!game.done) {
    const seen = game.observe();
    game.seen.forEach((value, n) => assert.ok(USED.includes(n) || value === 0, String(n)));
    game.step(predict(timeline.at(-1).model, seen));
  }
});
