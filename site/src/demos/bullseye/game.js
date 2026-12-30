// Bullseye: a course to run as fast as possible, first person. Red targets are to be hit, as close to their middle as
// possible, green ones are to be left alone. Everything counts in seconds: each mistake adds some to the time.
//   const game = new Bullseye(lay(COURSES.forest), seed);     the seed says which targets are green
//   game.yaw = 0.2; game.pitch = 0;                         where it looks: 0 is north, -z, and a larger yaw is to the left
//   game.step({ ahead, aside, jump });                      ahead and aside go from -1 to 1
//   game.shoot(progress);                                   between two steps, progress from 0 to 1; null when it is too early
import { AHEAD, dice } from './courses.js';

export const STEP_MS = 25;
const H = STEP_MS / 1000;
export const [HALF, TALL, EYE] = [0.3, 1.8, 1.62]; // of the player
export const SPEED = 7; // meters per second
const [PUSH, AIR_PUSH] = [70, 24];
const [GRAVITY, JUMP] = [20, 7.2];
const LATE = 4; // steps after the edge during which it can still jump
const STAIR = 0.35; // it walks up this without a jump
const DEEP = 5; // a fall ends that far below the floor
export const RELOAD = 9; // steps
export const [RISE, STAY] = [6, 130]; // steps a target takes to stand up, and how long it can be hit
const SWING = 2 * Math.PI / 120; // of a moving target, per step
export const [MISSED, WRONG, WIDE] = [3, 3, 1]; // seconds for a red one that got away, for a green one hit, for the very edge of a red one
export const BULL = 0.2; // share of the target that counts as its middle
const EPS = 1e-6;
const { abs, cos, max, min, sin, sqrt } = Math;

const RIGHT = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // of each way
const TURNS = [0, -Math.PI / 2, Math.PI, Math.PI / 2];

export const cost = (off) => (max(0, off - BULL) / (1 - BULL)) * WIDE;

export class Bullseye {
  constructor(course, seed = Math.floor(Math.random() * 2 ** 32)) {
    const roll = dice(seed);
    // Every target gets a number, and those with the lowest ones are green.
    const order = course.targets.map((_, n) => [roll(), n]).sort((a, b) => a[0] - b[0]).map(([, n]) => n);
    Object.assign(this, {
      course,
      x: 0, y: 0, z: -1, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0,
      targets: course.targets.map((target, n) => ({ ...target, red: order.indexOf(n) >= course.greens, up: -1, off: null, spot: null, over: false })),
      air: 0, reload: 0, leg: 0, s: 1, safe: 1, steps: 0, begun: false, done: false, falls: 0, shots: 0,
    });
    this.last = { x: this.x, y: this.y, z: this.z };
  }

  // ---- The score ----
  get time() { return this.steps * H; }
  get hits() { return this.targets.filter(({ red, off }) => red && off !== null); }
  get wrong() { return this.targets.filter(({ red, off }) => !red && off !== null).length; }
  get missed() { return this.targets.filter(({ red, over }) => red && over).length; }
  get wide() { return this.hits.reduce((sum, { off }) => sum + cost(off), 0); }
  get total() { return this.time + MISSED * this.missed + WRONG * this.wrong + this.wide; }

  get ready() { return 1 - this.reload / RELOAD; } // for the next shot

  // Where the middle of a target is, `later` steps after the last one.
  place({ x, z, swing, way, up, off, still }, later = 0) {
    const by = swing * sin((off === null ? up + later : still) * SWING);
    return [x + RIGHT[way][0] * by, z + RIGHT[way][1] * by];
  }

  step({ ahead = 0, aside = 0, jump = false }) {
    if (this.done) return;
    this.begun ||= Boolean(ahead || aside || jump);
    this.last = { x: this.x, y: this.y, z: this.z };
    if (!this.begun) return;
    this.steps++;
    this.reload = max(0, this.reload - 1);
    this.run(ahead, aside, jump);
    this.follow();
    for (const target of this.targets) {
      if (target.up < 0) target.up = this.s >= target.from ? 0 : -1;
      else target.up++;
      if (target.up > RISE + STAY && target.off === null) target.over = true;
    }
    if (this.s >= this.course.long && !this.air) {
      this.done = true;
      for (const target of this.targets) target.over = target.off === null;
    }
  }

  run(ahead, aside, jump) {
    const size = max(1, sqrt(ahead * ahead + aside * aside));
    const [c, s] = [cos(this.yaw), sin(this.yaw)];
    const wanted = [((-s * ahead + c * aside) / size) * SPEED, ((-c * ahead - s * aside) / size) * SPEED];
    const [dx, dz] = [wanted[0] - this.vx, wanted[1] - this.vz];
    const change = sqrt(dx * dx + dz * dz);
    const push = min(1, ((this.air ? AIR_PUSH : PUSH) * H) / max(EPS, change));
    this.vx += dx * push;
    this.vz += dz * push;
    if (jump && this.air <= LATE && this.vy <= 0) [this.vy, this.air] = [JUMP, LATE + 1];
    this.vy -= GRAVITY * H;
    this.slide('x', this.vx * H);
    this.slide('z', this.vz * H);
    const down = this.vy < 0;
    if (!this.slide('y', this.vy * H)) this.air++;
    else {
      this.vy = 0;
      if (down) this.air = 0;
    }
  }

