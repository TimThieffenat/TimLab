// Under Snake: what the AI sees, what it learns, what sight changes, and how it still loses.
import { BoxGeometry, Color, CylinderGeometry } from 'three';
import { color } from '../../../demos/scene.js';
import { balls, closing, copies, createGround, high, low, waiting } from '../field.js';
import { add, ease, mix, paint } from '../parts.js';
import { light, middle, size, tray } from './tools.js';
import { stand } from '../field.js';

const [COLS, ROWS] = [17, 11];
const TILE = 1.8;
const spot = ([x, z]) => [middle + (x + 0.5 - COLS / 2) * TILE, middle + (z + 0.5 - ROWS / 2) * TILE];
const board = (scene, rise = 0) => createGround(scene, { x: middle, z: middle, cols: COLS, rows: ROWS, tile: TILE, rise });
const cell = (n) => [n % COLS, Math.floor(n / COLS)];
const shade = new Color();
const [sun, white, sky] = [color('--sun'), color('--apple'), color('--sky')];

export const sight = {
  size, light, still: 4.2,
  create({ scene, look }) {
    stand(scene);
    look(middle, middle, 36, 0.4);
    const ground = board(scene);
    const body = [[8, 6], [8, 7], [7, 7], [6, 7], [6, 6], [6, 5], [6, 4], [7, 4], [8, 4], [9, 4], [10, 4]];
    const dots = balls(scene, body.length + 1, 0.62);
    body.forEach((place, n) => dots.put(n, spot(place)[0], 0.9, spot(place)[1], n ? 1 : 1.35, sun));
    dots.put(body.length, spot([14, 2])[0], 0.9, spot([14, 2])[1], 1, white);
    dots.done();
    const reach = [1, 2, 3, 5, 10, 30];
    return (seconds) => {
      const t = (seconds / 1.6) % reach.length;
      const now = Math.floor(t);
      const radius = mix(reach[(now + reach.length - 1) % reach.length], reach[now], ease(t - now, 0, 0.3));
      ground.draw(() => 0, (n) => {
        const [x, z] = cell(n);
        const far = Math.hypot(x - body[0][0], z - body[0][1]);
        return shade.copy(low).lerp(high, Math.min(1, Math.max(0, radius + 0.6 - far)));
      });
    };
  },
};

export const values = {
  size, light, still: 9,
  create({ scene, look }) {
    stand(scene);
    look(middle, middle, 36, 0.55);
    const ground = board(scene, 1.6);
    const LOOP = 16;
    const apple = [13, 3];
    const steps = ([x, z]) => Math.abs(x - apple[0]) + Math.abs(z - apple[1]);
    // At random first, then always toward the higher value.
    const path = [[3, 8]];
    while (path.length < 24) {
      const [x, z] = path.at(-1);
      const next = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]].filter(([a, b]) => a > 0 && b > 4 && a < 8 && b < ROWS);
      path.push(next[Math.floor(Math.random() * next.length)]);
    }
    while (steps(path.at(-1))) {
      const [x, z] = path.at(-1);
      path.push(x === apple[0] || (z !== apple[1] && (x + z) % 2) ? [x, z + Math.sign(apple[1] - z)] : [x + Math.sign(apple[0] - x), z]);
    }
    const dots = balls(scene, 2, 0.7);
    return (seconds) => {
      const t = seconds % LOOP;
      const open = closing(t, LOOP);
      // The reward spreads from the apple, one cell farther at a time.
      ground.draw((n) => {
        const far = steps(cell(n));
        return open * 0.93 ** far * ease(t, 1.5 + far * 0.3, 2.6 + far * 0.3);
      });
      const at = Math.min(path.length - 1.001, t * 3.4);
      const [from, to] = [path[Math.floor(at)], path[Math.floor(at) + 1]].map(spot);
      const top = 0.3 + 1.6 * TILE * open * 0.93 ** steps(path[Math.round(at)]) * ease(t, 1.5 + steps(path[Math.round(at)]) * 0.3, 2.6 + steps(path[Math.round(at)]) * 0.3);
      dots.put(0, mix(from[0], to[0], at % 1), top + 0.7, mix(from[1], to[1], at % 1), open, sky);
      dots.put(1, spot(apple)[0], 0.3 + 1.6 * TILE * open * ease(t, 1.5, 2.6) + 0.7, spot(apple)[1], open * (1 - ease(at, path.length - 1.3, path.length - 1.01)), white);
      dots.done();
    };
  },
};

// Average apples of the best network for each sight, from data/timelines/snake/ (200 generations). A full board is 141.
const SCORES = [69, 84, 88, 88, 122, 141];

export const reach = {
  size, light, still: 6,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const base = 20.4;
    const long = 13 / 141;
    const across = (n) => middle + (n - 2.5) * 5;
    const bars = copies(scene, new BoxGeometry(1, 1, 1), 6, { roughness: 0.6 });
    // Under each bar, the circle the snake sees.
    SCORES.forEach((_, n) => {
      add(scene, new CylinderGeometry(0.35 + n * 0.3, 0.35 + n * 0.3, 0.3, 40), paint(high), across(n), 0.15, 23);
      add(scene, new CylinderGeometry(0.28, 0.28, 0.5, 20), paint(sun), across(n), 0.3, 23);
    });
    add(scene, new BoxGeometry(30, 1.2, 0.16), paint(waiting), middle, 0.6, base - 141 * long - 0.08);
    const LOOP = 9;
    return (seconds) => {
      const t = seconds % LOOP;
      const open = closing(t, LOOP);
      SCORES.forEach((score, n) => {
        const length = Math.max(0.05, score * long * open * ease(t, 0.3 + n * 0.45, 1.7 + n * 0.45));
        bars.put(n, across(n), 0.6, base - length / 2, [2.8, 1.2, length], shade.copy(high).lerp(sun, score / 141));
      });
      bars.done();
    };
  },
};

export const trapped = {
  size, light, still: 7,
  create({ scene, look }) {
    stand(scene);
    look(middle, middle, 36, 0.4);
    const ground = board(scene);
    ground.draw(() => 0);
    // Comes in from the left, then turns inward until no cell is left.
    const LENGTH = 34;
    const path = [];
    let [left, right, top, bottom] = [5, 11, 2, 8];
    for (let x = -6; x < left; x++) path.push([x, top]);
    while (left <= right && top <= bottom) {
      for (let x = left; x <= right; x++) path.push([x, top]);
      top++;
      for (let z = top; z <= bottom; z++) path.push([right, z]);
      right--;
      for (let x = right; x >= left; x--) path.push([x, bottom]);
      bottom--;
      for (let z = bottom; z >= top; z--) path.push([left, z]);
      left++;
    }
    const dots = balls(scene, LENGTH, 0.66);
    const end = path.length - 1;
    const LOOP = end / 6 + 3;
    return (seconds) => {
      const t = seconds % LOOP;
      const head = Math.min(end, t * 6);
      const stuck = ease(t, end / 6, end / 6 + 0.4);
      const open = closing(t, LOOP);
      for (let n = 0; n < LENGTH; n++) {
        const at = Math.max(0, head - n);
        const [from, to] = [path[Math.floor(at)], path[Math.ceil(at)]];
        const [x, z] = spot([mix(from[0], to[0], at % 1), mix(from[1], to[1], at % 1)]);
        dots.put(n, x, 0.9, z, from[0] < 0 || head < n ? 0 : open * (n ? 1 : 1.35), shade.copy(sun).lerp(n ? waiting : white, stuck));
      }
      dots.done();
    };
  },
};
