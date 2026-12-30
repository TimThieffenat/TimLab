// The report after the finish of Bullseye adds up to the time of the game.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBot } from '../src/demos/bullseye/bot.js';
import { COURSES, lay } from '../src/demos/bullseye/courses.js';
import { Bullseye } from '../src/demos/bullseye/game.js';
import { gaps, sumUp } from '../src/demos/bullseye/report.js';

test('what each target cost, added to the running time, is the final time', () => {
  const game = new Bullseye(lay(COURSES.forest), 7);
  const bot = createBot(game);
  for (let step = 0; step < 6000 && !game.done; step++) {
    const { fire, ...act } = bot();
    game.step(act);
    if (fire && game.targets.filter(({ off }) => off !== null).length < 6) game.shoot(); // then it holds its fire: the other reds get away
  }
  assert.ok(game.done);
  const green = game.targets.find(({ red }) => !red);
  Object.assign(green, { off: 0.5, spot: [0.3, 0.4], over: false });
  const { marks, hits, reds, off } = sumUp(game);
  assert.equal(marks.length, game.targets.length);
  assert.ok(Math.abs(game.time + marks.reduce((sum, { lost }) => sum + lost, 0) - game.total) < 1e-9);
  assert.equal(hits + game.missed, reds);
  assert.ok(game.missed > 0 && marks.some(({ kind }) => kind === 'wrong') && off > 0 && off < 1);
});

test('a run without a single hit has no average distance', () => {
  const game = new Bullseye(lay(COURSES.forest), 7);
  assert.equal(sumUp(game).off, null);
});

test('the gap with the record ends on the difference between the two times', () => {
  const places = (speed) => Array.from({ length: 100 / speed }, (_, n) => [0, 0, 0, 0, (n + 1) * speed]);
  const [run, best] = [{ total: 13, places: places(1), lost: [[50, 3]] }, { total: 5, places: places(2), lost: [] }]; // 10 and 20 meters per second
  const behind = gaps(run, best, 100);
  assert.ok(Math.abs(behind[40] - 2) < 0.01);
  assert.ok(Math.abs(behind[60] - 6) < 0.01);
  assert.equal(behind.at(-1), 8);
});
