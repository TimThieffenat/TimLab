// A highway that nobody sees: four lanes that go all the way around the room of the Sandbox page. Zoom drives there with the
// rules and the networks of Highway, as if the road were straight: x goes across it and s along it, in tiles, and the others
// who live in the room are its traffic.
//   const loop = new Loop(boxes, s);     boxes: a function that gives those of everyone else, in the room
//   loop.step(actions);                  as for Highway
//   onRoad(x, s)                         [x, z, heading x, heading z] in the room
import { Highway, LONG } from '../highway/game.js';
import { SIDE } from './game.js';

export const TILE = 0.7; // meters: half of the real speed looks fast enough here
export const AROUND = 44; // tiles. The lines of the road that the camera sees come back every 4
const EDGE = 1.45; // from the walls to the middle of the road
const STRAIGHT = SIDE - 2 * EDGE;
const CORNER = (4 * STRAIGHT - AROUND * TILE) / (8 - 2 * Math.PI); // radius that gives this length
const FLAT = STRAIGHT - 2 * CORNER;
const QUARTER = (AROUND * TILE) / 4;
const BEHIND = 10;
const { abs, atan2, floor, hypot, sin, cos, PI } = Math;
const turned = ([x, z], times) => (times ? turned([-z, x], times - 1) : [x, z]); // a quarter at a time, around the middle of the room

// The room turns four times around the same quarter of road: a straight line, then a corner.
export function onRoad(x, s) {
  const at = (((s * TILE) % (4 * QUARTER)) + 4 * QUARTER) % (4 * QUARTER);
  const side = floor(at / QUARTER);
  const far = at - side * QUARTER;
  const angle = Math.max(0, far - FLAT) / CORNER;
  const wide = CORNER - x * TILE;
  const [px, pz] = turned([Math.min(far, FLAT) - FLAT / 2 + wide * sin(angle), -FLAT / 2 - wide * cos(angle)], side);
  return [SIDE / 2 + px, SIDE / 2 + pz, ...turned([cos(angle), sin(angle)], side)];
}

// The other way: a place of the room, as [x, s].
export function roadAt(x, z) {
  let place = [x - SIDE / 2, z - SIDE / 2];
  let side = 0;
  // The quarter where it is: above the diagonal that ends the corner, and after the one before.
  while (side < 3 && !(place[1] < 0 && place[0] >= -FLAT / 2 && (place[0] <= FLAT / 2 || place[1] <= -FLAT / 2))) [place, side] = [turned(place, 3), side + 1];
  const [px, pz] = place;
  const [dx, dz] = [px - FLAT / 2, -FLAT / 2 - pz];
  if (dx <= 0) return [(CORNER - dz) / TILE, (side * QUARTER + px + FLAT / 2) / TILE];
  return [(CORNER - hypot(dx, dz)) / TILE, (side * QUARTER + FLAT + CORNER * atan2(dx, dz)) / TILE];
}

export class Loop extends Highway {
  constructor(boxes, s = 0) {
    super(1, s);
    this.boxes = boxes;
    this.traffic = [];
    this.flow();
  }

  fill() {} // nobody else comes

  // Where the others are now, from a little behind Zoom to almost one turn ahead.
  flow() {
    if (!this.boxes) return;
    const { car } = this;
    this.traffic = this.boxes().map(([x0, y0, z0, x1, y1, z1]) => {
      const [x, at] = roadAt((x0 + x1) / 2, (z0 + z1) / 2);
      const s = car.s - BEHIND + ((((at - car.s + BEHIND) % AROUND) + AROUND) % AROUND);
      return { x, to: x, s, speed: 0, wanted: 0, long: (x1 - x0) / TILE, tall: y1 / TILE, used: x0 > -1 && y0 < 0.5 && abs(x) < 2.3 };
    });
  }

  // Is there nobody just ahead?
  get clear() {
    return !this.traffic.some(({ used, s }) => used && abs(s - this.car.s - 3) < 6);
  }
}