  // Moves along one axis up to what is in the way. True when something is.
  slide(axis, by) {
    const low = { x: this.x - HALF, y: this.y, z: this.z - HALF };
    const high = { x: this.x + HALF, y: this.y + TALL, z: this.z + HALF };
    const start = low[axis];
    low[axis] += by;
    high[axis] += by;
    let stopped = false;
    const n = { x: 0, y: 1, z: 2 }[axis];
    for (const box of this.course.boxes) {
      if (!(high.x > box[0] + EPS && low.x < box[3] - EPS && high.y > box[1] + EPS && low.y < box[4] - EPS && high.z > box[2] + EPS && low.z < box[5] - EPS)) continue;
      if (axis !== 'y' && !this.air && box[4] - low.y <= STAIR) {
        this.y = box[4];
        continue;
      }
      const wide = high[axis] - low[axis];
      low[axis] = by > 0 ? box[n] - wide : box[n + 3];
      high[axis] = low[axis] + wide;
      stopped = true;
    }
    this[axis] += low[axis] - start;
    if (stopped && axis !== 'y') this[`v${axis}`] = 0;
    return stopped;
  }

  // How far along the course the player is: only what comes next counts, so there is no shortcut.
  follow() {
    const { legs } = this.course;
    for (const n of [this.leg, this.leg + 1]) {
      const leg = legs[n];
      if (!leg) continue;
      const [dx, dz] = [this.x - leg.x, this.z - leg.z];
      const at = dx * AHEAD[leg.way][0] + dz * AHEAD[leg.way][1];
      const side = dx * RIGHT[leg.way][0] + dz * RIGHT[leg.way][1];
      if (at < 0 || at > leg.to + HALF || abs(side) > leg.half + HALF || this.y < leg.y - 1) continue;
      this.leg = n;
      this.s = max(this.s, leg.s + min(at, leg.long));
      if (!this.air && at >= leg.from) this.safe = leg.s + max(leg.from + 0.8, min(at, leg.long) - 3);
    }
    const low = legs[this.leg].y - this.y;
    if (low > DEEP || (low > 1.2 && !this.air)) this.rescue(); // or it has landed on another part of the course
  }

  // After a fall, it starts again a little before.
  rescue() {
    const leg = this.course.legs.findLast(({ s, from }) => this.safe >= s + from);
    const at = this.safe - leg.s;
    Object.assign(this, { x: leg.x + AHEAD[leg.way][0] * at, y: leg.y, z: leg.z + AHEAD[leg.way][1] * at, vx: 0, vy: 0, vz: 0, air: 0, yaw: TURNS[leg.way], pitch: 0 });
    this.last = { x: this.x, y: this.y, z: this.z };
    this.falls++;
  }

  eye(progress = 1) {
    return [this.last.x + (this.x - this.last.x) * progress, this.last.y + (this.y - this.last.y) * progress + EYE, this.last.z + (this.z - this.last.z) * progress];
  }

  // What a straight line from the eyes meets first: { at, far, target, off, spot, face }. off goes from 0, the middle of the
  // target, to 1, its edge; spot is where on it, to the right and up, from -1 to 1. face is the axis that what it hits looks
  // along: 0 for x, 1 for y, 2 for z, -1 for the sky.
  sight(progress = 1, yaw = this.yaw, pitch = this.pitch) {
    const eye = this.eye(progress);
    const way = [-sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch)];
    let found = { far: 200, target: null, off: 1, face: -1 };
    for (const box of this.course.boxes) {
      let [near, far, face] = [0, found.far, -1];
      for (let axis = 0; axis < 3 && near < far; axis++) {
        if (abs(way[axis]) < 1e-9) {
          if (eye[axis] < box[axis] || eye[axis] > box[axis + 3]) near = far;
          continue;
        }
        const [a, b] = [(box[axis] - eye[axis]) / way[axis], (box[axis + 3] - eye[axis]) / way[axis]];
        if (min(a, b) > near) [near, face] = [min(a, b), axis];
        far = min(far, max(a, b));
      }
      if (near < far && face >= 0) found = { far: near, target: null, off: 1, face };
    }
    for (const target of this.targets) {
      if (target.up < RISE || target.over || target.off !== null) continue;
      const [x, z] = this.place(target, progress - 1);
      const [ax, az] = AHEAD[target.way];
      const facing = way[0] * ax + way[2] * az;
      if (abs(facing) < 1e-3) continue;
      const far = ((x - eye[0]) * ax + (z - eye[2]) * az) / facing;
      if (far <= 0 || far >= found.far) continue;
      const [dx, dy, dz] = [eye[0] + way[0] * far - x, eye[1] + way[1] * far - target.y, eye[2] + way[2] * far - z];
      const off = sqrt(dx * dx + dy * dy + dz * dz) / target.size;
      const spot = [(dx * RIGHT[target.way][0] + dz * RIGHT[target.way][1]) / target.size, dy / target.size];
      if (off <= 1) found = { far, target, off, spot, face: target.way % 2 ? 0 : 2 };
    }
    return { ...found, at: eye.map((value, n) => value + way[n] * found.far) };
  }

  shoot(progress = 1) {
    if (this.reload || this.done) return null;
    this.begun = true;
    this.reload = RELOAD;
    this.shots++;
    const hit = this.sight(progress);
    if (hit.target) Object.assign(hit.target, { off: hit.off, spot: hit.spot, still: hit.target.up + progress - 1, up: 0 }); // up counts the steps since the hit, from now on
    return hit;
  }
}
