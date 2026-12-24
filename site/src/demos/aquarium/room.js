// Everyone who lives in the room of the Sandbox page, without any drawing. Each one moves with the network of its own game:
// the cat and the mouse chase each other, the robot of Mover goes here and there, sometimes with a block, the car of Racer
// goes round its track, and the snake looks for apples all over the room. The network of the owl was trained for this room
// (game.js).
//   const room = new Room(brains);     networks in the format of NeuroTrain: { cat, mouse, legs, car, snake, owl }
//   room.tick();                       every TICK_MS
// Each sees the others as boxes. A box is [x0, y0, z0, x1, y1, z1], as everywhere in demos/blocks/.
import { advance, aim, HALF, landings, look, LOOSE, TALL } from '../blocks/physics.js';
import { Chase } from '../chase/game.js';
import { bestAction, predict } from '../neurotrain.js';
import { Racer, SIZE, Track } from '../racer/game.js';
import { Snake, WALL } from '../snake/game.js';
import { birdHits, birdLook, birdStep, SIDE, SPOT, touches } from './game.js';

export const TICK_MS = 1000 / 60;
export const BLOCKS = [
  [0, 0, 0, 2.2, 0.8, 2.2], [2.2, 0, 0, 4.4, 1.6, 1.9], [5.3, 1.3, 0.2, 7, 1.6, 1.9], [7.9, 1.3, 0.2, 9.5, 1.6, 1.9],
  [10, 0, 0, 12, 0.8, 2.4], [5.1, 0, 4.3, 7, 0.8, 5.9],
];
// The track lies on the ground: x and z of its corner, then the size of a tile and how many there are.
export const TRACK = { x: 0.35, z: 7.7, tile: 1.3, wide: 4, deep: 3 };
export const CELL = 0.6; // for the snake, the room is a board of cells this wide
const CELLS = SIDE / CELL;
export const PACE = { cat: 3, mouse: 3, robot: 3, car: 3, owl: 3, snake: 12 }; // ticks between two decisions
const LONGEST = 12; // the snake stops growing there, or it would be in everyone's way
const CRATES = [[2, 0, 4.6], [9, 0, 4.4]];
const NOWHERE = Array(6).fill(-99);
const WALLS = [[-1, -1, -1, 13, 0, 13], [-1, 0, -1, 13, 9, 0], [-1, 0, 12, 13, 9, 13], [-1, 0, 0, 0, 9, 12], [12, 0, 0, 13, 9, 12]];
const [TAKE, PUT, GO] = [0, 1, 2];
const PATIENCE = 160; // decisions before it gives up on a place it cannot reach
const VIGOR = 0.55; // share of its strength: it takes a walk, it is not in a race

const between = (low, high) => low + (high - low) * Math.random();
const cube = (x, y, z, half, tall) => [x - half, y, z - half, x + half, y + tall, z + half];
const NEAR = 0.4; // someone this close to the track would stop the car
const onTrack = (x, z) => x > TRACK.x - NEAR && z > TRACK.z - NEAR && x < TRACK.x + TRACK.wide * TRACK.tile + NEAR && z < TRACK.z + TRACK.deep * TRACK.tile + NEAR;

// A place on the ground at random, away from the boxes and the track.
function ground(boxes, half = 0.5) {
  for (;;) {
    const [x, z] = [between(half, SIDE - half), between(half, SIDE - half)];
    if (!onTrack(x, z) && !touches(boxes, x, z, half, 0.05, 1)) return [x, 0, z];
  }
}

// Someone who slides and jumps, with the legs of Mover: it goes to a place, waits a little, then thinks of another one.
class Wanderer {
  constructor(legs, [x, y, z], others, crates) {
    this.legs = legs;
    const boxes = [...WALLS, ...BLOCKS, ...others, ...crates.map(([cx, cy, cz]) => cube(cx, cy, cz, LOOSE / 2, LOOSE))];
    this.world = { sliders: [[x, y, z, 0, 0, 0, 1, -1, 0, TALL, 0]], boxes: structuredClone(boxes), fixed: boxes.length - crates.length, falling: crates.map(() => 0) };
    this.pause = 20;
    this.errand = null; // [what, x, y, z]
  }

  get slider() { return this.world.sliders[0]; }
  get held() { return this.slider[7] < 0 ? -1 : this.slider[7] - this.world.fixed; }
  get crates() { return this.world.boxes.slice(this.world.fixed); }

  think() {
    const { crates, held } = this;
    const boxes = this.world.boxes.slice(WALLS.length);
    const middle = (o) => [(o[0] + o[3]) / 2, o[1], (o[2] + o[5]) / 2];
    // A block left on the track is in the way.
    const lost = crates.findIndex((o) => onTrack(middle(o)[0], middle(o)[2]));
    if (held < 0 && (lost >= 0 || Math.random() < 0.35)) return [TAKE, ...middle(crates[lost < 0 ? Math.floor(Math.random() * crates.length) : lost])];
    if (held >= 0 && Math.random() < 0.6) return [PUT, ...ground(boxes, 0.6)];
    if (Math.random() < 0.6) return [GO, ...ground(boxes)];
    const [x0, , z0, x1, y, z1] = BLOCKS[Math.floor(Math.random() * BLOCKS.length)];
    return [GO, between(x0 + 0.5, x1 - 0.5), y, between(z0 + 0.5, z1 - 0.5)];
  }

