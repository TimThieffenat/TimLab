import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { botAction } from '../src/demos/racer/bots.js';
import { Racer } from '../src/demos/racer/game.js';
import { labels } from '../src/demos/racer/labels.js';

test('the website Racer follows the same rules as the training one', () => {
  const games = JSON.parse(readFileSync(new URL('./racer-games.json', import.meta.url), 'utf8'));
  assert.ok(games.length > 0);
  for (const { options, draws, turns, score } of games) {
    const queue = [...draws];
    const game = new Racer(() => queue.shift(), undefined, false, options.rays);
    assert.equal(queue.length, 0);
    for (const [action, reward, seen] of turns) {
      assert.equal(game.step(action), reward);
      assert.deepEqual(game.observe(), seen);
    }
    assert.ok(game.done);
    assert.equal(game.score, score);
  }
});

test('tracks have 5 to 30 bends and never cross themselves', () => {
  for (let n = 0; n < 300; n++) {
    const { tiles, bends } = new Racer().track;
    assert.ok(bends >= 5 && bends <= 30, String(bends));
    assert.equal(new Set(tiles.map(String)).size, tiles.length);
  }
});

test('a forgiving Racer only ends after too long on the grass', () => {
  const game = new Racer(Math.random, undefined, true);
  while (!game.lost) game.step(0);
  assert.equal(game.done, false);
  while (!game.done) game.step(0);
  assert.equal(game.lost, 31);
  assert.equal(game.finished, false);
});

test('the car only moves when asked to', () => {
  const game = new Racer(Math.random, undefined, true);
  const { x, y } = game;
  for (const action of [6, 7, 10]) game.step(action);
  assert.deepEqual([game.x, game.y], [x, y]);
  for (const action of [0, 0, 0, 0, ...Array(40).fill(9)]) game.step(action);
  assert.notDeepEqual([game.x, game.y], [x, y]);
  assert.equal(game.speed, 0);
});

test('the bots finish every track, the careful one last', () => {
  const totals = [0.06, 0.08, 0.1].map((speed) => {
    let steps = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let n = seed;
      const game = new Racer(() => (n = (n * 16807) % 2147483647) / 2147483647, undefined, true);
      while (!game.done && game.steps < 3000) game.step(botAction(game, speed));
      assert.ok(game.finished);
      steps += game.steps;
    }
    return steps;
  });
  assert.ok(totals[0] > totals[1] && totals[1] > totals[2], String(totals));
});

test('cutting a bend across the grass still counts', () => {
  const game = new Racer(Math.random, undefined, true);
  const { tiles } = game.track;
  // Jumps over tile 1, as when the inside of a bend is cut on the grass.
  [game.x, game.y] = tiles[2].map((value) => value + 0.5);
  game.step(6);
  assert.equal(game.reached, 2);
  // Not over most of the track.
  [game.x, game.y] = tiles.at(-1).map((value) => value + 0.5);
  game.step(6);
  assert.equal(game.finished, false);
});

test('every input of the networks has its own name', () => {
  for (const rays of [8, 12, 20, 32]) {
    const { inputs } = labels(rays);
    assert.equal(inputs.length, new Racer(Math.random, undefined, false, rays).observe().length);
    assert.ok(inputs.every(Boolean));
    assert.equal(new Set(inputs).size, inputs.length);
  }
});
