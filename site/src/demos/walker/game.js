// Walker, with exactly the same rules as workshop/games/walker.py: change both together. No sin or cos here, because
// Python and JavaScript round them differently.
//   const walker = new Walker({ body: 'person', legs: 'human', count: 2 });
//   walker.step([0.5, -1, ...]);   // one number from -1 to 1 per joint: the hip then the knee of each leg

// Three points of each body besides its hips: back, front and head. hips is half the distance between the end hips, and
// the weight does not include the legs.
const BODIES = {
  person: { points: [[-0.13, 0.5], [0.13, 0.5], [0, 0.8]], hips: 0.12, weight: 40 },
  animal: { points: [[-0.5, 0.28], [0.5, 0.28], [0.8, 0.55]], hips: 0.45, weight: 50 },
  ball: { points: [[-0.36, 0.34], [0.36, 0.34], [0, 0.7]], hips: 0.22, weight: 40 },
  worm: { points: [[-0.95, 0.1], [0.95, 0.1], [1.2, 0.3]], hips: 0.8, weight: 50 },
};
// Lengths of the thigh, shin and foot. knee is 1 when it points forwards, -1 backwards. hip and fold are the cos and sin of
// the angles around which the two joints move, and bend the usual bend of the knee. A spider keeps its knees up in the air,
// those of the back turned backwards.
const LEGS = {
  human: { thigh: 0.45, shin: 0.45, foot: 0.18, knee: 1, hip: [1, 0], fold: [1, 0], bend: 0.42 },
  bird: { thigh: 0.34, shin: 0.56, foot: 0.22, knee: -1, hip: [1, 0], fold: [1, 0], bend: 0.42 },
  short: { thigh: 0.26, shin: 0.24, foot: 0.16, knee: 1, hip: [1, 0], fold: [1, 0], bend: 0.42 },
  spider: { thigh: 0.36, shin: 0.8, foot: 0.1, knee: 1, hip: [-0.28, 0.96], fold: [0, 1], bend: 0.17 },
};

const STEPS_PER_SECOND = 30; // decisions
export const STEP_MS = 1000 / STEPS_PER_SECOND;
const SUBSTEPS = 16; // physics between two decisions
export const GOAL = 100; // metres of a race
export const RACE_LIMIT = 90 * STEPS_PER_SECOND; // then it is stopped. An endless walk only stops at a fall
export const MEASURED = 180; // seconds, to measure an endless walk in train_walker.py
const H = 1 / (STEPS_PER_SECOND * SUBSTEPS);
const GRAVITY = 9.81;
const FRICTION = 0.9;
const STRENGTH = 450; // most a joint can push, in newton metres
const STIFFNESS = 1000;
const DAMPING = 16;
// The beat: a hand that goes round once every 27 steps. cos and sin of the angle it covers in one step.
const BEAT_COS = 0.9730448705798238;
const BEAT_SIN = 0.2306158707424402;

const clamp = (value, most) => Math.min(most, Math.max(-most, value));

// cos and sin of an angle added to another. u is the tangent of half of it, which avoids calling them.
function around(u, cos, sin) {
  const c = (1 - u * u) / (1 + u * u);
  const s = (2 * u) / (1 + u * u);
  return [c * cos - s * sin, s * cos + c * sin];
}

// Torque that brings the direction d to the direction e.
function motor(dx, dy, ex, ey, spin) {
  let gap = dx * ey - dy * ex;
  if (dx * ex + dy * ey < 0) gap = gap > 0 ? 1 : -1;
  return clamp(STIFFNESS * gap - DAMPING * spin, STRENGTH);
}

