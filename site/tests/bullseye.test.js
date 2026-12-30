// The rules of Bullseye: every course can be finished, the same seed gives the same run, and each mistake has its price.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBot } from '../src/demos/bullseye/bot.js';
import { apart, COURSES, lay, randomCourse } from '../src/demos/bullseye/courses.js';
import { Bullseye, cost, MISSED, STEP_MS, WRONG } from '../src/demos/bullseye/game.js';
import { follow, gap, placeAt } from '../src/demos/bullseye/ghost.js';

function play(course, seed, shoots = true) {
  const game = new Bullseye(course, seed);
  const bot = createBot(game);
  const places = [];
  while (!game.done && game.steps < 4000) {
    const input = bot();
    if (input.fire && shoots) game.shoot();
    game.step(input);
    follow(game, places);
  }
  return { game, places };
}

test('a good player finishes every course without a fall or a mistake', () => {
  const random = Array.from({ length: 12 }, (_, n) => randomCourse(n + 1));
  for (const course of [...Object.values(COURSES).map(lay), ...random]) {
    const { game } = play(course, 3);
    assert.ok(game.done);
    assert.deepEqual([game.falls, game.missed, game.wrong], [0, 0, 0]);
    assert.equal(game.hits.length, game.targets.filter(({ red }) => red).length);
  }
});

test('the same seed gives the same course and the same run', () => {
  assert.deepEqual(randomCourse(7), randomCourse(7));
  assert.notDeepEqual(randomCourse(7), randomCourse(8));
  for (let seed = 1; seed < 40; seed++) assert.ok(apart(randomCourse(seed)));
  const [a, b] = [1, 2].map(() => play(lay(COURSES.canyon), 5).game);
  assert.deepEqual([a.total, a.hits], [b.total, b.hits]);
});

test('a missed red target costs seconds, and the further from the middle, the more', () => {
  const { game } = play(lay(COURSES.forest), 2, false);
  const reds = game.targets.filter(({ red }) => red).length;
  assert.equal(game.missed, reds);
  assert.ok(Math.abs(game.total - game.time - MISSED * reds) < 1e-9);
  assert.equal(cost(0.1), 0);
  assert.ok(cost(0.5) > 0 && cost(0.5) < cost(1));
  assert.ok(cost(1) <= 1 && WRONG === 3);
});

test('the ghost is where the best run was', () => {
  const { game, places } = play(lay(COURSES.rooftops), 4);
  const last = placeAt(places, game.steps);
  assert.ok(Math.hypot(last.x - game.x, last.z - game.z) < 0.4);
  assert.ok(Math.abs(gap(places, game, STEP_MS / 1000)) < 0.2);
});
