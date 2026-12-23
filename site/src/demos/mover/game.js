// Mover: in a closed square room, a sliding block has to put the green block on a button, sometimes with a gray one to climb on.
// The exact copy of workshop/games/mover.py, where the rules are explained. Two networks share the work: the head chooses an
// errand among all those of choices(), and the legs run it. Loose block 0 is the green one.
import data from '../../data/mover-rooms.json' with { type: 'json' };
import { advance, aim, HALF, landings, look, LOOSE, STEP_MS, TALL } from '../blocks/physics.js';
import { predict } from '../neurotrain.js';

export { STEP_MS };
export const ROOMS = data.rooms;
export const LIMIT = 900; // decisions: 45 seconds
export const [TAKE, CLIMB, PUT, GO] = [0, 1, 2, 3];
const FIXED = 9;
const TOUCH = 0.6;
const NEAR = 0.5;
const PAD = 0.5;
const FALL = 0.5;
const PATIENCE = 200;
const GRID = 20;
const HIGH = 3; // what no jump can do
const VOID = -1;
const EPS = 1e-6;
const { abs, max, min, sqrt } = Math;

const sorted = (box) => (box[0] < box[3] ? box : [box[3], box[1], box[2], box[0], box[4], box[5]]);

// The hole between two boxes, seen from above.
const apart = (a, b) => {
  const [dx, dz] = [max(0, a[0] - b[3], b[0] - a[3]), max(0, a[2] - b[5], b[2] - a[5])];
  return sqrt(dx * dx + dz * dz);
};

// How wide a hole it can jump over: less when it goes up, even less from a loose block, too small to gather speed.
const reach = (rise, loose) => (rise < 0.05 ? 2.4 : loose ? 0.8 : 1.6);

export class Mover {
  constructor(room, stretch = [1, 1, 1]) {
    const place = (spot) => spot.map((value, axis) => value * stretch[axis]);
    const [w, deep, wall] = [data.half * abs(stretch[0]), data.half * stretch[2], data.wall];
    this.blocks = room.blocks.map((block) => sorted(block.map((value, n) => value * stretch[n % 3])));
    this.size = [w, deep];
    const boxes = [
      [-w, -1, -deep, w, 0, deep], [-w - 1, 0, -deep, -w, wall, deep], [w, 0, -deep, w + 1, wall, deep],
      [-w, 0, -deep - 1, w, wall, -deep], [-w, 0, deep, w, wall, deep + 1],
      ...structuredClone(this.blocks),
    ];
    while (boxes.length < FIXED) boxes.push(Array(6).fill(-99));
    for (const [x, y, z] of [room.cargo, ...room.helpers].map(place)) boxes.push([x - LOOSE / 2, y, z - LOOSE / 2, x + LOOSE / 2, y + LOOSE, z + LOOSE / 2]);
    this.button = place(room.button);
    this.world = { sliders: [[...place(room.start), 0, 0, 0, 1, -1, 0, TALL, 0]], boxes, fixed: FIXED, falling: Array(1 + room.helpers.length).fill(0) };
    this.steps = 0;
    this.errand = null; // [what, block, x, y, z]
    this.failed = null; // the last one, if it did not work
  }

  get slider() { return this.world.sliders[0]; }
  get held() { return this.slider[7] < 0 ? -1 : this.slider[7] - FIXED; }
  get won() { return this.lies(0, this.button, PAD); }
  get done() { return this.won || this.steps >= LIMIT; }

  // Middle of the underside of a loose block.
  where(block) {
    const o = this.world.boxes[FIXED + block];
    return [(o[0] + o[3]) / 2, o[1], (o[2] + o[5]) / 2];
  }

  lies(block, spot, near) {
    if (this.world.falling[block] !== 0) return false;
    const [x, y, z] = this.where(block);
    const [dx, dz] = [x - spot[0], z - spot[2]];
    return dx * dx + dz * dz < near * near && abs(y - spot[1]) < 0.01;
  }

  // The legs.

  start(errand) {
    this.errand = this.failed = errand;
    this.begun = this.slider[1];
    this.spent = 0;
  }

  observe() {
    const [kind, , x, y, z] = this.errand;
    const travels = kind === GO || kind === CLIMB;
    const next = !travels ? [x, y, z] : this.held < 0 ? this.where(0) : this.button;
    const { seen, dx, dz } = look(this.world, 0, [x, y, z, 0, 0], [next[0], next[2]]);
    this.way = [dx, dz];
    return [...seen, kind === PUT ? 1 : 0, ...landings(this.world, 0, dx, dz)];
  }

