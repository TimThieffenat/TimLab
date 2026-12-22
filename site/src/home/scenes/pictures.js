// What the floor of cubes at the top of the home page draws (pixels.js). A picture has a name, a duration and
// step(elapsed), then draw(put), which raises cubes: put(x, y, kind, share). They are not videos: the games are played
// and the algorithms run for real, on a floor of COLUMNS by ROWS cubes.
import { bestAction } from '../../demos/neurotrain.js';
import { PADDLE, Pong, SIZE as FIELD, STEP_MS } from '../../demos/pong/game.js';
import { Snake } from '../../demos/snake/game.js';
import { convolve, kMeans, nearest } from './algorithms.js';

export const COLUMNS = 28;
export const ROWS = 18;

const still = { step() {} };
const drawRows = (rows, left, top, put) =>
  rows.forEach((row, y) => [...row].forEach((kind, x) => kind !== '.' && put(left + x, top + y, kind)));

// # green, o white, + dark green
export function timLab() {
  const rows = [
    '#####.###.#...#',
    '..#....#..##.##',
    '..#....#..#.#.#',
    '..#....#..#...#',
    '..#...###.#...#',
    '...............',
    'o....ooo..oooo.',
    'o...o...o.o...o',
    'o...ooooo.oooo.',
    'o...o...o.o...o',
    'oooo.o.o..oooo.',
  ];
  return { ...still, name: '', seconds: 5, draw: (put) => drawRows(rows, 6, 3, put) };
}

// A frame around a square of `side` cubes, in the middle of the floor. Returns where the square starts.
function frame(side, put) {
  const [left, top] = [(COLUMNS - side) / 2, (ROWS - side) / 2];
  for (let n = -1; n <= side; n++) {
    for (const [x, y] of [[n, -1], [n, side], [-1, n], [side, n]]) put(left + x, top + y, '+');
  }
  return [left, top];
}

const STEP = 0.11; // seconds between two moves of the snake

export function snake(model) {
  const move = () => game.step(bestAction(model, game.observe()));
  let game;
  // Starts in the middle of a game, when the snake is already long.
  const restart = () => {
    for (let tries = 0; tries < 40; tries++) {
      game = new Snake(Math.random, { size: ROWS - 2 });
      while (!game.done && game.score < 12) move();
      if (!game.done) return;
    }
  };
  restart();
  let waiting = 0;
  return {
    name: 'Snake, played by an AI I trained',
    seconds: 10,
    step(elapsed) {
      for (waiting += elapsed; waiting >= STEP; waiting -= STEP) game.done ? restart() : move();
    },
    draw(put) {
      const [left, top] = frame(game.size, put);
      game.body.forEach(([x, y], n) => put(left + x, top + y, n % 2 ? '*' : '#', n ? 0.85 : 1.35));
      if (game.food) put(left + game.food[0], top + game.food[1], 'o');
    },
  };
}

export function pong(model) {
  let game = new Pong();
  let waiting = 0;
  // Things move by less than a cube: each cube rises with the part of it that is covered.
  const cover = (from, length, n) => Math.max(0, Math.min(from + length, n + 1) - Math.max(from, n));
  return {
    name: 'Pong, between two AIs I trained',
    seconds: 10,
    step(elapsed) {
      for (waiting += elapsed; waiting >= STEP_MS / 1000; waiting -= STEP_MS / 1000) {
        if (game.done) game = new Pong();
        game.step([0, 1].map((player) => bestAction(model, game.observe(player))));
      }
    },
    draw(put) {
      const [left, top] = frame(FIELD, put);
      for (let y = 0; y < FIELD; y++) {
        if (y % 3 < 2) for (const x of [FIELD / 2 - 1, FIELD / 2]) put(left + x, top + y, '+', 0.35);
        game.paddles.forEach((paddle, player) => {
          const share = cover(paddle, PADDLE, y);
          if (share) put(left + player * (FIELD - 1), top + y, '#', share);
        });
        for (let x = 0; x < FIELD; x++) {
          const share = cover(game.x, 1, x) * cover(game.y, 1, y);
          if (share) put(left + x, top + y, 'o', share);
        }
      }
    },
  };
}

const PAUSE = 1.1; // seconds before the first step, then for each step

// k-means: each point joins the nearest center, then each center moves to the middle of its points.
export function groups() {
  const noise = () => (Math.random() + Math.random() - 1) * 4.6;
  const spots = new Map();
  for (const [x, y] of [[5.5, 5], [14, 12.5], [22, 5.5]]) {
    for (let n = 0; n < 18; n++) {
      const point = [Math.round(x + noise()), Math.round(y + noise())];
      spots.set(String(point), point);
    }
  }
  const points = [...spots.values()];
  const steps = Array.from({ length: 20 }, () => kMeans(points, [0, 1, 2].map(() => points[Math.floor(Math.random() * points.length)])))
    .sort((a, b) => spread(points, a) - spread(points, b))[0];
  let time = 0;
  return {
    name: 'K-means, from NeuroTrain: every point finds its group',
    seconds: Math.max(7, PAUSE * (steps.length + 2)),
    step: (elapsed) => (time += elapsed),
    draw(put) {
      const step = Math.floor(time / PAUSE) - 1;
      const { centers } = steps[Math.min(steps.length - 1, Math.max(0, step))];
      const kinds = ['#', 'o', '*'];
      if (step >= 0) {
        for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLUMNS; x++) put(x, y, kinds[nearest(centers, [x, y])], 0.12);
      }
      points.forEach(([x, y]) => put(x, y, step < 0 ? '+' : kinds[nearest(centers, [x, y])], 0.8));
      if (step >= 0) centers.forEach(([x, y], n) => put(Math.round(x), Math.round(y), kinds[n], 2));
    },
  };
}
const spread = (points, steps) => {
  const { centers } = steps.at(-1);
  return points.reduce((sum, [x, y]) => sum + Math.min(...centers.map(([cx, cy]) => (cx - x) ** 2 + (cy - y) ** 2)), 0);
};

const DIGIT = [
  '............',
  '..########..',
  '..#.........',
  '..#.........',
  '..#.........',
  '..#######...',
  '.........#..',
  '.........#..',
  '.........#..',
  '.........#..',
  '..#######...',
  '............',
];
const FILTER = [[-1, -1, -1], [2, 2, 2], [-1, -1, -1]].map((row) => row.map((weight) => weight / 6));

// A convolution: the filter passes over the picture on the left, what it finds appears on the right.
export function filter() {
  const found = convolve(DIGIT.map((row) => [...row].map((kind) => Number(kind === '#'))), FILTER);
  const side = found.length;
  let time = 0;
  return {
    name: 'A convolution, from NeuroTrain: the filter keeps the horizontal lines',
    seconds: 10,
    step: (elapsed) => (time += elapsed),
    draw(put) {
      const at = Math.min(side * side, Math.floor(Math.max(0, time - 1) * 15));
      const [fx, fy] = [at % side, Math.floor(at / side)];
      DIGIT.forEach((row, y) => [...row].forEach((kind, x) => {
        const under = at < side * side && x >= fx && x < fx + 3 && y >= fy && y < fy + 3;
        put(1 + x, 3 + y, kind === '#' ? 'o' : '+', (kind === '#' ? 0.8 : 0.15) + (under ? 0.7 : 0));
      }));
      found.forEach((row, y) => row.forEach((value, x) => {
        const done = y * side + x < at;
        put(17 + x, 4 + y, done && value > 0.2 ? '#' : '+', done ? 0.15 + value : 0.15);
      }));
    },
  };
}
