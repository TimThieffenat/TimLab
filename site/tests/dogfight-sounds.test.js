// What the pilot hears: where the other plane is, and which alarm.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Dogfight, VZ, X, Y, Z } from '../src/demos/dogfight/game.js';

globalThis.matchMedia ??= () => ({ matches: false }); // the browser is not there
const { danger, toward } = await import('../src/demos/dogfight/sounds.js');

test('the other plane is heard on its side, and coming', () => {
  const [p, other] = new Dogfight(1).planes; // p flies north: east is on its right
  other.set([p[X] + 300, p[Y], p[Z] - 400], X);
  const { far, side, closing } = toward(p, other);
  assert.equal(far, 500);
  assert.ok(Math.abs(side - 0.6) < 1e-9);
  assert.ok(closing > 0);
});

test('the ground comes first, then the zone, then a plane too slow', () => {
  const game = new Dogfight(1);
  const p = game.planes[0];
  assert.equal(danger(game, p), '');
  p[VZ] = -60;
  assert.equal(danger(game, p), 'slow');
  p[Y] = game.ground(p[X], p[Z]) + 10;
  assert.equal(danger(game, p), 'ground');
});
