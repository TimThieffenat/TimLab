// The rules of Highway: games played in Python by workshop/games/highway.py must end the same way here, to the last digit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { COLUMNS, picture, ROWS } from '../src/demos/highway/camera.js';
import { createDriver } from '../src/demos/highway/driver.js';
import { beside, feel, Highway } from '../src/demos/highway/game.js';

const games = JSON.parse(readFileSync(new URL('highway-games.json', import.meta.url)));

test('the same games as in Python', () => {
  for (const { seed, first, changes, steps, car, traffic, passed, crashed, seen, picture: gray } of games) {
    const game = new Highway(seed, first);
    for (let n = 0; n < steps; n++) game.step(changes[Math.floor(n / 10)]);
    assert.deepEqual(Object.values(game.car), car);
    assert.deepEqual(game.traffic.filter(({ used }) => used).map((t) => Object.values(t).map(Number)), traffic);
    assert.equal(game.passed, passed);
    assert.equal(game.crashed, crashed);
    // What the camera sees, and what the car knows about itself.
    assert.deepEqual([...feel(game), ...beside(game)], seen);
    picture(game, Array(ROWS * COLUMNS)).filter((_, n) => n % 7 === 0).forEach((value, n) => assert.ok(Math.abs(value - gray[n]) < 1e-8));
  }
});

test('a jump clears a car, and thrusters a truck', () => {
  for (const [tall, thrust] of [[0.4, -1], [1.1, 1]]) {
    const game = new Highway(5);
    let highest = 0;
    for (let n = 0; n < 40; n++) {
      game.step([0, 1, n ? -1 : 1, thrust, -1, 0, -1]);
      highest = Math.max(highest, game.car.y);
    }
    assert.ok(highest > tall + 0.1, `${highest} for ${tall}`);
  }
});

test('the two networks see and drive as in Python', () => {
  const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url)));
  const { stage, seed, first, reads, car, crashed } = read('highway-ai.json');
  const { model } = read(`../src/data/highway/${stage}.json`);
  const driver = createDriver({ eye: read('../src/data/highway/eye.json'), ...model });
  const game = new Highway(seed, first);
  for (const read of reads) {
    for (let n = 0; n < model.hold; n++) {
      const { action, seen } = driver.drive(game);
      read.forEach((value, at) => assert.ok(Math.abs(value - seen[at]) < 0.01));
      game.step(action);
    }
  }
  Object.values(game.car).forEach((value, n) => assert.ok(Math.abs(value - car[n]) < 0.01));
  assert.equal(game.crashed, crashed);
});

test('each thruster does its own job, and uses energy', () => {
  const after = (...thrusters) => {
    const game = new Highway(5);
    for (let n = 0; n < 12; n++) game.step([0, 1, -1, ...thrusters]);
    return game.car;
  };
  const off = after(-1, -1, 0, -1);
  assert.equal(off.fuel, 1);
  assert.ok(after(-1, 1, 0, -1).ahead > off.ahead + 2);
  assert.ok(after(-1, -1, 0, 1).ahead < off.ahead);
  assert.ok(after(-1, -1, 1, -1).x > off.x + 0.8);
  assert.ok(after(-1, -1, -1, -1).x < off.x - 0.8);
  for (const thrusters of [[-1, 1, 0, -1], [-1, -1, 0, 1], [-1, -1, 1, -1]]) assert.ok(after(...thrusters).fuel < 1);
});