  step(others) {
    others.forEach((box, n) => this.world.boxes.splice(WALLS.length + BLOCKS.length + n, 1, box));
    const { slider: s, world } = this;
    const carries = s[7] >= 0 ? 1 : -1;
    if (this.pause > 0) {
      this.pause--;
      return advance(world, [[-s[3], -s[5], -1, carries, 0, 0, 0]]); // it brakes: nothing else stops it on this ground
    }
    if (!this.errand) [this.errand, this.spent] = [this.think(), 0];
    const [kind, x, y, z] = this.errand;
    const { seen, dx, dz } = look(world, 0, [x, y, z, 0, 0], [x, z]);
    const action = aim(predict(this.legs, [...seen, Number(kind === PUT), ...landings(world, 0, dx, dz)]), dx, dz);
    if (kind !== PUT) action[3] = kind === TAKE ? 1 : carries;
    const size = Math.max(1, Math.hypot(action[0], action[1]));
    action[0] *= VIGOR / size;
    action[1] *= VIGOR / size;
    advance(world, [action]);
    const there = s[6] > 0 && Math.hypot(x - s[0], z - s[2]) < SPOT && Math.abs(y - s[1]) < 0.05;
    const over = kind === TAKE ? s[7] >= 0 : kind === PUT ? s[7] < 0 : there;
    if (!over && ++this.spent < PATIENCE) return;
    this.errand = null;
    this.pause = kind === TAKE ? 6 : Math.round(between(15, 70));
  }
}

// A track that has no end: the tiles go around a rectangle.
function loop({ wide, deep }) {
  const tiles = [];
  for (let x = 1; x < wide; x++) tiles.push([x, 0]);
  for (let y = 1; y < deep; y++) tiles.push([wide - 1, y]);
  for (let x = wide - 2; x >= 0; x--) tiles.push([x, deep - 1]);
  for (let y = deep - 2; y >= 0; y--) tiles.push([0, y]);
  const exits = tiles.map(([x, y], n) => [tiles[(n + 1) % tiles.length][0] - x, tiles[(n + 1) % tiles.length][1] - y]);
  const index = new Map(tiles.map(([x, y], n) => [y * SIZE + x, n]));
  return Object.assign(Object.create(Track.prototype), { tiles, exits, entries: exits.map((_, n) => exits.at(n - 1)), index, length: Infinity });
}

export class Room {
  constructor(brains) {
    this.brains = brains;
    this.ticks = 0;
    this.boxes = Object.fromEntries(['cat', 'mouse', 'robot', 'car', 'crate0', 'crate1', ...Array.from({ length: LONGEST + 1 }, (_, n) => `snake${n}`)].map((name) => [name, NOWHERE]));
    this.robot = new Wanderer(brains.legs, [3.4, 0, 3.6], Object.values(this.boxes), CRATES);
    this.track = loop(TRACK);
    this.rays = brains.car.layers[0].in_features - 3;
    this.car = new Racer(Math.random, this.track, true, this.rays);
    this.owl = [6, 2.4, 6.6, 0.5, 0, 0, 1, 0];
    this.above = this.air();
    this.hatch();
    this.chase();
    this.before = {};
    for (const name of Object.keys(PACE)) this.before[name] = this.now(name);
  }

  // The boxes of everyone else.
  others(...names) {
    return Object.entries(this.boxes).map(([name, box]) => (names.some((one) => name.startsWith(one)) ? NOWHERE : box));
  }

  // Both start again somewhere else.
  chase() {
    this.game = new Chase({ blocks: [...BLOCKS, ...this.others('cat', 'mouse')], cubes: [] });
    this.rest = 0;
  }

  air() {
    for (;;) {
      const [x, y, z] = [between(1, SIDE - 1), between(1.5, 2.9), between(1, SIDE - 1)];
      if (!touches(BLOCKS, x, z, 0.6, y - 0.6, y + 0.6)) return [x, y, z];
    }
  }

  // What the drawing needs to place someone between its last two decisions.
  now(name) {
    if (name === 'cat' || name === 'mouse') return [...this.game.sliders[name === 'cat' ? 0 : 1]];
    if (name === 'robot') return { at: [...this.robot.slider], crates: structuredClone(this.robot.crates) };
    if (name === 'car') return { x: this.car.x, y: this.car.y, heading: this.car.heading, wheel: this.car.wheel };
    if (name === 'owl') return [...this.owl];
    return null;
  }

  // How far the time is between the last two decisions of someone, from 0 to 1.
  share(name, progress) {
    if (name === 'snake' && this.waits) return 1;
    return this.ticks ? ((this.ticks - 1) % PACE[name] + progress) / PACE[name] : 1;
  }