  // out: the outputs of the legs, for what observe() just returned. Afterward, errand is null when it is over.
  step(out) {
    if (this.done) return;
    const action = aim(out, ...this.way);
    const [kind] = this.errand;
    if (kind !== PUT) action[3] = kind === TAKE || this.held >= 0 ? 1 : -1; // the legs only choose when to let go
    advance(this.world, [action]);
    this.steps++;
    this.spent++;
    const end = this.finished();
    if (end === 1) this.failed = null;
    if (end || this.spent >= PATIENCE) this.errand = null;
  }

  // 1 once the errand is done, -1 when it cannot be anymore, 0 before that.
  finished() {
    const { slider: s, held } = this;
    const [kind, block, x, y, z] = this.errand;
    if (kind === TAKE) {
      if (held >= 0) return held === block ? 1 : -1;
    } else if (kind === PUT) {
      if (held !== block) return this.world.falling[block] !== 0 ? 0 : this.lies(block, [x, y, z], NEAR) ? 1 : -1;
    } else {
      if (held !== block) return -1;
      const [dx, dz] = [x - s[0], z - s[2]];
      if (s[6] > 0 && dx * dx + dz * dz < TOUCH * TOUCH && abs(y - s[1]) < 0.05) return 1;
    }
    return s[1] < min(this.begun, y) - FALL ? -1 : 0;
  }

  // The head.

  // The height of the floor in the middle of each square, except what it holds.
  survey() {
    const boxes = this.world.boxes.filter((_, b) => b >= 5 && b !== this.slider[7]);
    this.heights = Array.from({ length: GRID }, (_, i) => Array.from({ length: GRID }, (_, j) => {
      const [x, z] = this.middle(i, j);
      return boxes.reduce((top, o) => (o[0] < x && x < o[3] && o[2] < z && z < o[5] && o[4] > top ? o[4] : top), 0);
    }));
  }

  middle(i, j) {
    const [wide, deep] = this.size;
    return [-wide + ((i + 0.5) * 2 * wide) / GRID, -deep + ((j + 0.5) * 2 * deep) / GRID];
  }

  stands(b) {
    return b === 0 || (b >= 5 && b !== this.slider[7] && b !== FIXED && this.world.boxes[b][4] > -50);
  }

  // From the top of each box to the top of each other: the highest jump on the easiest way. The floor is box 0. The green
  // block does not count, since it is the one to move, nor the one it holds.
  ways() {
    const { boxes } = this.world;
    const rises = boxes.map((from, a) => boxes.map((to, b) => {
      if (a === b) return 0;
      const rise = max(0, to[4] - from[4]);
      return this.stands(a) && this.stands(b) && apart(from, to) <= reach(rise, a >= FIXED) ? rise : HIGH;
    }));
    boxes.forEach((_, k) => boxes.forEach((__, a) => boxes.forEach((___, b) => {
      rises[a][b] = min(rises[a][b], max(rises[a][k], rises[k][b]));
    })));
    return rises;
  }

  // The box on which something this wide rests, at this place.
  under([x, y, z], half = 0) {
    const { boxes } = this.world;
    let best = 0;
    for (let b = 5; b < boxes.length; b++) {
      const o = boxes[b];
      if (this.stands(b) && o[0] - half <= x && x <= o[3] + half && o[2] - half <= z && z <= o[5] + half && boxes[best][4] < o[4] && o[4] < y + 0.05) best = b;
    }
    return best;
  }

  // The same as ways(), from this place to the top of the box end, if a gray block was there to climb on. And the hole after it.
  helped([x, y, z], rises, end) {
    const { boxes } = this.world;
    const cube = [x - LOOSE / 2, y, z - LOOSE / 2, x + LOOSE / 2, y + LOOSE, z + LOOSE / 2];
    let result = [rises[this.under([x, y, z])][end], 0];
    for (let b = 5; b < boxes.length; b++) {
      if (!this.stands(b)) continue;
      const [rise, hole] = [max(0, boxes[b][4] - cube[4]), apart(cube, boxes[b])];
      const high = max(LOOSE, rise, rises[b][end]);
      if (hole <= reach(rise, true) && high < result[0] - EPS) result = [high, hole];
    }
    return result;
  }

