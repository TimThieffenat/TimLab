// Everyone who lives in the room of the Sandbox page, without any drawing. Each one moves with the network of its own game:
// the cat and the mouse chase each other, the robot of Mover goes here and there, sometimes with a block, the car of
// Highway goes around the room on a road that nobody sees (road.js) and dodges the others, the snake looks for apples
// everywhere, the soldier of Bullseye runs around the steps and shoots at its targets (range.js), and the plane of Dogfight
// follows the owl (flight.js). The network of the owl was trained for this room (game.js).
//   const room = new Room(brains);     networks in the format of NeuroTrain: { cat, mouse, legs, car, snake, owl, shooter, plane }.
//                                    car and shooter: the two networks of a stage of Highway, and of Bullseye
//   room.tick();                       every TICK_MS
// Each sees the others as boxes. A box is [x0, y0, z0, x1, y1, z1], as everywhere in demos/blocks/.
import { advance, aim, HALF, landings, look, LOOSE, TALL } from '../blocks/physics.js';
import { Chase } from '../chase/game.js';
import { createDriver } from '../highway/driver.js';
import { bestAction, predict } from '../neurotrain.js';
import { Snake, WALL } from '../snake/game.js';
import { birdHits, birdLook, birdStep, SIDE, SPOT, touches } from './game.js';
import { Flight, place } from './flight.js';
import { inRoom, LANE, Range, SMALL, WIDE } from './range.js';
import { AROUND, Loop, onRoad, roadAt, TILE } from './road.js';

export const TICK_MS = 1000 / 60;
// All of them stand on the ground, off the road and the course of the shooter: steps in the middle, where the cat and the
// mouse chase each other and the robot climbs, and a refuge in two corners.
export const BLOCKS = [
  [4.1, 0, 6.2, 5.5, 0.8, 7.9], [5.5, 0, 6.2, 7.9, 1.6, 7.9], [6.3, 0, 4.1, 7.9, 0.8, 5.2],
  [0, 0, 0, 1.4, 0.8, 1.4], [10.6, 0, 0, 12, 0.8, 1.4],
];
export const CELL = 0.6; // for the snake, the room is a board of cells this wide
const CELLS = SIDE / CELL;
export const PACE = { cat: 3, mouse: 3, robot: 3, car: 6, owl: 3, snake: 12, shooter: 3, plane: 1 }; // ticks between two decisions. Zoom drives in slow motion: its own game takes one every 3
const LATER = { shooter: 1 }; // not in the same tick as Zoom: both have a picture to read
const LONGEST = 12; // the snake stops growing there, or it would be in everyone's way
const CRATES = [[4.4, 0, 4.1], [5.4, 0, 4.9]];
const NOWHERE = Array(6).fill(-99);
const WALLS = [[-1, -1, -1, 13, 0, 13], [-1, 0, -1, 13, 9, 0], [-1, 0, 12, 13, 9, 13], [-1, 0, 0, 0, 9, 12], [12, 0, 0, 13, 9, 12]];
const [TAKE, PUT, GO] = [0, 1, 2];
const PATIENCE = 160; // decisions before it gives up on a place it cannot reach
const VIGOR = 0.55; // share of its strength: it takes a walk, it is not in a race

const between = (low, high) => low + (high - low) * Math.random();
const cube = (x, y, z, half, tall) => [x - half, y, z - half, x + half, y + tall, z + half];
const onTrack = (x, z) => Math.abs(roadAt(x, z)[0]) < 2.4 || Math.abs(Math.max(Math.abs(x - SIDE / 2), Math.abs(z - SIDE / 2)) - SIDE / 2 + LANE) < WIDE / 2 + 0.4;

// A place on the ground at random, away from the boxes, and from the road and the course if it is to leave something there.
function ground(boxes, half = 0.5, off = false) {
  for (;;) {
    const [x, z] = [between(half, SIDE - half), between(half, SIDE - half)];
    if (!(off && onTrack(x, z)) && !touches(boxes, x, z, half, 0.05, 1)) return [x, 0, z];
  }
}

