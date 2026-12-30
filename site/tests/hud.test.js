// What Bullseye writes over the picture.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { COURSES, lay } from '../src/demos/bullseye/courses.js';
import { Bullseye } from '../src/demos/bullseye/game.js';
import { apart, aside, clock } from '../src/demos/bullseye/hud.js';
import french from '../src/french/bullseye.js';

test('the time reads as minutes, seconds and hundredths', () => {
  assert.equal(clock(0), '0:00.00');
  assert.equal(clock(9.075), '0:09.07');
  assert.equal(clock(59.999), '0:59.99');
  assert.equal(clock(61.3), '1:01.30');
});

test('marks of the course stay in order, apart and inside', () => {
  for (const places of [[0, 0, 0, 5], [90, 98, 99, 100], [0, 50, 51, 52, 100], Array(30).fill(40)]) {
    const put = apart(places, 11, 100);
    const step = Math.min(11, 100 / (places.length - 1));
    assert.ok(put[0] >= -1e-9 && put.at(-1) <= 100);
    put.slice(1).forEach((place, n) => assert.ok(place - put[n] >= step - 1e-9, `${places}: ${put}`));
  }
  assert.deepEqual(apart([10, 50, 90], 11, 100), [10, 50, 90]);
});

test('the texts over the picture exist in French', () => {
  const code = readFileSync(new URL('../src/demos/bullseye/hud.js', import.meta.url), 'utf8');
  const words = [...code.matchAll(/\bt\(([^)]*)/g)].flatMap(([, inside]) => [...inside.matchAll(/'([^']+)'/g)]).map(([, text]) => text).filter((text) => text !== '+{n} s');
  assert.ok(words.length >= 6);
  for (const text of words) assert.ok(french[text], text);
});

test('a target out of sight is told on the right side', () => {
  const game = new Bullseye(lay(COURSES.forest), 1);
  const target = { x: 0, z: -10, swing: 0, way: 0, up: 0, off: null }; // straight ahead
  assert.ok(Math.abs(aside(game, target)) < 1e-9);
  game.yaw = -Math.PI / 2; // looking to the right: it is on the left
  assert.ok(Math.abs(aside(game, target) - Math.PI / 2) < 1e-9);
  game.yaw = 3 * Math.PI / 2 - 0.2; // the same way after a full turn
  assert.ok(Math.abs(aside(game, target) - Math.PI / 2 - 0.2) < 1e-9);
});
