// The plane of Dogfight in the room of the Sandbox page. It flies there with its own rules and its own network, as if the
// room were its zone, the walls and the blocks its land, and Hoot its rival: it follows the
// owl everywhere, and never shoots.
//   const flight = new Flight(blocks);
//   flight.play(brain, owl);     one decision, every TICK_MS. owl: a row of game.js
//   flight.plane                 a row of dogfight/game.js
//   place(plane)                 where it is in the room
import { CELL, CELLS, CRUISE, DECIDE, Dogfight, fly, FX, FZ, HEALTH, HEALTH_FULL, STEP, THROTTLE, UX, VX, VZ, X, Y } from '../dogfight/game.js';
import { predict } from '../neurotrain.js';
import { SIDE } from './game.js';

const SCALE = 700; // of its meters in one of the room
const TOP = 4; // in the room, how high it may go
const WALL = 3;
const BASE = 3000 - TOP * SCALE; // its height when it is on the ground of the room
const LATE = 80; // decisions: it goes where the owl was then, not to fly in the same place
const ABOVE = 0.5; // and a little higher, away from the blocks
const FAST = DECIDE * STEP * 60; // its seconds in one of the room, at one decision per tick
const ROOM = 0.3; // around it

const out = ([x, y, z]) => [(x - SIDE / 2) * SCALE, BASE + y * SCALE, (z - SIDE / 2) * SCALE];
export const place = (plane) => [plane[X] / SCALE + SIDE / 2, (plane[Y] - BASE) / SCALE, plane[X + 2] / SCALE + SIDE / 2];

export class Flight extends Dogfight {
  constructor(blocks) {
    super();
    this.blocks = blocks.map(([x0, , z0, x1, y, z1]) => [x0 - ROOM, 0, z0 - ROOM, x1 + ROOM, y + ROOM / 2, z1 + ROOM]);
    const spot = (n) => ((n - CELLS / 2) * CELL) / SCALE + SIDE / 2;
    this.heights = this.heights.map((_, n) => {
      const [x, z] = [spot(n % (CELLS + 1)), spot(Math.floor(n / (CELLS + 1)))];
      const wall = Math.min(x, z) < ROOM || Math.max(x, z) > SIDE - ROOM ? WALL : 0;
      return BASE + SCALE * Math.max(wall, ...this.under(x, z));
    });
    this.trail = []; // where the owl was
    this.start();
  }

  get plane() { return this.planes[0]; }

  under(x, z) {
    return this.blocks.filter((b) => x > b[0] && x < b[3] && z > b[2] && z < b[5]).map((b) => b[4]);
  }

  start() {
    const { plane } = this;
    plane.fill(0);
    plane.set(out([SIDE / 2, 2.6, SIDE - 2]), X);
    [plane[VZ], plane[FZ], plane[UX + 1], plane[HEALTH], plane[THROTTLE]] = [-CRUISE, -1, 1, HEALTH_FULL, 0.5];
  }

  // True when it had to start again.
  play(brain, owl) {
    this.trail.push([...owl]);
    const [x, y, z, ahead, up, hx, hz] = this.trail.length > LATE ? this.trail.shift() : this.trail[0];
    const { plane, planes: [, rival] } = this;
    rival.fill(0);
    rival.set(out([x, y + ABOVE, z]), X);
    rival.set([hx * ahead, up, hz * ahead].map((speed) => (speed * SCALE) / FAST), VX);
    rival.set([hx, 0, hz, 0, 1, 0], FX);
    rival[HEALTH] = HEALTH_FULL;
    const moves = predict(brain, this.observe(0));
    for (let n = 0; n < DECIDE; n++) fly(plane, moves);
    const [px, py, pz] = place(plane);
    const lost = Math.min(px, pz) < 0 || Math.max(px, pz) > SIDE || py < Math.max(ROOM, ...this.under(px, pz));
    if (lost) this.start();
    return lost;
  }
}
