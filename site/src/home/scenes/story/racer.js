// Under Racer: ten cars on one track, the lines an AI measures, and a track that draws itself. With the real rules of the game.
import { BoxGeometry, Color } from 'three';
import { botAction } from '../../../demos/racer/bots.js';
import { Racer, SIZE, STEP_MS, Track } from '../../../demos/racer/game.js';
import { color } from '../../../demos/scene.js';
import { balls, closing, copies, high, low } from '../field.js';
import { ease, mix } from '../parts.js';
import { clock, light, middle, rod, size, tray } from './tools.js';

const [sun, white, sky] = [color('--sun'), color('--apple'), color('--sky')];
const road = color('--steel').lerp(color('--ink'), 0.4);
const UNIT = 18.6 / SIZE;
const at = (v) => middle + (v + 0.5 - SIZE / 2) * UNIT;
// A road made of slabs that touch: one on each tile, one between it and the next.
const slabs = (scene, count) => copies(scene, new BoxGeometry(1, 1, 1), count * 2, { roughness: 0.9 });
function pave(road, tiles, n, scale, tint, before = tiles[n - 1] ?? tiles[n]) {
  const tile = tiles[n];
  const wide = UNIT * 0.72;
  const across = tile[0] !== before[0];
  road.put(2 * n, at(tile[0]), 0.2, at(tile[1]), [wide * scale, 0.4, wide * scale], tint);
  road.put(2 * n + 1, at((tile[0] + before[0]) / 2), 0.2, at((tile[1] + before[1]) / 2), [(across ? UNIT : wide) * scale, 0.39, (across ? wide : UNIT) * scale], tint);
}

export const rivals = {
  size, light, still: 4,
  create(stage) {
    const { scene } = stage;
    tray(stage, 21);
    const { tiles } = new Track();
    const last = tiles.length - 1;
    const ground = slabs(scene, tiles.length);
    tiles.forEach((_, n) => pave(ground, tiles, n, 1, n && n < last ? road : sky));
    ground.done();
    const cars = balls(scene, 10, 0.48);
    // From 13.9 to 20 seconds, twice as fast as in the game.
    const times = Array.from({ length: 10 }, (_, n) => (13.9 + n * 0.65) / 2);
    const LOOP = times.at(-1) + 2;
    return (seconds) => {
      const t = seconds % LOOP;
      const open = closing(t, LOOP);
      times.forEach((time, n) => {
        const way = Math.min(last, (last * t) / time);
        const [from, to] = [tiles[Math.floor(way)], tiles[Math.ceil(way)]];
        const side = ((n % 3) - 1) * 0.16;
        cars.put(n, at(mix(from[0], to[0], way % 1) + side), 0.8, at(mix(from[1], to[1], way % 1) + side), open * (n ? 1 : 1.35), n ? (n % 2 ? sky : white) : sun);
      });
      cars.done();
    };
  },
};

export const rays = {
  size, light, still: 3,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const [COLS, ROWS, TILE] = [62, 36, 0.54]; // small blocks: lit under the road
    const SCALE = 5.4; // one tile of the game
    const ground = copies(scene, new BoxGeometry(TILE, 0.3, TILE), COLS * ROWS, { roughness: 0.9 });
    const COUNT = 12;
    const lines = Array.from({ length: COUNT - 1 }, () => rod(scene, sun, 0.16, 0.6)); // none right behind the car
    const ends = balls(scene, COUNT + 1, 0.34);
    const car = rod(scene, white, 0.9, 0.7);
    let game, before;
    const look = () => ({ x: game.x, y: game.y, heading: game.heading });
    const restart = () => {
      game = new Racer(Math.random, undefined, true, COUNT);
      for (let n = 0; n < 40; n++) game.step(botAction(game, 0.06)); // already on its way
      before = look();
    };
    restart();
    const drive = clock(STEP_MS * 1.6, () => {
      if (game.done) return restart();
      before = look();
      game.step(botAction(game, 0.05));
    });
    return (seconds, elapsed) => {
      const share = drive(elapsed);
      const [x, y] = [mix(before.x, game.x, share), mix(before.y, game.y, share)];
      const heading = game.heading.map((v, i) => mix(before.heading[i], v, share));
      for (let n = 0; n < COLS * ROWS; n++) {
        const [dx, dz] = [((n % COLS) + 0.5 - COLS / 2) * TILE, (Math.floor(n / COLS) + 0.5 - ROWS / 2) * TILE];
        ground.put(n, middle + dx, 0.15, middle + dz, 1, game.track.onRoad(x + dx / SCALE, y + dz / SCALE) ? road : low);
      }
      ground.done();
      const seen = game.sight();
      game.oval.forEach(([ex, ey], n) => {
        const [dx, dz] = [heading[0] * ex - heading[1] * ey, heading[0] * ey + heading[1] * ex].map((v) => v * seen[n] * SCALE);
        // The tray ends before the longest lines do.
        const fit = Math.min(1, 15.5 / Math.max(0.01, Math.abs(dx)), 9 / Math.max(0.01, Math.abs(dz)));
        lines[n](middle, middle, middle + dx * fit, middle + dz * fit);
        ends.put(n, middle + dx, 0.6, middle + dz, seen[n] < 1 && fit === 1 ? 1 : 0, white);
      });
      ends.done();
      car(middle - heading[0] * 0.9, middle - heading[1] * 0.9, middle + heading[0] * 0.9, middle + heading[1] * 0.9);
    };
  },
};

