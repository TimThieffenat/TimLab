// The results of Bullseye for its page: plays its courses with the very networks and the very rules of the website.
//     node results_bullseye.mjs [runs]          runs on each course, 40 if not given; about 30 minutes on 4 cores
// Run it again after each training: tests/results.test.js compares the stages.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const site = new URL('../site/src/', import.meta.url);
const load = (path) => import(new URL(`demos/bullseye/${path}.js`, site));
const [{ act, createDriver, HOLD, targets }, { Bullseye, MISSED, SPEED, STEP_MS }, { COURSES, lay, randomCourse }, { createBot }, { COLUMNS, picture, ROWS }] = await Promise.all(['driver', 'game', 'courses', 'bot', 'camera'].map(load));
const data = new URL('data/bullseye/', site);
const read = (name) => JSON.parse(readFileSync(new URL(name, data), 'utf8'));

const LIMIT = 3200; // steps, 80 seconds, as in workshop/bullseye_together.py
const NEW = 800_000; // the random courses from here on are never used for training, see train_bullseye_eye.py
const names = [...Object.keys(COURSES), 'random'];

// As in workshop/train_bullseye.py: what is left of a course that is not finished counts as very slow, and its red targets as missed.
function marks(game) {
  const left = game.done ? 0 : ((game.course.long - game.s) / SPEED) * 3;
  const missed = game.missed + (game.done ? 0 : game.targets.filter(({ red, off, over }) => red && off === null && !over).length);
  const reds = game.targets.filter(({ red }) => red).length;
  return { finished: Number(game.done), total: game.total + left + MISSED * (missed - game.missed), found: (reds - missed) / reds, wrong: game.wrong, off: game.hits.map(({ off }) => off) };
}

// Where each target shows in the picture: what changes when it is taken away.
function shown(game, before) {
  const all = game.targets.filter(({ up, over, off }) => up >= 0 && !over && off === null);
  return all.map((target) => {
    target.over = true;
    const without = picture(game, new Float32Array(3 * ROWS * COLUMNS));
    target.over = false;
    let [many, x, y] = [0, 0, 0];
    for (let n = 0; n < ROWS * COLUMNS; n++) {
      if ([0, 1, 2].every((color) => Math.abs(before[n + color * ROWS * COLUMNS] - without[n + color * ROWS * COLUMNS]) < 0.15)) continue;
      many++;
      x += n % COLUMNS;
      y += Math.floor(n / COLUMNS);
    }
    return { red: target.red, many, x: x / many, y: y / many };
  }).filter(({ many }) => many >= 2);
}

// What the CNN says of each target in the picture: red, green or nothing. Last row: the pictures without any target.
function check(game, { picture: colors, found }, table) {
  const real = shown(game, colors);
  const place = ({ right, up }) => [((right + 1) * COLUMNS) / 2 - 0.5, (ROWS - up * COLUMNS) / 2 - 0.5];
  if (!real.length) return void table[2][found.length ? (found[0].red ? 0 : 1) : 2]++;
  for (const { red, x, y } of real) {
    const near = found.map((one) => ({ one, far: Math.hypot(place(one)[0] - x, place(one)[1] - y) })).filter(({ far }) => far < 4).sort((a, b) => a.far - b.far || 0);
    const said = near.find(({ one }) => one.red === red) ?? near[0];
    table[red ? 0 : 1][said ? (said.one.red ? 0 : 1) : 2]++;
  }
}

function play(name, seed, stage) {
  const game = new Bullseye(name === 'random' ? randomCourse(NEW + seed) : lay(COURSES[name]), seed);
  const table = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  if (stage === 'player') {
    const bot = createBot(game);
    while (!game.done && game.steps < LIMIT) {
      const { fire, ...input } = bot();
      if (fire) game.shoot();
      game.step(input);
    }
  } else {
    const driver = createDriver({ eye: read('eye.json'), ...read(stage) });
    let thought;
    game.begun = true;
    for (let step = 0; step < LIMIT && !game.done; step++) {
      if (step % HOLD === 0) thought = driver.drive(game);
      if (step % 20 === 0) check(game, thought, table);
      act(game, thought.action);
    }
  }
  return { ...marks(game), table };
}

if (!isMainThread) {
  for (const [name, seed, stage] of workerData) parentPort.postMessage({ name, stage, ...play(name, seed, stage) });
} else {
  const runs = Number(process.argv[2] ?? 40);
  const stages = readdirSync(data).filter((file) => /^\d+\.json$/.test(file)).sort();
  const jobs = [...stages, 'player'].flatMap((stage) => names.flatMap((name) => Array.from({ length: runs }, (_, seed) => [name, seed, stage])));
  const all = [];
  const many = availableParallelism();
  await Promise.all(Array.from({ length: many }, (_, n) => new Promise((done, fail) => {
    new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, job) => job % many === n) }).on('message', (one) => all.push(one)).on('error', fail).on('exit', done);
  })));
  const round = (value, digits) => Number(value.toFixed(digits));
  const mean = (values) => values.reduce((a, b) => a + b, 0) / (values.length || 1);
  const sheet = (stage) => Object.fromEntries(names.map((name) => {
    const mine = all.filter((one) => one.name === name && one.stage === stage);
    const of = (what) => mean(mine.map((one) => one[what]));
    const off = mine.flatMap((one) => one.off);
    return [name, { total: round(of('total'), 1), finished: round(of('finished'), 2), found: round(of('found'), 3), wrong: round(of('wrong'), 2), off: off.length ? round(mean(off), 2) : null }];
  }));
  const last = all.filter(({ stage }) => stage === stages.at(-1));
  writeFileSync(new URL('data/results/bullseye.json', site), JSON.stringify({
    runs,
    table: [0, 1, 2].map((row) => [0, 1, 2].map((column) => last.reduce((sum, { table }) => sum + table[row][column], 0))),
    player: sheet('player'),
    stages: stages.map((stage) => ({ generation: parseInt(stage, 10), courses: sheet(stage) })),
  }));
}
