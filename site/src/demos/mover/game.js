// Mover: in a closed square room, a sliding block carries another block from A to B. The exact copy of
// workshop/games/mover.py, where the rules are explained. Loose block 0 is the cargo, the next ones are steps to climb.
import data from '../../data/mover-rooms.json' with { type: 'json' };
import { advance, aim, look, LOOSE, STEP_MS } from '../blocks/physics.js';

export { STEP_MS };
export const ROOMS = data.rooms;
export const LIMIT = 600; // decisions: 30 seconds
const FIXED = 9;
const TOUCH = 0.6;
const PAD = 0.5;
const LOST = 0.5;

// The same rooms, wider or narrower, as in the training: sizes along x, y and z, and a mirror.
export const randomStretch = (rng = Math.random) => [(0.85 + 0.35 * rng()) * (rng() < 0.5 ? -1 : 1), 0.8 + 0.24 * rng(), 0.85 + 0.35 * rng()];

const sorted = (box) => (box[0] < box[3] ? box : [box[3], box[1], box[2], box[0], box[4], box[5]]);

export class Mover {
  constructor(room, stretch = [1, 1, 1]) {
    const place = (spot) => spot.map((value, axis) => value * stretch[axis]);
    const [wide, deep, wall] = [data.half * stretch[0], data.half * stretch[2], data.wall];
    this.blocks = room.blocks.map((block) => sorted(block.map((value, n) => value * stretch[n % 3])));
    this.size = [Math.abs(wide), deep];
    const w = this.size[0];
    const boxes = [
      [-w, -1, -deep, w, 0, deep], [-w - 1, 0, -deep, -w, wall, deep], [w, 0, -deep, w + 1, wall, deep],
      [-w, 0, -deep - 1, w, wall, -deep], [-w, 0, deep, w, wall, deep + 1],
      ...structuredClone(this.blocks),
    ];
    while (boxes.length < FIXED) boxes.push(Array(6).fill(-99));
    for (const [x, y, z] of [room.cargo, ...room.helpers].map(place)) boxes.push([x - LOOSE / 2, y, z - LOOSE / 2, x + LOOSE / 2, y + LOOSE, z + LOOSE / 2]);
    this.legs = room.route.map((leg) => {
      const kind = ['take', 'put', 'on'].find((name) => name in leg) ?? 'to';
      return { kind, block: leg[kind] ?? 0, spot: place(leg.to ?? room.goal) };
    });
    this.legs.forEach((leg) => { if (leg.kind === 'to') leg.block = 0; });
    this.goal = place(room.goal);
    this.world = { sliders: [[...place(room.start), 0, 0, 0, 1, -1]], boxes, fixed: FIXED, falling: Array(1 + room.helpers.length).fill(0) };
    this.at = 0;
    this.steps = 0;
  }

  get slider() { return this.world.sliders[0]; }
  get held() { return this.slider[7] - FIXED; }
  get won() { return this.at === this.legs.length; }
  get done() { return this.won || this.steps >= LIMIT; }

  // Middle of the underside of a loose block.
  where(block) {
    const o = this.world.boxes[FIXED + block];
    return [(o[0] + o[3]) / 2, o[1], (o[2] + o[5]) / 2];
  }

  end({ kind, block, spot }) {
    if (kind !== 'take' && kind !== 'on') return spot;
    const [x, y, z] = this.where(block);
    return [x, kind === 'on' ? y + LOOSE : y, z];
  }

  // The block that should be in its hands during this leg and is not, or -1.
  get dropped() {
    for (let n = this.at - 1; n >= 0; n--) {
      const { kind, block } = this.legs[n];
      if (kind === 'put') return -1;
      if (kind === 'take') return this.held === block ? -1 : block;
    }
    return -1;
  }

  observe() {
    const leg = this.legs[this.at];
    const lost = this.dropped;
    const [x, y, z] = lost >= 0 ? this.where(lost) : this.end(leg);
    const next = lost < 0 && (leg.kind === 'to' || leg.kind === 'on') ? this.end(this.legs[this.at + 1]) : [x, y, z];
    const { seen, dx, dz } = look(this.world, 0, [x, y, z, 0, 0], [next[0], next[2]]);
    this.way = [dx, dz];
    return seen;
  }

  // out: the outputs of the network, for what observe() just returned.
  step(out) {
    if (this.done) return;
    advance(this.world, [aim(out, ...this.way)]);
    this.steps++;
    this.at = this.follow();
  }

  follow() {
    const { at, legs, slider: s } = this;
    const { kind, block, spot } = legs[at];
    if (kind === 'put' && this.placed(block, spot)) return at + 1;
    const goal = this.end(legs[at]);
    let first = at;
    while (first > 0 && ['to', 'on'].includes(legs[first - 1].kind)) first--;
    if (first < at && s[6] > 0 && s[1] < Math.min(this.end(legs[at - 1])[1], goal[1]) - LOST) return first;
    if (kind === 'put' || this.dropped >= 0) return at;
    if (kind === 'take') return this.held === block ? at + 1 : at;
    const [dx, dz] = [goal[0] - s[0], goal[2] - s[2]];
    return dx * dx + dz * dz < TOUCH * TOUCH && Math.abs(goal[1] - s[1]) < 1 ? at + 1 : at;
  }

  placed(block, spot) {
    if (this.world.falling[block] !== 0) return false;
    const [x, y, z] = this.where(block);
    const [dx, dz] = [x - spot[0], z - spot[2]];
    return dx * dx + dz * dz < PAD * PAD && Math.abs(y - spot[1]) < 0.01;
  }
}
