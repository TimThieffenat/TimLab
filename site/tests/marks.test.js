// What marks.js shows in each game: every input and every output has its place in it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marks as blockMarks, roomMarks } from '../src/demos/blocks/marks.js';
import { FAR, look } from '../src/demos/blocks/physics.js';
import { Chase, RULES, SIDE } from '../src/demos/chase/game.js';
import rooms from '../src/demos/chase/rooms.json' with { type: 'json' };
import { marks as birdMarks } from '../src/demos/flappy/marks.js';
import { Flock } from '../src/demos/flappy/game.js';
import { Mover, ROOMS } from '../src/demos/mover/game.js';
import { COURSES, Runner } from '../src/demos/parkour/game.js';
import { Pong } from '../src/demos/pong/game.js';
import { marks as pongMarks } from '../src/demos/pong/marks.js';
import { eyes } from '../src/demos/racer/game.js';
import { marks as carMarks } from '../src/demos/racer/marks.js';
import { Snake } from '../src/demos/snake/game.js';
import { marks as snakeMarks } from '../src/demos/snake/marks.js';
import { Walker } from '../src/demos/walker/game.js';
import { marks as walkerMarks } from '../src/demos/walker/marks.js';

function complete(seen, outputs, find) {
  const spots = [...seen.map((value, index) => ({ output: false, index, value })), ...Array.from({ length: outputs }, (_, index) => ({ output: true, index, value: 0.5 }))];
  for (const spot of spots) {
    const marks = find({ ...spot, seen });
    const name = `${spot.output ? 'output' : 'input'} ${spot.index}`;
    assert.ok(marks.length, name);
    for (const { line, ring, floor } of marks) {
      const points = line ?? floor ?? [ring];
      assert.ok(points.length > (line ? 1 : 0) && points.flat().every(Number.isFinite) && points.every((point) => point.length === 3), `${name}: ${JSON.stringify(points)}`);
    }
  }
}

test('every input and output shows somewhere in its game', () => {
  const snake = new Snake(() => 0.4);
  complete(snake.observe(), 3, (spot) => snakeMarks(spot, snake));
  const pong = new Pong(() => 0.3);
  for (const player of [0, 1]) complete(pong.observe(player), 3, (spot) => pongMarks(spot, player, { ...pong, tops: pong.paddles }));
  const flock = new Flock(1, () => 0.3);
  complete(flock.observe(0), 2, (spot) => birdMarks(spot, [0, flock.y[0], 0], flock.nextGate()));
  for (const rays of [12, 20, 32]) complete(Array(rays).fill(0.5), 2, (spot) => carMarks(spot, eyes(rays), { x: 3, y: 4, angle: 1 }));
  const part = { position: { x: 1, y: 1, z: 0.1 }, rotation: { z: 0.2 } };
  for (const count of [2, 4]) {
    const walker = new Walker({ body: 'animal', legs: 'human', count });
    complete(walker.observe(), 2 * count, (spot) => walkerMarks(spot, { trunk: part, print: 0.3, legs: Array(count).fill({ parts: [part, part, part] }) }));
  }
});

test('and in the games of blocks', () => {
  const runner = new Runner(COURSES.line);
  complete(runner.observe(), 4, (spot) => blockMarks(spot, { at: runner.slider.slice(0, 3), from: runner.slider, way: runner.way, target: runner.course[1] }));

  const mover = new Mover(ROOMS.at(-1).cases?.[0] ?? ROOMS.at(-1).rooms?.[0] ?? ROOMS.at(-1));
  const at = mover.slider.slice(0, 3);
  const seen = mover.observe();
  for (const gray of [undefined, [1, 0, 1]]) {
    const extra = (spot) => roomMarks(spot, { at, target: mover.target, button: mover.button, cargo: mover.where(0), gray });
    complete(seen, 7, (spot) => blockMarks(spot, { at, from: at, way: mover.way, target: mover.target, landings: 46, extra: () => extra(spot) }));
  }

  const chase = new Chase(Object.values(rooms)[0], undefined, { ...RULES, rival: true }); // the older versions see more
  for (const side of [0, 1]) {
    const { seen, dx, dz } = chase.observe(side);
    const [from, rival] = [chase.sliders[side], chase.sliders[1 - side]];
    const extra = (thing) => thing(seen[77], seen[78], (1 - seen[79]) * SIDE, seen[80]);
    const find = (spot) => blockMarks({ ...spot, seen }, { at: from.slice(0, 3), from, way: [dx, dz], target: rival, landings: 45, extra });
    complete(seen, 7, find);
    if (Math.hypot(rival[0] - from[0], rival[2] - from[2]) < SIDE) { // the beam ends on the rival
      const end = find({ index: 77, value: 0 })[0].line[1];
      assert.ok(Math.hypot(end[0] - rival[0], end[2] - rival[2]) < 0.01);
    }
  }
});

test('a laser ends on the side of the wall that it found, and at the end of its reach without any', () => {
  const world = { sliders: [[0, 0, 0, 0, 0, 0, 1, -1]], boxes: [[-9, -1, -9, 9, 0, 9], [3, 0, -9, 4, 2, 9]], falling: [] };
  const { seen, dx, dz } = look(world, 0, [2, 0, 2, 0, 0], [2, 2]); // the target is at 45 degrees
  const end = (index) => blockMarks({ index, seen, value: seen[index] }, { at: [0, 0, 0], from: [0, 0, 0], way: [dx, dz], target: [2, 0, 2] })[0];
  assert.ok(Math.abs(end(13).line[1][0] - 3) < 1e-6);
  assert.ok(end(13 + 4 * 3).lost);
  assert.ok(Math.abs(Math.hypot(end(13 + 4 * 3).line[1][0], end(13 + 4 * 3).line[1][2]) - FAR) < 1e-6);
});
