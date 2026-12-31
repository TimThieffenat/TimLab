// The shooter of Bullseye in the room of the Sandbox page. It runs its own game there, with its own networks, at a third of
// its size: a course that nobody sees goes around the steps in the middle, inside the road of Zoom, and targets rise along it.
//   const range = new Range(boxes, brain);     boxes: a function that gives those of everyone else, in the room
//   range.play((hit) => …);                    one decision, hit being what it shot at
//   inRoom(x)                                  from its meters to those of the room, for x or z
import { lay } from '../bullseye/courses.js';
import { act, createDriver, HOLD } from '../bullseye/driver.js';
import { Bullseye } from '../bullseye/game.js';
import { SIDE } from './game.js';

export const SMALL = 1 / 3;
export const LANE = 3.35; // from the walls to the middle of the course, in the room
export const WIDE = 1.33;
const CORNER = [LANE, SIDE - LANE]; // where a turn starts: x and z in the room
const LONG = (SIDE - 2 * LANE) / SMALL; // of one side
const LAP = 4 * LONG;
const HALF = WIDE / 2 / SMALL;
const LOST = 240; // steps without going ahead before it is sent back, as after a fall

export const inRoom = (value, axis = 0) => CORNER[axis] + value * SMALL;
const outRoom = ([x0, y0, z0, x1, y1, z1]) => [(x0 - CORNER[0]) / SMALL, y0 / SMALL, (z0 - CORNER[1]) / SMALL, (x1 - CORNER[0]) / SMALL, y1 / SMALL, (z1 - CORNER[1]) / SMALL];

const BIG = { size: 0.8 }; // seen from far above, the targets of the game would be too small
// Two turns, and what comes after them, so that the end never comes. The targets are those of the first one.
const side = { long: LONG, turn: 'right', wide: 2 * HALF, targets: [[2, LONG - 1.4, -1, 1.5, BIG], [2.5, LONG - 1.4, 1, 1.6, BIG], [7, LONG + 1, 0, 1.5, BIG]] };
const { legs, targets } = lay({ greens: 0, pieces: [...Array(8).fill(side), { long: LONG }] });
const ring = (by, high) => { // around the course, by meters away from its middle
  const [x0, z0, x1, z1] = [-by, -LONG - by, LONG + by, by];
  return [[x0 - 1, 0, z0 - 1, x0, high, z1 + 1], [x1, 0, z0 - 1, x1 + 1, high, z1 + 1], [x0, 0, z0 - 1, x1, high, z0], [x0, 0, z1, x1, high, z1 + 1]];
};
const floors = [[-20, -1, -LONG - 20, LONG + 20, 0, 20]];
const walls = [...ring(HALF, 3), [HALF, 0, -LONG + HALF, LONG - HALF, 3, -HALF]];
const course = { legs, floors, walls, targets: targets.filter(({ from }) => from < LAP), greens: 4, long: Infinity };

export class Range extends Bullseye {
  constructor(boxes, brain) {
    super({ ...course, boxes: [] });
    this.others = boxes;
    this.driver = createDriver(brain);
    this.begun = true;
    this.still = 0;
  }

  play(shot) {
    this.course.boxes = [...floors, ...walls, ...this.others().filter(([x]) => x > -1).map(outRoom)];
    const { action } = this.driver.drive(this);
    const s = this.s;
    for (let n = 0; n < HOLD; n++) act(this, action, shot);
    this.still = this.s > s ? 0 : this.still + HOLD;
    if (this.still > LOST) {
      this.rescue();
      this.driver.forget();
      this.still = 0;
    }
    if (this.s < LAP + 1) return;
    // A new turn, with new targets.
    this.leg -= 4;
    this.s -= LAP;
    this.safe = Math.max(1, this.safe - LAP);
    this.targets = new Bullseye(this.course).targets;
  }
}