  tick() {
    for (const [name, pace] of Object.entries(PACE)) {
      if (this.ticks % pace || name === 'mouse') continue; // it moves with the cat
      this.before[name] = this.now(name);
      if (name === 'cat') this.before.mouse = this.now('mouse');
      this[`move${name}`]();
    }
    this.ticks++;
  }

  movecat() {
    const { game, boxes } = this;
    if (game.caught) {
      if (++this.rest < 14) return;
      this.chase();
      [this.before.cat, this.before.mouse] = [this.now('cat'), this.now('mouse')];
      return;
    }
    this.others('cat', 'mouse').forEach((box, n) => (game.boxes[WALLS.length + BLOCKS.length + n] = box));
    game.step(['cat', 'mouse'].map((name, side) => {
      const { seen, dx, dz } = game.observe(side);
      return aim(predict(this.brains[name], seen), dx, dz);
    }));
    ['cat', 'mouse'].forEach((name, side) => (boxes[name] = cube(...game.sliders[side].slice(0, 3), HALF, TALL)));
  }

  moverobot() {
    const { robot, boxes } = this;
    robot.step(this.others('robot', 'crate'));
    boxes.robot = cube(...robot.slider.slice(0, 3), HALF, TALL);
    robot.crates.forEach((box, n) => (boxes[`crate${n}`] = [...box]));
  }

  movecar() {
    const { car } = this;
    const [x, z] = [TRACK.x + car.x * TRACK.tile, TRACK.z + car.y * TRACK.tile];
    const [hx, hz] = car.heading;
    // Its network only knows the road: it brakes for whoever crosses it.
    this.braking = this.others('car').some((o) => {
      const [dx, dz] = [(o[0] + o[3]) / 2 - x, (o[2] + o[5]) / 2 - z];
      const ahead = dx * hx + dz * hz;
      return o[1] < 0.5 && ahead > 0 && ahead < 1.2 && Math.abs(dz * hx - dx * hz) < 0.55;
    });
    car.step(this.braking ? 9 : bestAction(this.brains.car, car.observe()));
    if (car.done) this.car = new Racer(Math.random, this.track, true, this.rays);
    this.boxes.car = cube(x, 0, z, 0.26, 0.3);
  }

  moveowl() {
    const { owl, above } = this;
    birdStep(owl, predict(this.brains.owl, birdLook(owl, [...BLOCKS, ...this.others()], above)));
    if (Math.hypot(...above.map((value, axis) => value - owl[axis])) < SPOT) this.above = this.air();
    if (!birdHits(owl, BLOCKS)) return;
    this.owl = [...this.air(), 0.5, 0, 0, 1, 0];
    this.before.owl = this.now('owl');
  }

  // A new snake, in the middle of the room.
  hatch() {
    this.snake = new Snake(Math.random, { size: CELLS });
    this.snake.walls = this.closed();
    this.snake.placeFood();
    this.tail = null; // the cell it has just left
    this.waits = 0; // the turns it has spent locked in
  }

  // The cells of the ground that something covers.
  closed() {
    const { size } = this.snake;
    const boxes = [...BLOCKS, [TRACK.x, 0, TRACK.z, TRACK.x + TRACK.wide * TRACK.tile, 1, TRACK.z + TRACK.deep * TRACK.tile], ...this.others('snake')];
    const walls = new Int32Array(size * size);
    for (const [x0, y0, z0, x1, , z1] of boxes) {
      if (y0 > 0.4) continue; // it goes under
      const [left, top] = [x0, z0].map((at) => Math.max(0, Math.floor(at / CELL + 0.25))); // a quarter of a cell is no trouble
      const [right, low] = [x1, z1].map((at) => Math.min(size, Math.ceil(at / CELL - 0.25)));
      for (let y = top; y < low; y++) walls.fill(WALL, y * size + left, Math.max(y * size + left, y * size + right));
    }
    return walls;
  }

  movesnake() {
    const { snake } = this;
    snake.walls = this.closed();
    if (snake.hunger > 100) { // someone is on its apple, or in the way
      snake.placeFood();
      snake.hunger = 0;
    }
    const free = [0, 1, 2].filter((action) => !snake.isDeadly(snake.nextHead((snake.direction + [0, 1, 3][action]) % 4)));
    if (!free.length) { // it lets them pass
      if (++this.waits > 40) this.hatch();
      return;
    }
    this.waits = 0;
    const wanted = bestAction(this.brains.snake, snake.observe());
    const last = snake.body.at(-1);
    this.tail = snake.step(free.includes(wanted) ? wanted : free[0]) > 0 ? null : last;
    if (!this.tail && snake.body.length > LONGEST) this.tail = snake.body.pop();
    for (let n = 0; n <= LONGEST; n++) {
      const [x, y] = snake.body[n] ?? NOWHERE;
      this.boxes[`snake${n}`] = cube((x + 0.5) * CELL, 0, (y + 0.5) * CELL, 0.22, 0.35);
    }
  }
}
