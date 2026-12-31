// The room of the Sandbox page: the bird follows the same rules as where it was trained (workshop/train_aquarium.py), and
// everyone keeps moving.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { birdHits, birdLook, birdStep } from '../src/demos/aquarium/game.js';
import { AROUND, onRoad, roadAt } from '../src/demos/aquarium/road.js';
import { PACE, Room } from '../src/demos/aquarium/room.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const { boxes, spot, bird } = read('./aquarium-games.json');

test('the bird flies as in Python', () => {
  const b = [5, 2, 6, 0.5, 0, 1, 0, 0];
  for (const { action, seen, after, hits } of bird) {
    assert.deepEqual(birdLook(b, boxes, spot), seen);
    birdStep(b, action);
    assert.deepEqual(b, after);
    assert.equal(birdHits(b, boxes), hits);
  }
});

test('a place on the invisible road is found again', () => {
  for (let s = 0; s < AROUND; s += 0.7) {
    for (const x of [-1.7, 0, 1.7]) {
      const [ax, az] = onRoad(x, s);
      assert.ok([ax, az].every((at) => at > 0.2 && at < 11.8));
      roadAt(ax, az).forEach((value, n) => assert.ok(Math.abs(value - [x, s][n]) < 1e-9));
    }
  }
});

test('nobody stays stuck in the room', () => {
  const room = new Room({
    owl: read('../src/data/aquarium.json').bird, legs: read('../src/data/aquarium.json').legs,
    car: { eye: read('../src/data/highway/eye.json'), ...read('../src/data/highway/44082.json').model }, snake: read('../src/data/timelines/snake/0-0.json').at(-1).model,
  });
  room.movecat = () => {}; // the cat and the mouse stay out: their networks need the build of the website
  const where = { robot: () => room.robot.slider.slice(0, 3), car: () => onRoad(room.car.car.x, room.car.car.s).slice(0, 2), owl: () => room.owl.slice(0, 3), snake: () => [...room.snake.body[0]] };
  const seen = Object.fromEntries(Object.keys(where).map((name) => [name, new Set()]));
  for (let n = 0; n < 60 * 60; n++) { // a minute
    room.tick();
    for (const [name, at] of Object.entries(where)) if (n % PACE[name] === 0) seen[name].add(at().map(Math.floor).join());
  }
  for (const [name, places] of Object.entries(seen)) assert.ok(places.size > 8, `${name}: ${places.size} places`);
});
