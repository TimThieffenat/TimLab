// Under Maze: the table of the AI, how the light travels back from the exit, the walk in the dark, and the same table in
// another maze. With the real mazes and the real trainings.
import { BoxGeometry, Color } from 'three';
import { LENGTH, MOVES } from '../../../demos/maze/game.js';
import { Learner } from '../../../demos/maze/learner.js';
import { mazesOf } from '../../../demos/maze/mazes.js';
import { buildWalker } from '../../../demos/maze/walker.js';
import { color } from '../../../demos/scene.js';
import { copies, high, low } from '../field.js';
import { ease, mix } from '../parts.js';
import { light, middle, size, tray } from './tools.js';

const [sun, white, gray, ink] = [color('--sun'), color('--apple'), color('--steel'), color('--ink')];
const faint = gray.clone().lerp(ink, 0.6);
const [home, other] = mazesOf(8);
const SIDE = home.size;
const SQUARES = SIDE * SIDE;
const UNIT = 18.4 / SIDE;
const at = (v) => middle + (v + 0.5 - SIDE / 2) * UNIT;
const cell = (square) => [square % SIDE, Math.floor(square / SIDE)];
const shade = new Color();
const share = (value) => Math.max(0, value);

// What the AI knows at the start of each game, up to `games`.
function lessons(games) {
  const learner = new Learner(home);
  const tables = [];
  while (tables.length < games) {
    tables.push(learner.table.slice());
    do learner.step(); while (!learner.maze.done);
    learner.next();
  }
  return tables;
}
const best = (table, square) => [0, 1, 2, 3].reduce((a, b) => (table[4 * square + b] > table[4 * square + a] ? b : a));
const worth = (table, square) => share(table[4 * square + best(table, square)]);

const floor = (scene) => copies(scene, new BoxGeometry(UNIT * 0.92, 1, UNIT * 0.92), SQUARES, { roughness: 0.8 });
const lay = (ground, square, height, tint) => {
  const [x, z] = cell(square);
  ground.put(square, at(x), height / 2, at(z), [1, height, 1], tint);
};

const isOpen = (maze, square, move) => maze.open[square].includes(String(move));
// Walls between two squares only, once each: the edge of the tray is enough around them.
const wallsOf = (maze) => Array.from({ length: SQUARES }, (_, square) => square).flatMap((square) => {
  const [x, z] = cell(square);
  return [x < SIDE - 1 && !isOpen(maze, square, 1) && { x: x + 0.5, z, turned: true }, z < SIDE - 1 && !isOpen(maze, square, 2) && { x, z: z + 0.5 }].filter(Boolean);
});
// The snake of the game: put(way, t, share of its size, knock, move). t is where its head is
// on the way, in squares. knock goes from 0 to 1 when it tries a move that a wall stops.
function snake(scene) {
  const { walker, crawl } = buildWalker();
  scene.add(walker);
  walker.position.set(at(0), 0.15, at(0));
  return (way, t, share, knock = 0, move) => {
    const last = Math.min(Math.ceil(t), way.length - 1);
    crawl(way.slice(Math.max(0, last - LENGTH - 1), last + 1).reverse().map(cell), last - t, { knock, move, first: way[1] === 1 ? 1 : 2, now: 1000 * t + 1000 });
    walker.scale.setScalar(Math.max(0.001, share) * UNIT);
    walker.visible = share > 0.01;
  };
}
const bars = (scene, count) => copies(scene, new BoxGeometry(1, 1, 1), count, { roughness: 0.6 });
const raise = (mesh, n, { x, z, turned }, height, tint) =>
  mesh.put(n, at(x), height / 2, at(z), height < 0.01 ? 0 : turned ? [0.2, height, UNIT * 1.08] : [UNIT * 1.08, height, 0.2], tint);

// The squares from the start to the exit, by the shortest way.
function wayOut() {
  const table = lessons(200).at(-1);
  const way = [0];
  while (way.at(-1) !== SQUARES - 1 && way.length < SQUARES) {
    const [dx, dz] = MOVES[best(table, way.at(-1))];
    way.push(way.at(-1) + dx + dz * SIDE);
  }
  return way;
}
const along = (way, t) => {
  const n = Math.min(Math.floor(t), way.length - 1);
  const [ax, az] = cell(way[n]);
  const [bx, bz] = cell(way[Math.min(n + 1, way.length - 1)]);
  return [mix(ax, bx, t - n), mix(az, bz, t - n)];
};

// From one game to the next, then a rest, and again.
const GAMES = 60;
const PACE = 5; // games per second
const lesson = (seconds) => {
  const t = Math.min((seconds % (GAMES / PACE + 3)) * PACE, GAMES - 1);
  return [Math.floor(t), Math.min(Math.floor(t) + 1, GAMES - 1), t % 1];
};

