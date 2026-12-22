// Racer rules: exact copy of workshop/games/racer.py. Change one and you must change the other.
// Lengths are in tiles, speeds in tiles per step. No sine or cosine: their last digits differ from Python's. Square roots do not.

export const SIZE = 10; // the track fits in a square of SIZE x SIZE tiles
export const ROAD = 0.38; // half the width of the road
export const STEP_MS = 50;
const BENDS = 15;
const ACCELERATION = 0.0042;
const DRAG = 0.03; // top speed: ACCELERATION / DRAG
const BRAKE = 0.008;
const MIN_SPEED = 0.03;
const GRIP = 0.5; // share of the sideways slide kept at each step
const TURN = 0.15; // radians per step with the wheel fully turned
const WHEEL = 0.34; // how much of its way the wheel turns per step
const GRASS = 0.7; // share of the speed kept at each step on the grass
const RESCUE = 20; // steps on the grass before the car is put back on the road
const PATIENCE = 120; // steps allowed without reaching a new tile
const VIEW = 2; // how far the AI sees
// Cosine and sine of 0, 25, 50 and 90 degrees to each side.
const RAYS = [
  [0, -1], [0.6427876096865394, -0.766044443118978], [0.9063077870366499, -0.42261826174069944],
  [1, 0],
  [0.9063077870366499, 0.42261826174069944], [0.6427876096865394, 0.766044443118978], [0, 1],
];

const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const key = (x, y) => y * SIZE + x;
const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;

// Walks at random from a random tile, turning after 1 to 3 tiles. null if the way is blocked.
function draw(rng) {
  let x = Math.floor(rng() * SIZE);
  let y = Math.floor(rng() * SIZE);
  let [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][Math.floor(rng() * 4)];
  const tiles = [[x, y]];
  for (let bend = 0; bend <= BENDS; bend++) {
    const length = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < length; i++) {
      x += dx;
      y += dy;
      if (!inside(x, y) || tiles.some(([tx, ty]) => tx === x && ty === y)) return null;
      tiles.push([x, y]);
    }
    [dx, dy] = rng() < 0.5 ? [-dy, dx] : [dy, -dx];
  }
  return tiles;
}

export class Track {
  constructor(rng = Math.random) {
    // Tries tracks until one fits without crossing itself.
    do this.tiles = draw(rng);
    while (!this.tiles);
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
    const [ax, ay] = this.entries[i];
    const [bx, by] = this.exits[i];
    x -= this.tiles[i][0] + 0.5;
    y -= this.tiles[i][1] + 0.5;
    if (ax === bx && ay === by) return Math.abs(x * ay - y * ax) <= ROAD;
    // A bend is a quarter of a ring around the corner between its entry and its exit.
    x -= (bx - ax) / 2;
    y -= (by - ay) / 2;
    const squared = x * x + y * y;
    return (0.5 - ROAD) * (0.5 - ROAD) <= squared && squared <= (0.5 + ROAD) * (0.5 + ROAD);
  }
}

export class Racer {
  // Pass a track to drive it again. Leaving the road ends the run, unless forgiving: then the grass slows the car,
  // which is soon put back on the road.
  constructor(rng = Math.random, track = new Track(rng), forgiving = false) {
    this.track = track;
    this.forgiving = forgiving;
    this.reached = 0; // tiles passed
    this.place();
    this.steps = 0;
    this.waiting = 0;
    this.finished = false;
    this.done = false;
  }

  // Puts the car where it entered the last tile it reached, almost stopped.
  place() {
    const [x, y] = this.track.tiles[this.reached];
    const [dx, dy] = this.track.entries[this.reached];
    const back = this.reached ? 0.4 : 0;
    this.x = x + 0.5 - dx * back;
    this.y = y + 0.5 - dy * back;
    this.heading = [dx, dy];
    this.speed = MIN_SPEED;
    this.slide = 0; // sideways speed, to the right of the car
    this.wheel = 0; // from -1, fully left, to 1, fully right
    this.lost = 0; // steps in a row on the grass
  }

  // Percentage of the track driven.
  get score() {
    return Math.floor((100 * this.reached) / this.track.length);
  }

  // Distance to the edge of the road in a direction relative to the car.
  look([cos, sin]) {
    const [hx, hy] = this.heading;
    const dx = hx * cos - hy * sin;
    const dy = hx * sin + hy * cos;
    const free = (distance) => this.track.onRoad(this.x + dx * distance, this.y + dy * distance);
    let near = 0;
    let step = 0.05; // small enough to notice the grass between two roads
    while (near < VIEW && free(near + step)) near += step;
    for (let i = 0; i < 2; i++) {
      step /= 2;
      if (free(near + step)) near += step;
    }
    return Math.min(near / VIEW, 1);
  }

  // The edge of the road in 7 directions, left to right, the speed, the slide, the wheel, the next 3 bends.
  observe() {
    return [
      ...RAYS.map((ray) => this.look(ray)),
      (this.speed * DRAG) / ACCELERATION,
      (this.slide * DRAG) / ACCELERATION,
      this.wheel,
      ...[1, 2, 3].map((i) => this.track.bend(this.reached + i)),
    ];
  }

  // action: 0 straight on, 1 left, 2 right while accelerating; 3, 4, 5 the same while braking.
  step(action) {
    let [hx, hy] = this.heading;
    const vx = hx * this.speed - hy * this.slide;
    const vy = hy * this.speed + hx * this.slide;
    const target = [0, -1, 1][action % 3];
    this.wheel += Math.min(Math.max(target - this.wheel, -WHEEL), WHEEL);
    const turn = this.wheel * TURN;
    [hx, hy] = [hx - hy * turn, hy + hx * turn];
    const length = Math.sqrt(hx * hx + hy * hy);
    [hx, hy] = this.heading = [hx / length, hy / length];
    // The car turns first, then its tyres bring its movement back in line.
    this.speed = vx * hx + vy * hy;
    this.slide = (vy * hx - vx * hy) * GRIP;
    this.speed += (action < 3 ? ACCELERATION : -BRAKE) - this.speed * DRAG;
    this.speed = Math.max(this.speed, MIN_SPEED);
    this.x += hx * this.speed - hy * this.slide;
    this.y += hy * this.speed + hx * this.slide;
    this.steps++;
    this.waiting++;

    const onRoad = this.track.onRoad(this.x, this.y);
    if (this.forgiving) {
      this.lost = onRoad ? 0 : this.lost + 1;
      if (this.lost > RESCUE) this.place();
      else if (this.lost) this.speed = Math.max(this.speed * GRASS, MIN_SPEED);
    } else if (!onRoad || this.waiting > PATIENCE) {
      this.done = true;
      return -1;
    }
    if (!onRoad || this.track.at(this.x, this.y) !== this.reached + 1) return 0;
    this.reached++;
    this.waiting = 0;
    this.finished = this.done = this.reached === this.track.length;
    return 1;
  }
}
