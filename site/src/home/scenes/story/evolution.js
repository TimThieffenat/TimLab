// Two ways to evolve, on the same hill: the higher, the better the network. Under Flappy and Walker, and on the NeuroTrain page.
// - evolution, a genetic algorithm: a crowd whose best ones, in white, have the most children;
// - strategy, an evolution strategy: a single network, in white, that moves toward the best of the copies around it.
import { color } from '../../../demos/scene.js';
import { breed, drift } from '../algorithms.js';
import { balls, closing, createGround, stand, waiting } from '../field.js';
import { ease, mix } from '../parts.js';
import { light, middle, size } from './tools.js';

const TOP = [0.95, -0.35];
const START = [-1.05, 0.5];

const hill = ([x, y]) => Math.exp(-((x - TOP[0]) ** 2) * 0.9 - (y - TOP[1]) ** 2 * 1.6);
const noise = () => Math.random() + Math.random() + Math.random() - 1.5;
const keep = ([x, y]) => [Math.max(-1.5, Math.min(1.5, x)), Math.max(-0.93, Math.min(0.93, y))];

function createHill({ scene, look }) {
  stand(scene);
  look(middle, middle, 36, 0.55);
  const ground = createGround(scene, { x: middle, z: middle, cols: 28, rows: 18, rise: 3.4 });
  ground.draw((n) => hill(ground.spots[n]));
  return (point, above = 0.4) => {
    const [x, z] = ground.place(point);
    return [x, ground.top(point) + above, z];
  };
}

const CROWD = 60;
const TURN = 1.7; // seconds for one generation
const GENERATIONS = 9;
const LOOP = GENERATIONS * TURN + 1.5;

export const evolution = {
  size, light, still: 3.2 * TURN,
  create(stage) {
    const on = createHill(stage);
    let crowd = Array.from({ length: CROWD }, () => keep(START.map((v) => v + noise() * 0.45)));
    let children = crowd.map((at) => ({ from: at, at }));
    const all = Array.from({ length: GENERATIONS }, () => {
      const best = [...crowd].sort((a, b) => hill(b) - hill(a)).slice(0, 2);
      const now = { children, best };
      children = breed(crowd, hill, () => noise() * 0.3).map(({ from, at }) => ({ from, at: keep(at) }));
      crowd = children.map(({ at }) => at);
      return now;
    });
    const dots = balls(stage.scene, CROWD, 0.4);
    const [sun, white] = [color('--sun'), color('--apple')];
    return (seconds) => {
      const t = seconds % LOOP;
      const open = closing(t, LOOP);
      const now = Math.min(GENERATIONS - 1, Math.floor(t / TURN));
      const share = ease(t - now * TURN, 0, 0.6);
      const { children: young, best } = all[now];
      young.forEach(({ from, at }, n) => {
        const place = at.map((v, i) => mix(from[i], v, share)); // a child leaves from its parent
        const chosen = best.includes(at) && t - now * TURN > 0.9;
        dots.put(n, ...on(place), open * (chosen ? 1.7 : 1), chosen ? white : hill(place) > 0.75 ? sun : waiting);
      });
      dots.done();
    };
  },
};

const PAIRS = 6;
const STEP = 2.2; // seconds for one generation: copies leave, the best light up, the center moves
const STEPS = 8;
const MARKS = 4; // dots left behind at each step
const WALK = STEPS * STEP + 1.5;

export const strategy = {
  size, light, still: 3 * STEP + 1.2,
  create(stage) {
    const { scene } = stage;
    const on = createHill(stage);
    let center = START;
    const all = Array.from({ length: STEPS }, () => {
      // Evenly spread around the center, so that the pairs are easy to see.
      const turn = Math.random() * Math.PI;
      const moves = Array.from({ length: PAIRS }, (_, n) => {
        const angle = turn + (n * Math.PI) / PAIRS;
        return [Math.cos(angle), Math.sin(angle)].map((v) => v * (0.3 + Math.random() * 0.12));
      });
      const now = { from: center, ...drift(center, moves, hill, 0.32) };
      center = now.center;
      return now;
    });
    const copies = balls(scene, PAIRS * 2, 0.42);
    const heart = balls(scene, 1, 0.75);
    const [sun, white] = [color('--sun'), color('--apple')];
    const marks = balls(scene, STEPS * MARKS, 0.16); // the way it came
    return (seconds) => {
      const t = seconds % WALK;
      const open = closing(t, WALK);
      const now = Math.min(STEPS - 1, Math.floor(t / STEP));
      const since = t - now * STEP;
      const { from, copies: points, order, center: to } = all[now];
      const out = ease(since, 0, 0.5);
      const gone = ease(since, 1.3, 1.7);
      points.forEach((point, n) => {
        const good = since > 0.8 && order.indexOf(n) >= PAIRS;
        const place = point.map((v, i) => mix(from[i], v, out));
        copies.put(n, ...on(place), open * out * (1 - gone) * (good ? 1.3 : 1), good ? sun : waiting);
      });
      copies.done();
      const moved = ease(since, 1.3, 2);
      heart.put(0, ...on(from.map((v, i) => mix(v, to[i], moved)), 0.7), open, white);
      heart.done();
      all.forEach((step, n) => {
        for (let i = 0; i < MARKS; i++) {
          const passed = n < now || (n === now && moved > i / MARKS);
          marks.put(n * MARKS + i, ...on(step.from.map((v, k) => mix(v, step.center[k], i / MARKS)), 0.2), passed ? open : 0, white);
        }
      });
      marks.done();
    };
  },
};
