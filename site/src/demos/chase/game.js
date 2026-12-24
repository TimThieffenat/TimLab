// The rules of Cat and Mouse: the exact copy of workshop/games/chase.py, where the choices are explained. Numbers must
// stay in the same order as there: tests/chase.test.js compares both.
//   const game = new Chase(room);      { blocks, cubes }, as in rooms.json
//   game.step([cat, mouse]);           one decision: an action of physics.js for each, 20 times per second
//   game.observe(1)                    what the mouse sees: { seen, dx, dz }. aim(outputs, dx, dz) makes an action of it
import { advance, HALF, landings, look, LOOSE, TALL } from '../blocks/physics.js';

export { STEP_MS } from '../blocks/physics.js';
export const [SIDE, HIGH] = [12, 9];
export const ROUND = 400;
const [TOUCH, APART, RUN, VIGOR, FASTEST, CLIMB] = [0.05, 6, 5, 0.48, 4.4, 0.85];
const GRID = [1, 4.3, 7.7, 11];
const WALLS = [[-1, -1, -1, 13, 0, 13], [-1, 0, -1, 13, HIGH, 0], [-1, 0, 12, 13, HIGH, 13], [-1, 0, 0, 0, HIGH, 12], [12, 0, 0, 13, HIGH, 12]];
const EPS = 1e-6;
const { abs, max, min, sqrt } = Math;

const away = (s, x, z) => sqrt((x - s[0]) * (x - s[0]) + (z - s[2]) * (z - s[2]));
const free = (boxes, skip, x, y, z, half, tall) => !boxes.some((o, b) => b !== skip && x + half > o[0] + EPS && x - half < o[3] - EPS
  && y + tall > o[1] + EPS && y < o[4] - EPS && z + half > o[2] + EPS && z - half < o[5] - EPS);

export class Chase {
  // starts: [x, z] of the cat and of the mouse, drawn at random without them.
  constructor({ blocks, cubes }, starts) {
    this.boxes = structuredClone([...WALLS, ...blocks]);
    this.fixed = this.boxes.length;
    this.boxes.push(...cubes.map(([x, y, z]) => [x - LOOSE / 2, y, z - LOOSE / 2, x + LOOSE / 2, y + LOOSE, z + LOOSE / 2]));
    this.falling = cubes.map(() => 0);
    this.sliders = (starts ?? this.places()).map(([x, z]) => [x, 0, z, 0, 0, 0, 1, -1, 0, TALL, 0]);
    this.goal = [0, 0, 0]; // the shelter of the mouse
    this.clock = 0;
    this.caught = false;
    this.shelter();
  }

  places() {
    const spot = () => {
      for (;;) {
        const [x, z] = [0, 1].map(() => HALF + Math.random() * (SIDE - 2 * HALF));
        if (free(this.boxes, -1, x, 0, z, HALF, TALL)) return [x, z];
      }
    };
    for (;;) {
      const [cat, mouse] = [spot(), spot()];
      if (away([cat[0], 0, cat[1]], ...mouse) >= APART) return [cat, mouse];
    }
  }

  get done() {
    return this.caught || this.clock >= ROUND;
  }

  shelter() {
    const { boxes, sliders: [cat, mouse] } = this;
    let best = -1e9;
    const consider = (x, y, z) => {
      if (!free(boxes, mouse[7], x, y, z, HALF, TALL)) return;
      const score = away(cat, x, z) - 0.5 * away(mouse, x, z);
      if (score > best) [best, this.goal] = [score, [x, y, z]];
    };
    for (const x of GRID) for (const z of GRID) consider(x, 0, z);
    for (const o of boxes.slice(WALLS.length, this.fixed)) {
      if (o[4] <= mouse[1] + CLIMB && o[3] - o[0] >= 1 && o[5] - o[2] >= 1) consider((o[0] + o[3]) / 2, o[4], (o[2] + o[5]) / 2);
    }
  }

  observe(player) {
    const [s, other] = [this.sliders[player], this.sliders[1 - player]];
    const target = player ? [...this.goal, 0, 0] : [other[0], other[1], other[2], other[3], other[5]];
    const after = player ? [2 * target[0] - other[0], 2 * target[2] - other[2]] : [target[0] + target[3], target[2] + target[4]];
    const { seen, dx, dz } = look(this, player, target, after);
    const [ox, oz] = [other[0] - s[0], other[2] - s[2]];
    const far = away(s, other[0], other[2]) + 1e-9;
    seen.push(...landings(this, player, dx, dz));
    seen.push((ox * dx + oz * dz) / far, (oz * dx - ox * dz) / far, 1 - min(far, SIDE) / SIDE, max(-2, min(2, other[1] - s[1])));
    return { seen, dx, dz };
  }

  step([[x, z, ...rest], action]) {
    const size = max(1, sqrt(x * x + z * z));
    advance(this, [[(x / size) * VIGOR, (z / size) * VIGOR, ...rest], action]);
    const [cat, mouse] = this.sliders;
    const speed = sqrt(cat[3] * cat[3] + cat[5] * cat[5]);
    if (speed > FASTEST) [cat[3], cat[5]] = [(cat[3] * FASTEST) / speed, (cat[5] * FASTEST) / speed];
    const near = 2 * HALF + TOUCH;
    this.caught = abs(cat[0] - mouse[0]) < near && abs(cat[2] - mouse[2]) < near && abs(cat[1] - mouse[1]) < TALL + TOUCH;
    this.clock += 1;
    if (this.clock % RUN === 0) this.shelter();
  }
}