export const numbers = {
  size, light, still: 13,
  create(stage) {
    tray(stage, 21);
    const { scene } = stage;
    const tables = lessons(GAMES);
    const ground = floor(scene);
    for (let square = 0; square < SQUARES; square++) lay(ground, square, 0.12, low);
    ground.done();
    const columns = copies(scene, new BoxGeometry(0.6, 1, 0.6), 4 * SQUARES, { roughness: 0.6 });
    return (seconds) => {
      const [now, next, part] = lesson(seconds);
      for (let n = 0; n < 4 * SQUARES; n++) {
        const [x, z] = cell(Math.floor(n / 4));
        const [dx, dz] = MOVES[n % 4]; // each number stands on its side of the square
        const value = mix(share(tables[now][n]), share(tables[next][n]), part);
        const height = 0.2 + 3 * value;
        columns.put(n, at(x) + dx * UNIT * 0.28, height / 2, at(z) + dz * UNIT * 0.28, [1, height, 1], shade.copy(faint).lerp(sun, Math.min(1, value * 1.6)));
      }
      columns.done();
    };
  },
};

export const backward = {
  size, light, still: 5,
  create(stage) {
    tray(stage, 21);
    const { scene } = stage;
    const tables = lessons(GAMES);
    const ground = floor(scene);
    const places = wallsOf(home);
    const walls = bars(scene, places.length);
    places.forEach((place, n) => raise(walls, n, place, 1.1, gray));
    walls.done();
    return (seconds) => {
      const [now, next, part] = lesson(seconds);
      for (let square = 0; square < SQUARES; square++) {
        const value = square === SQUARES - 1 ? 1 : mix(worth(tables[now], square), worth(tables[next], square), part);
        shade.copy(low).lerp(high, Math.min(1, value * 2)).lerp(sun, value * value);
        lay(ground, square, 0.15 + 0.75 * value, square === SQUARES - 1 ? white : shade);
      }
      ground.done();
    };
  },
};

export const night = {
  size, light, still: 6,
  create(stage) {
    tray(stage, 21);
    const { scene } = stage;
    const way = wayOut();
    const places = wallsOf(home);
    const spots = [...Array.from({ length: SQUARES }, (_, square) => cell(square)), ...places.map(({ x, z }) => [x, z])];
    const near = ([x, z], [px, pz]) => Math.min(1, share((2.6 - Math.hypot(x - px, z - pz)) / 1.6));
    // What has been seen once the walker stands on each square of its way.
    const seen = [];
    way.forEach((square, n) => seen.push(spots.map((spot, i) => Math.max(seen[n - 1]?.[i] ?? 0, near(spot, cell(square))))));
    const ground = floor(scene);
    const walls = bars(scene, places.length);
    const walker = snake(scene);
    const RUN = way.length / 2.2;
    return (seconds) => {
      const t = seconds % (RUN + 3);
      const step = Math.min(t * 2.2, way.length - 1);
      const here = along(way, step);
      const open = 1 - ease(t, RUN + 2.4, RUN + 2.9);
      const lit = (n) => open * Math.max(near(spots[n], here), 0.35 * seen[Math.floor(step)][n]);
      for (let square = 0; square < SQUARES; square++) lay(ground, square, 0.15, square === SQUARES - 1 ? sun : shade.copy(ink).lerp(gray, 0.75 * lit(square)));
      places.forEach((place, n) => raise(walls, n, place, 1.1 * Math.min(1, 3 * lit(SQUARES + n)), shade.copy(ink).lerp(white, 0.7 * lit(SQUARES + n))));
      walker(way, step, open);
      for (const mesh of [ground, walls]) mesh.done();
    };
  },
};

export const elsewhere = {
  size, light, still: 14,
  create(stage) {
    tray(stage, 21);
    const { scene } = stage;
    const table = lessons(200).at(-1);
    const way = wayOut();
    // The same table in the other maze: it goes on until it asks for a wall, and asks for it forever.
    const lost = [0];
    while (lost.length < SQUARES && isOpen(other, lost.at(-1), best(table, lost.at(-1)))) {
      const [dx, dz] = MOVES[best(table, lost.at(-1))];
      lost.push(lost.at(-1) + dx + dz * SIDE);
    }
    const knock = best(table, lost.at(-1));
    const ground = floor(scene);
    for (let square = 0; square < SQUARES; square++) {
      const value = worth(table, square);
      lay(ground, square, 0.15, shade.copy(low).lerp(high, value));
    }
    ground.done();
    const [first, second] = [wallsOf(home), wallsOf(other)];
    const walls = bars(scene, first.length + second.length);
    const walker = snake(scene);
    const PACE = 5; // squares per second
    const change = way.length / PACE + 1;
    const leave = change + 1.2;
    const stuck = leave + (lost.length - 1) / PACE;
    const whole = stuck + 5;
    return (seconds) => {
      const t = seconds % whole;
      const swap = ease(t, change, change + 0.8) - ease(t, whole - 0.6, whole);
      first.forEach((place, n) => raise(walls, n, place, 1.1 * (1 - swap), gray));
      second.forEach((place, n) => raise(walls, first.length + n, place, 1.1 * swap, white));
      const push = t > stuck ? Math.abs(Math.sin((t - stuck) * 5)) : 0;
      const shown = 1 - ease(t, change, change + 0.3) + ease(t, change + 0.8, leave) - ease(t, whole - 0.6, whole - 0.1);
      const [path, step] = t < change + 0.3 ? [way, t * PACE] : [lost, share(t - leave) * PACE];
      walker(path, Math.min(step, path.length - 1), shown, push, knock);
      walls.done();
    };
  },
};
