// Under Parkour: how the block slides, what it sees, and the holes it jumps. The real block, with its real network.
import { BoxGeometry } from 'three';
import timeline from '../../../data/timelines/parkour.json';
import { advance, aim, HALF, look, STEP_MS, TALL } from '../../../demos/blocks/physics.js';
import { predict } from '../../../demos/neurotrain.js';
import { COURSES, Runner } from '../../../demos/parkour/game.js';
import { color } from '../../../demos/scene.js';
import { copies, waiting } from '../field.js';
import { mix } from '../parts.js';
import { clock, light, middle, rod, size, tray } from './tools.js';

const { model } = timeline.at(-1);
const [sun, white, sky] = [color('--sun'), color('--apple'), color('--sky')];
const cube = new BoxGeometry(1, 1, 1);

// Follows the block along a course, again and again. update() returns where it is, between two decisions.
function follow(course) {
  let game, before, share = 0;
  const restart = () => {
    game = new Runner(course);
    before = [...game.slider];
  };
  restart();
  const tick = clock(STEP_MS * 1.4, () => {
    if (game.done) return restart();
    before = [...game.slider];
    game.step(predict(model, game.observe()));
  });
  return {
    get game() { return game; },
    update(elapsed) {
      share = tick(elapsed);
      return game.slider.map((value, i) => mix(before[i], value, share));
    },
  };
}

// The block goes round four spots, on a floor without any edge.
export const ice = {
  size, light, still: 3,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const M = 2.3; // tiles for one meter
    const spots = [[-4.5, -2.2], [4.5, -2.2], [4.5, 2.2], [-4.5, 2.2]];
    const world = { sliders: [[0, 0, 0, 0, 0, 0, 1, -1]], boxes: [[-50, -1, -50, 50, 0, 50]], fixed: 1, falling: [] };
    const [s] = world.sliders;
    let [spot, before, push] = [0, [...s], [0, 0]];
    const tick = clock(STEP_MS * 1.4, () => {
      before = [...s];
      const [goal, next] = [spots[spot], spots[(spot + 1) % 4]];
      const { seen, dx, dz } = look(world, 0, [goal[0], 0, goal[1], 0, 0], next);
      push = aim(predict(model, seen), dx, dz);
      push[2] = -1; // it stays on the floor here
      advance(world, [push]);
      if (Math.hypot(goal[0] - s[0], goal[1] - s[2]) < 1) spot = (spot + 1) % 4;
    });
    const [marks, block] = [copies(scene, cube, 4), copies(scene, cube, 1, { roughness: 0.4 })];
    const [speed, force] = [rod(scene, white, 0.35, 1), rod(scene, sun, 0.35, 1.2)];
    return (_, elapsed) => {
      const share = tick(elapsed);
      const [x, z] = [0, 2].map((axis) => middle + mix(before[axis], s[axis], share) * M);
      spots.forEach(([mx, mz], n) => marks.put(n, middle + mx * M, 0.1, middle + mz * M, [1.6, 0.2, 1.6], n === spot ? sun : waiting));
      marks.done();
      block.put(0, x, 0.8, z, 2 * HALF * M, sky);
      block.done();
      speed(x, z, x + s[3] * 1.1, z + s[5] * 1.1);
      force(x, z, x + push[0] * 4, z + push[1] * 4);
    };
  },
};

// From above: a line to the checkpoint, and one to the edge of the platform on each side.
export const edges = {
  size, light, still: 2,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const M = 2.4;
    const run = follow(COURSES.slalom);
    const platforms = copies(scene, cube, COURSES.slalom.length);
    const block = copies(scene, cube, 1, { roughness: 0.4 });
    const goal = rod(scene, white, 0.3, 1.5);
    const sides = Array.from({ length: 8 }, () => rod(scene, sun, 0.2, 1.3));
    return (_, elapsed) => {
      const [x, y, z] = run.update(elapsed);
      const { game } = run;
      const target = game.course[Math.min(game.target, game.course.length - 1)];
      const at = (px, pz) => [middle + (px - x) * M, middle + (pz - z) * M];
      game.course.forEach(([px, , pz, half], n) => {
        const [tx, tz] = at(px, pz);
        const inside = Math.abs(tx - middle) < 17 - half * M && Math.abs(tz - middle) < 10 - half * M;
        platforms.put(n, tx, 0.3, tz, inside ? [2 * half * M, 0.6, 2 * half * M] : 0, waiting);
      });
      platforms.done();
      block.put(0, middle, 1 + y * M * 0.5, middle, TALL * M, sky);
      block.done();
      goal(middle, middle, ...at(target[0], target[2]));
      const seen = game.observe();
      const [dx, dz] = game.way;
      sides.forEach((side, n) => {
        const [a, b] = [Math.cos((n * Math.PI) / 4), Math.sin((n * Math.PI) / 4)];
        const far = game.slider[6] ? 5 * (1 - seen[15 + 3 * n]) * M : 0;
        side(middle, middle, middle + (dx * a - dz * b) * far, middle + (dz * a + dx * b) * far);
      });
    };
  },
};

// From the side, along the straight course, where each hole is wider than the one before.
export const holes = {
  size, light, still: 2.5,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const M = 3.4;
    const GROUND = 20;
    const run = follow(COURSES.line);
    const platforms = copies(scene, cube, COURSES.line.length);
    const block = copies(scene, cube, 1, { roughness: 0.4 });
    const path = copies(scene, cube, 26);
    let trail = [];
    return (_, elapsed) => {
      const [x, y] = run.update(elapsed);
      if (trail.length && x < trail.at(-1)[0] - 1) trail = [];
      if (!trail.length || x > trail.at(-1)[0] + 0.25) trail = [...trail, [x, y]].slice(-26);
      const at = (px) => 11 + (px - x) * M;
      run.game.course.forEach(([px, , , half], n) => {
        const [left, right] = [Math.max(0, at(px - half)), Math.min(32, at(px + half))];
        platforms.put(n, (left + right) / 2, 0.3, GROUND + 0.7, right > left ? [right - left, 0.6, 1.4] : 0, waiting);
      });
      platforms.done();
      for (let n = 0; n < 26; n++) {
        const [px, py] = trail[n] ?? [0, 0];
        path.put(n, at(px), 0.4, GROUND - (py + HALF) * M, trail[n] && at(px) > 0.5 ? 0.3 : 0, sun);
      }
      path.done();
      block.put(0, 11, 1, GROUND - (y + HALF) * M, TALL * M, sky);
      block.done();
    };
  },
};
