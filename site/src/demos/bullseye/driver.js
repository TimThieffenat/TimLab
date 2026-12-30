// The AI of Bullseye: a CNN reads the picture, then a GRU runs, aims and shoots. Both were trained with NeuroTrain by
// workshop/train_bullseye_eye.py and workshop/train_bullseye.py.
//   const driver = createDriver(model);
//   const { action, picture, found, seen, old, memory, maps } = driver.drive(game);     every HOLD steps
//   act(game, action, (hit) => …);                                                    one step, hit being what it shot at
//   driver.forget();                                                                  a new run
import { createCNN, createGRU } from '../networks.js';
import { COLUMNS, heights, picture, ROWS } from './camera.js';
import { RELOAD, SPEED } from './game.js';

export const HOLD = 2; // steps between two decisions
const CELL = 4; // dots
export const [DOWN, ACROSS] = [ROWS / CELL, COLUMNS / CELL];
const SURE = 0.5; // from here on, the CNN has found something
const [RED, GREEN, ASIDE, ABOVE, CLOSE, WAY, HOP] = [0, 1, 2, 3, 4, 5, 6]; // what it tells for each cell
const HOPS = 6; // the ways in the middle, where a jump may help
const [TURNING, LIFTING] = [0.16, 0.08]; // radians per step at most
const { abs, cos, max, min, sin } = Math;

export const INPUTS = [
  ...Array.from({ length: ACROSS }, (_, n) => `Way ${n + 1}`),
  ...Array.from({ length: HOPS }, (_, n) => `Jump ${n + (ACROSS - HOPS) / 2 + 1}`),
  ...['Red', 'Next red', 'Green'].flatMap((name) => [`${name}: seen`, `${name}: side`, `${name}: height`, `${name}: closeness`]),
  'Speed ahead', 'Speed aside', 'In the air', 'Reloading', 'Gaze up or down',
];
export const ACTIONS = ['Run', 'Step aside', 'Turn', 'Look up or down', 'Jump', 'Shoot'];

// The targets the CNN finds: { red, right, up, close, sure }, cells side by side that see the same one being averaged.
export function targets({ values }) {
  const at = (what, row, column) => values[(what * DOWN + row) * ACROSS + column];
  const cells = Array.from({ length: DOWN * ACROSS }, (_, n) => [Math.floor(n / ACROSS), n % ACROSS]);
  const found = [];
  for (const color of [RED, GREEN]) {
    const left = new Set(cells.filter(([i, j]) => at(color, i, j) > SURE && at(color, i, j) >= at(1 - color, i, j)));
    while (left.size) {
      const best = [...left].reduce((a, b) => (at(color, ...b) > at(color, ...a) ? b : a));
      const middle = ([i, j]) => [j + at(ASIDE, i, j), i - at(ABOVE, i, j)];
      const [x, y] = middle(best);
      const same = cells.filter((cell) => at(color, ...cell) > 0.3 && abs(middle(cell)[0] - x) < 0.8 && abs(middle(cell)[1] - y) < 0.8);
      const mean = (what) => same.reduce((sum, cell) => sum + at(color, ...cell) * what(cell), 0) / same.reduce((sum, cell) => sum + at(color, ...cell), 0);
      left.delete(best);
      for (const cell of same) left.delete(cell);
      found.push({
        red: color === RED, sure: min(1, at(color, ...best)), close: mean((cell) => at(CLOSE, ...cell)),
        right: ((mean((cell) => middle(cell)[0]) + 0.5) * CELL * 2) / COLUMNS - 1,
        up: (ROWS - (mean((cell) => middle(cell)[1]) + 0.5) * CELL * 2) / COLUMNS,
      });
    }
  }
  return found;
}

// What the GRU receives, in the order of INPUTS.
function senses(game, { values }, found) {
  const mean = (what, column) => min(1, max(0, Array.from({ length: DOWN }, (_, row) => values[(what * DOWN + row) * ACROSS + column]).reduce((a, b) => a + b) / DOWN));
  const near = (red) => found.filter((target) => target.red === red).sort((a, b) => a.right ** 2 + a.up ** 2 - b.right ** 2 - b.up ** 2);
  const [reds, greens] = [near(true), near(false)];
  const [s, c] = [sin(game.yaw), cos(game.yaw)];
  return [
    ...Array.from({ length: ACROSS }, (_, n) => mean(WAY, n)),
    ...Array.from({ length: HOPS }, (_, n) => mean(HOP, n + (ACROSS - HOPS) / 2)),
    ...[reds[0], reds[1], greens[0]].flatMap((target) => (target ? [1, target.right, target.up, target.close] : [0, 0, 0, 0])),
    (-s * game.vx - c * game.vz) / SPEED, (c * game.vx - s * game.vz) / SPEED, game.air ? 1 : 0, game.reload / RELOAD, 2 * game.pitch,
  ];
}

// One step of the game. Squared, a small answer aims and a large one turns around.
export function act(game, [ahead, aside, turn, lift, leap, fire], shot) {
  game.yaw -= turn * abs(turn) * TURNING;
  game.pitch = min(0.9, max(-0.9, game.pitch + lift * abs(lift) * LIFTING));
  const hit = fire > 0 && game.shoot();
  if (hit) shot?.(hit);
  game.step({ ahead, aside, jump: leap > 0 });
}

export function createDriver({ eye, gates, out }) {
  const look = createCNN(eye);
  const think = createGRU({ gates, out });
  const input = new Float32Array(4 * ROWS * COLUMNS);
  return {
    forget: think.forget,
    drive(game) {
      const colors = picture(game, new Float32Array(3 * ROWS * COLUMNS));
      colors.forEach((value, n) => { input[n] = (value - 0.4) * 3; });
      heights(game, input.subarray(3 * ROWS * COLUMNS));
      const maps = look({ values: input, rows: ROWS, columns: COLUMNS });
      const found = targets(maps.at(-1));
      const seen = senses(game, maps.at(-1), found);
      return { picture: colors, maps, found, seen, ...think(seen) };
    },
  };
}