export class Walker {
  // Points are numbered: back, front, head, then the hips, then knee, heel and toe of each leg. Two legs share a hip.
  constructor({ body, legs, count, race = false }, rng = Math.random) {
    const shape = BODIES[body];
    const leg = LEGS[legs];
    Object.assign(this, { legs, count, weight: shape.weight, race, leg, steps: 0, fallen: false, beat: [1, 0] });
    const x = shape.points.map((point) => point[0]);
    const y = shape.points.map((point) => point[1]);
    const hips = count / 2;
    for (let n = 0; n < hips; n++) {
      x.push(hips === 1 ? 0 : shape.hips * ((2 * n) / (hips - 1) - 1));
      y.push(0);
    }
    this.first = x.length; // the first knee
    // Which way each knee points.
    this.sides = Array.from({ length: count }, (_, n) => (legs === 'spider' && x[this.hip(n)] < 0 ? -leg.knee : leg.knee));
    const masses = x.map(() => shape.weight / this.first);
    const rods = [];
    for (let a = 0; a < this.first; a++) for (let b = 0; b < a; b++) rods.push([a, b]);
    for (let n = 0; n < count; n++) {
      const hip = this.hip(n);
      const knee = x.length;
      x.push(x[hip], x[hip], x[hip] + leg.foot);
      y.push(-leg.thigh, -leg.thigh - leg.shin, -leg.thigh - leg.shin);
      masses.push(2.5, 1.5, 0.5);
      rods.push([knee, hip], [knee + 1, knee], [knee + 2, knee + 1], [knee + 2, knee]);
    }
    this.rods = rods.map(([a, b]) => [a, b, Math.sqrt((x[b] - x[a]) * (x[b] - x[a]) + (y[b] - y[a]) * (y[b] - y[a]))]);
    this.inverse = masses.map((mass) => 1 / mass);
    this.x = x;
    this.y = y;
    this.vx = x.map(() => 0);
    this.vy = x.map(() => 0);
    this.down = x.map(() => false);
    this.#start(() => 0.35 + 0.3 * rng()); // the training starts from more varied positions, some of them hopeless
  }

  hip(n) {
    return 3 + Math.floor(n / 2);
  }

