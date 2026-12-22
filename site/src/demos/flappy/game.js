// Flappy rules, for a whole flock at once: exact copy of workshop/games/flappy.py. Change one and you must change the other.

export const HEIGHT = 10; // from the ground to the ceiling, which stops birds without hurting them
export const BIRD = 0.3; // half the size of a bird, a square for the rules
export const GATE = 0.6; // half the width of a gate
export const SPACING = 4.5; // between two gates
const FIRST = 8; // where the first gate stands
export const SPEED = 0.1; // per step, like all speeds
export const GRAVITY = 0.018;
const FLAP = 0.21; // upward speed given by a flap
export const MAX_FALL = 0.3;
const WIDE = 3.2; // opening of the first gate
const NARROW = 2.6; // opening of the gates from number 20 on
const STILL = 10; // gates that do not move, at the start
const MAX_SLIDE = 0.02;
const EDGE = 0.8; // an opening never gets closer than this to the ground or the ceiling
const AHEAD = 24; // gates exist this far in front of the birds
const BEHIND = 12;
export const STEP_MS = 30;

export class Flock {
  constructor(birds = 1, rng = Math.random) {
    this.rng = rng;
    this.x = 0; // the same for all birds
    this.y = Array(birds).fill(HEIGHT / 2);
    this.speed = Array(birds).fill(0); // upwards
    this.alive = Array(birds).fill(true);
    this.score = Array(birds).fill(0); // gates passed
    this.steps = 0;
    this.passed = 0;
    this.built = 0;
    this.gates = []; // [x, middle of the opening, its speed, size of the opening]
    this.build();
  }

  get done() {
    return !this.alive.includes(true);
  }

  build() {
    while (FIRST + this.built * SPACING < this.x + AHEAD) {
      const n = this.built;
      const size = Math.max(NARROW, WIDE - n * 0.03);
      const low = EDGE + size / 2;
      const middle = low + this.rng() * (HEIGHT - 2 * low);
      const slide = Math.min(MAX_SLIDE, Math.max(0, n - STILL + 1) * 0.0015);
      this.gates.push([FIRST + n * SPACING, middle, this.rng() < 0.5 ? -slide : slide, size]);
      this.built++;
    }
    while (this.gates[0][0] < this.x - BEHIND) this.gates.shift();
  }

  // The first gate that is not completely behind the birds.
  nextGate() {
    return this.gates.find(([x]) => x + GATE + BIRD > this.x);
  }

  // What a bird sees: its own speed, then the next gate.
  observe(bird) {
    const [x, middle, slide, size] = this.nextGate();
    return [this.speed[bird] / MAX_FALL, (x - this.x) / SPACING, (middle - this.y[bird]) / (HEIGHT / 2), size - 2.5, slide / MAX_SLIDE];
  }

  // flaps: one per bird, true to flap.
  step(flaps) {
    this.steps++;
    this.x += SPEED;
    for (const gate of this.gates) {
      gate[1] += gate[2];
      const low = EDGE + gate[3] / 2;
      if (gate[1] < low || gate[1] > HEIGHT - low) {
        gate[1] = gate[1] < low ? low : HEIGHT - low;
        gate[2] = -gate[2];
      }
    }
    const [x, middle, , size] = this.nextGate();
    const inside = x - GATE - BIRD < this.x;
    this.passed = this.x < FIRST + GATE + BIRD ? 0 : Math.floor((this.x - FIRST - GATE - BIRD) / SPACING) + 1;
    for (let bird = 0; bird < this.y.length; bird++) {
      if (!this.alive[bird]) continue;
      const speed = flaps[bird] ? FLAP : Math.max(this.speed[bird] - GRAVITY, -MAX_FALL);
      const y = this.y[bird] + speed;
      const roof = y > HEIGHT - BIRD;
      this.speed[bird] = roof ? 0 : speed;
      this.y[bird] = roof ? HEIGHT - BIRD : y;
      this.alive[bird] = this.y[bird] >= BIRD && !(inside && Math.abs(this.y[bird] - middle) > size / 2 - BIRD);
      if (this.alive[bird]) this.score[bird] = this.passed;
    }
    this.build();
  }
}
