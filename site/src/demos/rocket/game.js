// The rules of Rocket: say go, then left or right, and climb through the parachutes, the planes and the satellites.
//   const game = new Rocket();
//   game.say('go');            what the visitor said, or what a key stands for
//   game.step();               every STEP_MS
// Nothing here knows about the microphone. All that is in the way moves with the height of the rocket and not with time,
// so that each row has a free lane by the time the rocket gets there.
export const STEP_MS = 30;
export const EDGE = 2; // lanes go from -2 to 2
export const GAP = 5; // between the first two rows
const SPREAD = 4 / 44; // each gap is this much longer than the one before: the rocket can speed up and leave the time to speak
const FIRST = 11; // height of the first row
const SLOW = GAP / 90; // climb per step on the first rows: 2.7 seconds for each
const FAST = 9 / 62; // 2.6 times faster on the last ones, but they are 9 apart: 1.9 seconds
const LIFTOFF = 50; // steps to reach full speed
const SLIDE = 0.08; // lanes per step
const NEAR = [0.62, 1]; // closer than this, in lanes and in height, is a crash

// What stands in the way, from the ground up. drift: lanes per row, and fall: how much faster than the scenery it comes down.
export const ZONES = [
  { kind: 'parachute', rows: 14, most: 2, drift: 0, fall: 0.25 },
  { kind: 'plane', rows: 14, most: 2, drift: 0.35, fall: 0 },
  { kind: 'satellite', rows: 14, most: 3, drift: 0.2, fall: 0 },
];
const PAUSE = 2; // rows left empty before the satellites: the edge of space
const SKIP = ZONES[0].rows + ZONES[1].rows; // they come after this row
const ROWS = ZONES.reduce((sum, { rows }) => sum + rows, PAUSE);
const gapAt = (row) => GAP + SPREAD * row;
const heightOf = (row) => FIRST + row * GAP + (SPREAD * row ** 2) / 2;
export const SPACE = heightOf(28.5); // where the air ends, 100 km up
export const TOP = heightOf(ROWS); // orbit
// Height in the game to real altitude, in km: planes really fly at 10 km and satellites at 400.
const ALTITUDES = [[0, 0], [heightOf(0), 0.5], [heightOf(13), 5], [heightOf(14), 8], [heightOf(27), 13], [SPACE, 100], [heightOf(30), 200], [TOP, 400]];

export function altitude(height) {
  const n = Math.max(1, ALTITUDES.findIndex(([at]) => at >= height));
  const [[from, low], [to, high]] = height >= TOP ? ALTITUDES.slice(-2) : ALTITUDES.slice(n - 1, n + 1);
  return low + (high - low) * Math.min(1, (height - from) / (to - from));
}

export class Rocket {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.height = 0;
    this.lane = 0; // where it goes
    this.x = 0; // where it is
    this.steps = 0; // since the launch
    this.launched = this.done = this.won = false;
    this.path = []; // the lane left free on each row
    this.obstacles = ZONES.flatMap((zone, n) => {
      const before = ZONES.slice(0, n).reduce((sum, { rows }) => sum + rows, 0) + (n === 2 ? PAUSE : 0);
      return Array.from({ length: zone.rows }, (_, row) => this.block(zone, before + row, row / zone.rows)).flat();
    });
  }

  // One row: something where the rocket has just been, most of the time, and always a free lane next to it.
  block({ kind, most, drift, fall }, row, share) {
    const last = this.path.at(-1) ?? 0;
    const moves = [-1, 1].filter((way) => Math.abs(last + way) <= EDGE);
    const free = this.rng() < 0.75 ? last + moves[Math.floor(this.rng() * moves.length)] : last;
    this.path.push(free);
    const others = [-2, -1, 0, 1, 2].filter((lane) => lane !== free && lane !== last);
    const lanes = free === last ? [] : [last];
    const count = 1 + Math.floor((0.3 + 0.7 * share) * this.rng() * most + 0.5);
    while (lanes.length < Math.min(count, most)) lanes.push(...others.splice(Math.floor(this.rng() * others.length), 1));
    const way = this.rng() < 0.5 ? -drift : drift; // the same for the whole row, or they would cross
    return lanes.map((lane) => ({ kind, lane, row, height: heightOf(row), drift: way, fall }));
  }

  // Where something is now: exactly on its lane when the rocket reaches it.
  where({ lane, row, height, drift, fall }) {
    const ahead = height - this.height;
    return [lane - (drift * ahead) / gapAt(row), height + fall * ahead];
  }

  say(word) {
    if (this.done) return;
    if (word === 'go') this.launched = true;
    else if (this.launched) this.lane = Math.max(-EDGE, Math.min(EDGE, this.lane + (word === 'left' ? -1 : 1)));
  }

  step() {
    if (!this.launched || this.done) return;
    this.steps++;
    this.height += this.speed;
    const gap = this.lane - this.x;
    this.x = Math.abs(gap) < SLIDE ? this.lane : this.x + Math.sign(gap) * SLIDE;
    this.hit = this.obstacles.find((obstacle) => {
      if (Math.abs(obstacle.height - this.height) > 2 * GAP) return false;
      const [x, height] = this.where(obstacle);
      return Math.abs(x - this.x) < NEAR[0] && Math.abs(height - this.height) < NEAR[1];
    });
    this.won = !this.hit && this.height >= TOP;
    this.done = Boolean(this.hit) || this.won;
  }

  // Climb per step.
  get speed() {
    return (SLOW + (FAST - SLOW) * (this.height / TOP)) * Math.min(1, this.steps / LIFTOFF);
  }

  // The same in km/h, as a real rocket would do it: slow through the air, 28,000 in orbit.
  get velocity() {
    return this.done && !this.won ? 0 : 28000 * Math.min(1, this.speed / FAST) ** 4;
  }

  // What someone who looks at the next row would say now, or nothing.
  get advice() {
    const next = this.obstacles.find(({ height }) => height > this.height - NEAR[1]);
    const free = next ? this.path[next.row - (next.row >= SKIP ? PAUSE : 0)] : this.lane;
    return free < this.lane ? 'left' : free > this.lane ? 'right' : null;
  }
}
