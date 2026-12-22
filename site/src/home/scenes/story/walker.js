// Under Walker: what the body feels, and what it is made of. The real walker, with its real network.
import { BoxGeometry, Color } from 'three';
import ai from '../../../data/timelines/walker/person-human-2.json';
import { predict } from '../../../demos/neurotrain.js';
import { color } from '../../../demos/scene.js';
import { STEP_MS, Walker } from '../../../demos/walker/game.js';
import { balls, copies, high, waiting } from '../field.js';
import { mix } from '../parts.js';
import { clock, light, middle, rod, size, tray } from './tools.js';

const GROUND = 24;
const TALL = 9.4; // tiles for one meter
const [sun, white, sky] = [color('--sun'), color('--apple'), color('--sky')];

// Walks on the spot while the ground goes by. place(point) is where one of its points is drawn.
function walk() {
  let game, before;
  const look = () => ({ x: [...game.x], y: [...game.y], distance: game.distance });
  const restart = () => {
    game = new Walker({ body: 'person', legs: 'human', count: 2 });
    for (let n = 0; n < 45; n++) game.step(predict(ai.at(-1).model, game.observe()));
    before = look();
  };
  restart();
  const tick = clock(STEP_MS * 1.5, () => {
    if (game.done) return restart();
    before = look();
    game.step(predict(ai.at(-1).model, game.observe()));
  });
  let share = 0;
  return {
    move: (elapsed) => (share = tick(elapsed)),
    get game() { return game; },
    get distance() { return mix(before.distance, game.distance, share); },
    place(point) {
      return [middle + (mix(before.x[point], game.x[point], share) - this.distance) * TALL, GROUND - mix(before.y[point], game.y[point], share) * TALL];
    },
  };
}

const marks = (blocks, from, distance) => {
  for (let n = 0; n < 9; n++) blocks.put(from + n, 1 + (((n * 4 - distance * TALL) % 36) + 36) % 36 * 0.86, 0.15, GROUND + 0.75, [1.6, 0.3, 0.3], waiting);
};

export const feels = {
  size, light, still: 2,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const walker = walk();
    const bones = walker.game.rods.filter(([a, b]) => a >= walker.game.first && a - b !== 2); // without the one from toe to knee
    const limbs = bones.map(() => rod(scene, sky, 0.8, 0.8));
    const trunk = rod(scene, sky, 1.5, 0.8);
    const blocks = copies(scene, new BoxGeometry(1, 1, 1), 9);
    const joints = balls(scene, 7, 0.62);
    const hand = rod(scene, sun, 0.3);
    const tint = new Color();
    return (seconds, elapsed) => {
      walker.move(elapsed);
      const { game } = walker;
      const { first } = game;
      bones.forEach(([a, b], n) => limbs[n](...walker.place(a), ...walker.place(b)));
      trunk(...walker.place(3), ...walker.place(2));
      const feet = [0, 1].map((n) => game.down[first + 3 * n + 1] || game.down[first + 3 * n + 2]);
      const put = (n, point, value, scale) => joints.put(n, walker.place(point)[0], 1.5, walker.place(point)[1], scale, tint.copy(high).lerp(sun, Math.min(1, Math.abs(value))));
      const seen = game.observe();
      put(0, 3, seen[7], 1.1);
      put(1, first, seen[8], 1);
      put(2, first + 3, seen[11], 1);
      put(3, first + 1, Number(feet[0]), feet[0] ? 1.2 : 0.7);
      put(4, first + 4, Number(feet[1]), feet[1] ? 1.2 : 0.7);
      // The beat, like the hand of a clock.
      const [x, z] = [26, 12];
      const tip = [x + game.beat[0] * 3, z - game.beat[1] * 3];
      hand(x, z, ...tip);
      joints.put(5, x, 0.7, z, 0.7, sky);
      joints.put(6, ...[tip[0], 0.7, tip[1]], 1, white);
      joints.done();
      marks(blocks, 0, walker.distance);
      blocks.done();
    };
  },
};

export const rods = {
  size, light, still: 2,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const walker = walk();
    const bars = walker.game.rods.map(() => rod(scene, sky, 0.18, 0.6));
    const points = balls(scene, walker.game.x.length, 0.42);
    const blocks = copies(scene, new BoxGeometry(1, 1, 1), 9);
    return (seconds, elapsed) => {
      walker.move(elapsed);
      const { game } = walker;
      game.rods.forEach(([a, b], n) => bars[n](...walker.place(a), ...walker.place(b)));
      game.x.forEach((_, n) => {
        const [x, z] = walker.place(n);
        points.put(n, x, 0.7, z, game.down[n] ? 1.7 : 1, game.down[n] ? white : sun); // white where it pushes on the ground
      });
      points.done();
      marks(blocks, 0, walker.distance);
      blocks.done();
    };
  },
};
