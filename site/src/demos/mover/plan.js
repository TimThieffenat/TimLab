// The first version of Mover, kept to compare: one network, and a plan that comes with the room. It follows the plan point by
// point: take this block, put it there, climb on it... The rooms are those of random.js. It had less time, and could not
// move the block around itself.
import { advance, aim, look, LOOSE } from '../blocks/physics.js';
import { CLIMB, GO, Mover, PUT, TAKE } from './game.js';

const LIMIT = 600; // decisions: 30 seconds
const TOUCH = 0.6;
const LOST = 0.5;

// What to do in this room, step by step: [what, block, where]. There is none for the tower, which came later.
export function planOf({ name, blocks, cargo, button }) {
  const top = ([a, , b, c, y, d]) => [(a + c) / 2, y, (b + d) / 2];
  const [first] = blocks;
  // The gray block goes against the platform, on the side that is not along a wall, in front of this spot.
  const against = (spot) => {
    const turned = name === 'ledge' ? first[3] < 5 : first[0] === -5;
    const at = first[turned ? 3 : 5] + LOOSE / 2 + 0.05;
    const along = Math.max(-4, Math.min(4, spot[turned ? 2 : 0]));
    return turned ? [at, 0, along] : [along, 0, at];
  };
  const take = [TAKE, 0];
  const put = [PUT, 0, button];
  const plans = {
    wall: () => [take, [GO, 0, first[0] === -5 ? [(first[3] + 5) / 2, 0, (first[2] + first[5]) / 2] : [(first[0] + first[3]) / 2, 0, (first[5] + 5) / 2]], put],
    step: () => [take, put],
    gap: () => [take, ...blocks.slice(0, 2).map((block) => [GO, 0, top(block)]), put],
    stairs: () => [take, ...blocks.slice(0, 3).map((block) => [GO, 0, top(block)]), put],
    ledge: () => [[TAKE, 1], [PUT, 1, against(button)], take, [CLIMB, 1], put],
    shelf: () => [[TAKE, 1], [PUT, 1, against(cargo)], [CLIMB, 1], take, put],
  };
  return plans[name]();
}

export class Planned extends Mover {
  constructor(room, stretch = [1, 1, 1]) {
    super(room, stretch);
    this.world.sliders[0].length = 8; // it holds the block over its head
    this.plan = planOf(room).map(([kind, block, spot]) => ({ kind, block, spot: spot?.map((value, axis) => value * stretch[axis]) }));
    this.at = 0;
  }

  get won() { return this.at === this.plan?.length; }
  get done() { return this.won || this.steps >= LIMIT; }

  end({ kind, block, spot }) {
    if (spot) return spot;
    const [x, y, z] = this.where(block);
    return [x, kind === CLIMB ? y + LOOSE : y, z];
  }

  // The block that should be in its hands now and is not, or -1.
  get dropped() {
    for (let n = this.at - 1; n >= 0; n--) {
      const { kind, block } = this.plan[n];
      if (kind === PUT) return -1;
      if (kind === TAKE) return this.held === block ? -1 : block;
    }
    return -1;
  }

  observe() {
    const now = this.plan[Math.min(this.at, this.plan.length - 1)];
    const lost = this.dropped;
    const spot = lost < 0 ? this.end(now) : this.where(lost);
    const next = lost < 0 && (now.kind === GO || now.kind === CLIMB) ? this.end(this.plan[this.at + 1]) : spot;
    this.errand = lost < 0 ? [now.kind, now.block, ...spot] : [TAKE, lost, ...spot];
    const { seen, dx, dz } = look(this.world, 0, [...spot, 0, 0], [next[0], next[2]]);
    this.way = [dx, dz];
    return seen;
  }

  step(out) {
    if (this.done) return;
    advance(this.world, [aim(out, ...this.way)]);
    this.steps++;
    this.at = this.follow();
  }

  // Which point of the plan it is at now.
  follow() {
    const { at, plan, slider: s } = this;
    const { kind, block, spot } = plan[at];
    const travels = (n) => plan[n].kind === GO || plan[n].kind === CLIMB;
    if (kind === PUT && this.lies(block, spot, 0.5)) return at + 1;
    const goal = this.end(plan[at]);
    let first = at;
    while (first > 0 && travels(first - 1)) first--;
    if (first < at && s[6] > 0 && s[1] < Math.min(this.end(plan[at - 1])[1], goal[1]) - LOST) return first; // it fell
    if (kind === PUT || this.dropped >= 0) return at;
    if (kind === TAKE) return this.held === block ? at + 1 : at;
    const [dx, dz] = [goal[0] - s[0], goal[2] - s[2]];
    return dx * dx + dz * dz < TOUCH * TOUCH && Math.abs(goal[1] - s[1]) < 1 ? at + 1 : at;
  }
}