  // Moves each leg a little, then puts the lowest point on the ground.
  #start(rng) {
    const { x, y, leg } = this;
    let low = 0;
    for (let n = 0; n < this.count; n++) {
      const hip = this.hip(n);
      const knee = this.first + 3 * n;
      const side = this.sides[n];
      const [down, dx] = around(0.4 * rng() - 0.2, leg.hip[0], side * leg.hip[1]);
      const dy = -down;
      const [c, s] = around(-side * (0.05 + 0.2 * rng()), leg.fold[0], -side * leg.fold[1]);
      const ex = dx * c - dy * s;
      const ey = dx * s + dy * c;
      x[knee] = x[hip] + dx * leg.thigh;
      y[knee] = y[hip] + dy * leg.thigh;
      x[knee + 1] = x[knee] + ex * leg.shin;
      y[knee + 1] = y[knee] + ey * leg.shin;
      x[knee + 2] = x[knee + 1] - ey * leg.foot;
      y[knee + 2] = y[knee + 1] + ex * leg.foot;
      low = Math.min(low, y[knee + 1], y[knee + 2]);
    }
    for (let i = 0; i < y.length; i++) y[i] -= low;
  }

  get distance() {
    return (this.x[0] + this.x[1]) / 2; // it starts at 0
  }

  get done() {
    return this.fallen || (this.race && (this.distance >= GOAL || this.steps >= RACE_LIMIT));
  }

  // What the AI sees: 7 numbers about the body, then 3 per leg. labels.js names them.
  observe() {
    const { x, y, vx, vy, leg, down } = this;
    const width = this.rods[0][2]; // the first rod joins the back and the front
    const rx = (x[1] - x[0]) / width;
    const ry = (y[1] - y[0]) / width;
    const seen = [
      2 * ry,
      (rx * (vy[1] - vy[0]) - ry * (vx[1] - vx[0])) / width / 4,
      (vx[0] + vx[1]) / 4,
      (vy[0] + vy[1]) / 4,
      2 * (y[3] / (leg.thigh + leg.shin) - 0.8),
      ...this.beat,
    ];
    for (let n = 0; n < this.count; n++) {
      const hip = this.hip(n);
      const knee = this.first + 3 * n;
      const ax = (x[knee] - x[hip]) / leg.thigh;
      const ay = (y[knee] - y[hip]) / leg.thigh;
      const bx = (x[knee + 1] - x[knee]) / leg.shin;
      const by = (y[knee + 1] - y[knee]) / leg.shin;
      // Both angles are felt from the middle of what the joint can do.
      const side = this.sides[n];
      const [cos, sin] = [leg.hip[0], side * leg.hip[1]];
      const [cosFold, sinFold] = [leg.fold[0], -side * leg.fold[1]];
      seen.push(
        (ax * cos + ay * sin) * rx + (ay * cos - ax * sin) * ry,
        -side * (ax * (by * cosFold - bx * sinFold) - ay * (bx * cosFold + by * sinFold)),
        Number(down[knee + 1] || down[knee + 2]),
      );
    }
    return seen;
  }

  // Turns the rod from a to b, whose direction is (dx, dy), by pushing its two ends in opposite directions.
  #push(a, b, dx, dy, length, torque) {
    const { vx, vy, inverse } = this;
    const force = (torque / length) * H;
    vx[a] += dy * force * inverse[a];
    vy[a] -= dx * force * inverse[a];
    vx[b] -= dy * force * inverse[b];
    vy[b] += dx * force * inverse[b];
  }

  // One decision: the joints aim at the angles in `action`.
  step(action) {
    for (let n = 0; n < SUBSTEPS && !this.fallen; n++) this.#move(action);
    const [c, s] = this.beat;
    this.beat = [c * BEAT_COS - s * BEAT_SIN, s * BEAT_COS + c * BEAT_SIN];
    this.steps++;
  }

  #move(action) {
    const { x, y, vx, vy, down, inverse, rods, first, leg } = this;
    const { thigh, shin } = leg;
    const width = rods[0][2];
    const rx = (x[1] - x[0]) / width;
    const ry = (y[1] - y[0]) / width;
    const turning = (rx * (vy[1] - vy[0]) - ry * (vx[1] - vx[0])) / width;
    for (let n = 0; n < this.count; n++) {
      const hip = this.hip(n);
      const knee = first + 3 * n;
      const foot = knee + 1;
      const ax = (x[knee] - x[hip]) / thigh;
      const ay = (y[knee] - y[hip]) / thigh;
      const bx = (x[foot] - x[knee]) / shin;
      const by = (y[foot] - y[knee]) / shin;
      const swing = (ax * (vy[knee] - vy[hip]) - ay * (vx[knee] - vx[hip])) / thigh;
      const bend = (bx * (vy[foot] - vy[knee]) - by * (vx[foot] - vx[knee])) / shin;
      const side = this.sides[n];
      let [c, s] = around(0.45 * clamp(action[2 * n], 1), leg.hip[0], side * leg.hip[1]);
      let torque = motor(ax, ay, ry * c + rx * s, ry * s - rx * c, swing - turning);
      this.#push(hip, knee, ax, ay, thigh, torque);
      this.#push(0, 1, rx, ry, width, -torque);
      [c, s] = around(-side * (leg.bend + 0.4 * clamp(action[2 * n + 1], 1)), leg.fold[0], -side * leg.fold[1]);
      torque = motor(bx, by, ax * c - ay * s, ax * s + ay * c, bend - swing);
      this.#push(knee, foot, bx, by, shin, torque);
      this.#push(hip, knee, ax, ay, thigh, -torque);
    }
    const ox = [...x];
    const oy = [...y];
    for (let i = 0; i < x.length; i++) {
      vy[i] -= GRAVITY * H;
      x[i] += vx[i] * H;
      y[i] += vy[i] * H;
      down[i] = false;
    }
    for (let round = 0; round < 3; round++) {
      for (const [a, b, wanted] of rods) {
        const dx = x[b] - x[a];
        const dy = y[b] - y[a];
        const length = Math.sqrt(dx * dx + dy * dy);
        const part = (length - wanted) / (length * (inverse[a] + inverse[b]));
        x[a] += dx * part * inverse[a];
        y[a] += dy * part * inverse[a];
        x[b] -= dx * part * inverse[b];
        y[b] -= dy * part * inverse[b];
      }
      for (let i = 0; i < x.length; i++) {
        if (y[i] >= 0) continue;
        // The ground pushes back, and holds a point that does not slide too fast.
        const grip = -y[i] * FRICTION;
        y[i] = 0;
        x[i] -= clamp(x[i] - ox[i], grip);
        down[i] = true;
      }
    }
    for (let i = 0; i < x.length; i++) {
      vx[i] = (x[i] - ox[i]) / H;
      vy[i] = (y[i] - oy[i]) / H;
      // Only feet may touch the ground.
      if (down[i] && (i < first || (i - first) % 3 === 0)) this.fallen = true;
    }
  }
}