  // 1 if a wall stands across the straight way between two places: a box much higher than both.
  walled([x, y, z], [tx, ty, tz]) {
    return Number(this.world.boxes.slice(5, FIXED).some((o) => {
      if (o[4] <= max(y, ty) + 0.9) return false;
      let [start, end] = [0, 1];
      for (const [at, way, low, high] of [[x, tx - x, o[0] - HALF, o[3] + HALF], [z, tz - z, o[2] - HALF, o[5] + HALF]]) {
        if (abs(way) < EPS) {
          if (at <= low || at >= high) end = -1;
        } else {
          const [one, two] = [(low - at) / way, (high - at) / way];
          [start, end] = [max(start, min(one, two)), min(end, max(one, two))];
        }
      }
      return start < end;
    }));
  }

  fits(x, y, z, half) {
    const [wide, deep] = this.size;
    if (abs(x) > wide - half || abs(z) > deep - half) return false;
    let covered = y < EPS;
    for (let b = 5; b < this.world.boxes.length; b++) {
      const o = this.world.boxes[b];
      if (b === this.slider[7] || o[0] >= x + half - EPS || o[3] <= x - half + EPS || o[2] >= z + half - EPS || o[5] <= z - half + EPS) continue;
      if (o[4] > y + EPS) return false;
      if (abs(o[4] - y) <= EPS && o[0] <= x - half && o[3] >= x + half && o[2] <= z - half && o[5] >= z + half) covered = true;
    }
    return covered;
  }

  // If it already stands at this place: no use going there.
  there(x, y, z) {
    const s = this.slider;
    return s[6] > 0 && abs(y - s[1]) < 0.05 && (x - s[0]) * (x - s[0]) + (z - s[2]) * (z - s[2]) < 1;
  }

  // Everything it could do now.
  choices() {
    const { held } = this;
    const errands = [];
    this.survey();
    this.world.falling.forEach((_, block) => {
      if (block === held) return;
      const [x, y, z] = this.where(block);
      if (held < 0) errands.push([TAKE, block, x, y, z]);
      if (block && !this.there(x, y + LOOSE, z)) errands.push([CLIMB, held, x, y + LOOSE, z]);
    });
    if (held >= 0) errands.push([PUT, held, ...this.button]);
    for (let i = 0; i < GRID; i++) {
      for (let j = 0; j < GRID; j++) {
        const [x, z] = this.middle(i, j);
        const y = this.heights[i][j];
        if (y < VOID) continue;
        if (held >= 0 && this.fits(x, y, z, LOOSE / 2)) errands.push([PUT, held, x, y, z]);
        if (i % 2 && j % 2 && !this.there(x, y, z) && this.fits(x, y, z, HALF)) errands.push([GO, held, x, y, z]);
      }
    }
    return errands;
  }

  // What the head sees of each choice.
  weigh(errands) {
    const { slider: s, held, button } = this;
    const cargo = held === 0 ? [s[0], s[1], s[2]] : this.where(0);
    const rises = this.ways();
    const me = this.under(s, HALF);
    const ends = [this.under(button), this.under(cargo)];
    const state = [rises[me][ends[0]], rises[me][ends[1]], rises[ends[1]][ends[0]], Number(this.world.falling.length > 1)];
    const near = (a, b) => sqrt(a * a + b * b) / 5;
    const { failed } = this;
    return errands.map(([kind, block, x, y, z]) => {
      const place = this.under([x, y, z]);
      const view = [
        ...[0, 1, 2, 3].map((k) => Number(k === kind)), Number(block === 0), Number(held < 0), Number(held === 0),
        near(x - s[0], z - s[2]), rises[me][place], y - s[1],
      ];
      [button, cargo].forEach((goal, n) => {
        const far = near(goal[0] - x, goal[2] - z);
        const [up, hole] = kind === PUT && block > 0 ? this.helped([x, y, z], rises, ends[n]) : [rises[place][ends[n]], 0];
        view.push(far, up, hole, goal[1] - y, Number(far < 1e-6));
      });
      const again = failed && failed[0] === kind && (x - failed[2]) * (x - failed[2]) + (z - failed[4]) * (z - failed[4]) < 1;
      const spot = [x, y, z];
      return [...view, ...state, Number(Boolean(again)), this.walled(s, spot), this.walled(spot, button), this.walled(spot, cargo)];
    });
  }

  // Every choice with its mark, and the best one started.
  think(head) {
    const errands = this.choices();
    const views = this.weigh(errands);
    const marks = views.map((view) => predict(head, view)[0]);
    const best = marks.indexOf(max(...marks));
    this.start(errands[best]);
    return { errands, marks, view: views[best] };
  }
}