// Someone who slides and jumps, with the legs of an earlier Mover, that can be sent anywhere: it goes to a place, waits a little, then thinks of another one.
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
    // A block left there is in the way.
    const lost = crates.findIndex((o) => onTrack(middle(o)[0], middle(o)[2]));
    if (held < 0 && (lost >= 0 || Math.random() < 0.35)) return [TAKE, ...middle(crates[lost < 0 ? Math.floor(Math.random() * crates.length) : lost])];
    if (held >= 0 && Math.random() < 0.6) return [PUT, ...ground(boxes, 0.6, true)];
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

export class Room {
  constructor(brains) {
    this.brains = brains;
    this.ticks = 0;
    this.boxes = Object.fromEntries(['cat', 'mouse', 'robot', 'car', 'shooter', 'plane', 'crate0', 'crate1', ...Array.from({ length: LONGEST + 1 }, (_, n) => `snake${n}`)].map((name) => [name, NOWHERE]));
    this.robot = new Wanderer(brains.legs, [4.5, 0, 5.6], Object.values(this.boxes), CRATES);
    this.driver = createDriver(brains.car);
    this.start();
    this.owl = [6, 2.4, 6.6, 0.5, 0, 0, 1, 0];
    this.above = this.air();
    this.range = new Range(() => this.others('shooter'), brains.shooter);
    this.flight = new Flight(BLOCKS);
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
    if (name === 'car') return { ...this.car.car };
    if (name === 'owl') return [...this.owl];
    if (name === 'plane') return [...this.flight.plane];
    if (name === 'shooter') return { x: this.range.x, y: this.range.y, z: this.range.z, yaw: this.range.yaw };
    return null;
  }

  // How far the time is between the last two decisions of someone, from 0 to 1.
  share(name, progress) {
    if (name === 'snake' && this.waits) return 1;
    return this.ticks ? ((this.ticks - 1 + PACE[name] - (LATER[name] ?? 0)) % PACE[name] + progress) / PACE[name] : 1;
  }

  tick() {
    for (const [name, pace] of Object.entries(PACE)) {
      if ((this.ticks + pace - (LATER[name] ?? 0)) % pace || name === 'mouse') continue; // it moves with the cat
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

  // Zoom comes back where the road is free.
  start() {
    do this.car = new Loop(() => this.others('car'), Math.random() * AROUND); while (!this.car.clear);
    this.driver.forget();
    this.action = [0, 1, -1, -1, 0, 0, 0];
    this.wreck = 0; // decisions since the crash
  }

  movecar() {
    if (this.car.crashed) {
      if (++this.wreck < 10) return;
      this.start();
      this.before.car = this.now('car');
    }
    const { car: loop, driver } = this;
    loop.flow();
    this.action = driver.drive(loop).action;
    loop.step(this.action);
    const { x, y, s } = loop.car;
    const [ax, az, hx, hz] = onRoad(x, s);
    const [wide, deep] = [Math.abs(hx), Math.abs(hz)].map((along) => 0.2 + 0.2 * along); // half of it
    this.boxes.car = [ax - wide, y * TILE, az - deep, ax + wide, y * TILE + 0.3, az + deep];
  }

  moveshooter() {
    const { range } = this;
    const { falls } = range;
    range.play((hit) => (this.shot = hit)); // the last one, for the drawing
    if (range.falls > falls) this.before.shooter = this.now('shooter');
    this.boxes.shooter = cube(inRoom(range.x), range.y * SMALL, inRoom(range.z, 1), 0.2, 0.7);
  }

  moveplane() {
    if (this.flight.play(this.brains.plane, this.owl)) this.before.plane = this.now('plane');
    const [x, y, z] = place(this.flight.plane);
    this.boxes.plane = cube(x, y - 0.15, z, 0.3, 0.3);
  }

  moveowl() {
    const { owl, above } = this;
    birdStep(owl, predict(this.brains.owl, birdLook(owl, [...BLOCKS, ...this.others('plane')], above)));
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
    const { x, s } = this.car.car;
    const ahead = Array.from({ length: 5 }, (_, n) => onRoad(x, s + 1 + n)).map(([ax, az]) => cube(ax, 0, az, 0.3, 0.3)); // it looks before it crosses the road
    const boxes = [...BLOCKS, ...ahead, ...this.others('snake')];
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
