// Racer rules: exact copy of workshop/games/racer.py. Change one and you must change the other.
// Lengths are in tiles, speeds in tiles per step. No sine or cosine: their last digits differ from Python's. Square roots do not.

export const SIZE = 14; // the track fits in a square of SIZE x SIZE tiles
export const ROAD = 0.38; // half the width of the road
export const STEP_MS = 50;
const FEWEST = 5; // bends of a track
const MOST = 30;
const BACKTRACK = 5; // bends given up at most when the way is blocked
const ACCELERATION = 0.01;
const DRAG = 0.045;
export const TOP_SPEED = ACCELERATION / DRAG;
const BRAKE = 0.02;
const MIN_SPEED = 0.045;
const GRIP = 0.5; // share of the sideways slide kept at each step
const TURN = 0.24; // radians per step with the wheel fully turned
const WHEEL = 0.34; // how much of its way the wheel turns per step
const GRASS = 0.7; // share of the speed kept at each step on the grass
const RESPITE = 30; // steps a forgiving run allows on the grass
const PATIENCE = 120; // steps allowed without reaching a new tile
const SURE = 1; // the AI only turns the wheel when its answer goes past this, on one side or the other
const SHORTCUT = 6; // tiles reached at once by cutting across the grass, at most
// The AI sees inside an oval around the car, longer toward the front.
const FRONT = 4;
const BACK = 0.7;
const SIDE = 1.2;
// Possible numbers of rays, with the cosine and sine of the angle between two of them.
const RAYS = {
  12: [0.8660254037844387, 0.4999999999999999],
  20: [0.9510565162951535, 0.3090169943749474],
  32: [0.9807852804032304, 0.1950903220161282],
};

// The end of each ray around a car heading toward +x: from behind it, by its left, its front, then its right.
export function oval(rays) {
  const [cos, sin] = RAYS[rays];
  let [x, y] = [-1, 0];
  return Array.from({ length: rays }, () => {
    // Points of a circle, stretched: this puts more rays toward the front, where the car needs them.
    const end = [(x * (FRONT + BACK)) / 2 + (FRONT - BACK) / 2, y * SIDE];
    [x, y] = [x * cos - y * sin, x * sin + y * cos];
    return end;
  });
}

// The rays that an AI gets: it drives as well or better without the one right behind it (workshop/games/racer.py).
export const eyes = (rays) => oval(rays).slice(1);
// The number of rays of a network: one input for each of its eyes, and one for the speed.
export const raysOf = ({ layers: [{ in_features: inputs }] }) => inputs;
// The action of a network that answers with a wheel, from left to right, and a pedal: accelerate above zero, brake below.
export const choose = ([wheel, pedal]) => (wheel > SURE ? 2 : wheel < -SURE ? 1 : 0) + (pedal > 0 ? 0 : 3);

const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const key = (x, y) => y * SIZE + x;
const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;

// Walks at random from a random tile, turning after 1 to 3 tiles. When the way is blocked, it goes back a few bends and
// tries another one.
function draw(rng) {
  const bends = FEWEST + Math.floor(rng() * (MOST - FEWEST + 1));
  const tiles = [[Math.floor(rng() * SIZE), Math.floor(rng() * SIZE)]];
  const ways = []; // the straight lines so far: direction, and number of tiles before each
  while (ways.length <= bends) {
    let [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][Math.floor(rng() * 4)];
    if (ways.length) {
      [dx, dy] = ways.at(-1);
      [dx, dy] = rng() < 0.5 ? [-dy, dx] : [dy, -dx];
    }
    ways.push([dx, dy, tiles.length]);
    const length = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < length; i++) {
      const [x, y] = [tiles.at(-1)[0] + dx, tiles.at(-1)[1] + dy];
      if (!inside(x, y) || tiles.some(([tx, ty]) => tx === x && ty === y)) {
        const kept = Math.max(0, ways.length - 1 - Math.floor(rng() * BACKTRACK));
        tiles.length = ways[kept][2];
        ways.length = kept;
        break;
      }
      tiles.push([x, y]);
    }
  }
  return tiles;
}

export class Track {
  constructor(rng = Math.random) {
    this.tiles = draw(rng);
    // Directions in which the car leaves and enters each tile. Both ends of the track are straight.
    this.exits = this.tiles.slice(1).map((tile, i) => minus(tile, this.tiles[i]));
    this.exits.push(this.exits.at(-1));
    this.entries = [this.exits[0], ...this.exits.slice(0, -1)];
    this.index = new Map(this.tiles.map(([x, y], i) => [key(x, y), i]));
    this.length = this.tiles.length - 1; // tiles to reach before the finish
  }

  at(x, y) {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    return inside(tx, ty) ? this.index.get(key(tx, ty)) : undefined;
  }

  get bends() {
    return this.tiles.filter((_, i) => this.bend(i)).length;
  }

  // -1 if tile i bends left, 1 if it bends right, 0 if it is straight or past the finish.
  bend(i) {
    if (i > this.length) return 0;
    const [ax, ay] = this.entries[i];
    const [bx, by] = this.exits[i];
    return ax * by - ay * bx || 0; // never -0
  }