export const drawn = {
  size, light, still: 20,
  create(stage) {
    const { scene } = stage;
    tray(stage, 21);
    const { tiles } = new Track();
    // A wrong way out of tile n: a road that wanders until it meets itself or the edge.
    const detour = (n) => {
      const taken = new Set(tiles.slice(0, n + 2).map(String)); // the real way out too
      const lost = [tiles[n]];
      for (;;) {
        const [x, y] = lost.at(-1);
        const ways = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter((next) => next.every((v) => v >= 0 && v < SIZE) && !taken.has(String(next)));
        if (!ways.length) return lost;
        const [ox, oy] = lost.at(-2) ?? [x, y];
        const ahead = ways.find(([ax, ay]) => ax - x === x - ox && ay - y === y - oy);
        lost.push(ahead && Math.random() < 0.6 ? ahead : ways[Math.floor(Math.random() * ways.length)]);
        taken.add(String(lost.at(-1)));
      }
    };
    const detours = new Map();
    for (const share of [0.35, 0.7]) {
      const first = Math.floor(tiles.length * share);
      for (let tries = 0; tries < 200; tries++) {
        const n = Math.min(tiles.length - 2, first + (tries % 4));
        const lost = detour(n);
        if (lost.length < 5 || lost.length > 14) continue;
        detours.set(n, lost);
        break;
      }
    }
    const PACE = 7; // tiles per second
    const NEVER = 1e6;
    const pieces = []; // every tile laid, with the times it comes and, on a wrong way, goes
    let t = 0;
    const lay = (tile, before) => {
      pieces.push({ tile, before, start: t, end: NEVER });
      t += 1 / PACE;
    };
    tiles.forEach((tile, n) => {
      lay(tile, tiles[n - 1] ?? tile);
      if (!detours.has(n)) return;
      const lost = detours.get(n);
      const from = pieces.length;
      lost.slice(1).forEach((wrong, i) => lay(wrong, lost[i]));
      t += 0.6;
      const wrong = pieces.slice(from).reverse(); // taken back from the last one
      for (const piece of wrong) {
        piece.end = t;
        t += 0.6 / PACE;
      }
      t += 0.2;
    });
    const done = t;
    const whole = done + 4;
    const shift = 10 * whole + done + 2 - drawn.still; // the still picture shows the finished track
    const all = pieces.map(({ tile }) => tile);
    const ground = slabs(scene, pieces.length);
    const tint = new Color();
    return (seconds) => {
      const now = (seconds + shift) % whole;
      const open = 1 - ease(now, whole - 0.5, whole - 0.1);
      const over = ease(now, done, done + 0.3);
      pieces.forEach(({ before, start, end }, n) => {
        const shown = open * ease(now, start, start + 0.25) * (1 - ease(now, end, end + 0.2));
        const fresh = 1 - ease(now, start, start + 0.7);
        tint.copy(high).lerp(sun, Math.max(fresh, over * 0.55));
        if (end < NEVER) tint.lerp(white, ease(now, start + 0.3, end) * 0.8);
        pave(ground, all, n, shown, tint, before);
      });
      ground.done();
    };
  },
};