  onRoad(x, y) {
    const i = this.at(x, y);
    if (i === undefined) return false;
    // Lists are read by their numbers here: taking them apart is slower, and ranking ten AIs calls this a million times.
    const tile = this.tiles[i];
    const [entry, exit] = [this.entries[i], this.exits[i]];
    const ax = entry[0];
    const ay = entry[1];
    const bx = exit[0];
    const by = exit[1];
    x -= tile[0] + 0.5;
    y -= tile[1] + 0.5;
    if (ax === bx && ay === by) return Math.abs(x * ay - y * ax) <= ROAD;
    // A bend is a quarter of a ring around the corner between its entry and its exit.
    x -= (bx - ax) / 2;
    y -= (by - ay) / 2;
    const squared = x * x + y * y;
    return (0.5 - ROAD) * (0.5 - ROAD) <= squared && squared <= (0.5 + ROAD) * (0.5 + ROAD);
  }
}

export class Racer {
  // Pass a track to drive it again. Leaving the road ends the run at once, unless forgiving: then the grass slows the
  // car, and the run only ends if it stays there too long. rays is one of RAYS: how many lines leave the car.
  constructor(rng = Math.random, track = new Track(rng), forgiving = false, rays = 20) {
    this.oval = eyes(rays);
    this.track = track;
    this.forgiving = forgiving;
    this.reached = 0; // tiles passed
    const [x, y] = track.tiles[0];
    this.x = x + 0.5;
    this.y = y + 0.5;
    this.heading = track.entries[0];
    this.speed = forgiving ? 0 : MIN_SPEED;
    this.slide = 0; // sideways speed, to the right of the car
    this.wheel = 0; // from -1, fully left, to 1, fully right
    this.lost = 0; // steps in a row on the grass
    this.steps = 0;
    this.waiting = 0;
    this.finished = false;
    this.done = false;
  }

  // Percentage of the track driven.
  get score() {
    return Math.floor((100 * this.reached) / this.track.length);
  }

  // Share of a ray, from 0 to 1, before it meets the edge of the road. 1: no edge that close.
  look([ex, ey]) {
    const [hx, hy] = this.heading;
    const dx = hx * ex - hy * ey;
    const dy = hx * ey + hy * ex;
    const free = (share) => this.track.onRoad(this.x + dx * share, this.y + dy * share);
    let near = 0;
    let step = 1 / 32; // an eighth of a tile at most, to notice the grass between two roads
    while (near < 1 && free(near + step)) near += step;
    for (let i = 0; near < 1 && i < 3; i++) {
      step /= 2;
      if (free(near + step)) near += step;
    }
    return near;
  }

  sight() {
    return this.oval.map((end) => this.look(end));
  }

  // The edge of the road along each ray, then the speed.
  observe() {
    return [...this.sight(), (this.speed * DRAG) / ACCELERATION];
  }

  // action: 0 straight on, 1 left, 2 right while accelerating; 3, 4, 5 the same while braking.
  // For people only: 6, 7, 8 with no pedal, and 9, 10, 11 while braking to a stop.
  step(action) {
    const pedal = Math.floor(action / 3);
    const slowest = pedal < 2 ? MIN_SPEED : 0;
    let [hx, hy] = this.heading;
    const vx = hx * this.speed - hy * this.slide;
    const vy = hy * this.speed + hx * this.slide;
    const target = [0, -1, 1][action % 3];
    this.wheel += Math.min(Math.max(target - this.wheel, -WHEEL), WHEEL);
    const turn = this.wheel * TURN * Math.min(this.speed / MIN_SPEED, 1); // a stopped car does not turn
    [hx, hy] = [hx - hy * turn, hy + hx * turn];
    const length = Math.sqrt(hx * hx + hy * hy);
    [hx, hy] = this.heading = [hx / length, hy / length];
    // The car turns first, then its tires bring its movement back in line.
    this.speed = vx * hx + vy * hy;
    this.slide = (vy * hx - vx * hy) * GRIP;
    this.speed += [ACCELERATION, -BRAKE, 0, -BRAKE][pedal] - this.speed * DRAG;
    this.speed = Math.max(this.speed, slowest);
    this.x += hx * this.speed - hy * this.slide;
    this.y += hy * this.speed + hx * this.slide;
    this.steps++;
    this.waiting++;

    const onRoad = this.track.onRoad(this.x, this.y);
    if (this.forgiving) {
      this.lost = onRoad ? 0 : this.lost + 1;
      if (this.lost) this.speed = Math.max(this.speed * GRASS, slowest);
    }
    if (this.forgiving ? this.lost > RESPITE : !onRoad || this.waiting > PATIENCE) {
      this.done = true;
      return -1;
    }
    const ahead = (this.track.at(this.x, this.y) ?? 0) - this.reached;
    if (ahead < 1 || ahead > SHORTCUT) return 0;
    this.reached += ahead;
    this.waiting = 0;
    this.finished = this.done = this.reached === this.track.length;
    return 1;
  }
}
