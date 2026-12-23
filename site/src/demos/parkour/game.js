// Parkour: a sliding block goes from one floating platform to the next. The exact copy of workshop/games/parkour.py.
// A course is a list of platforms: [x, height and z of the middle of the top, half the width]. The checkpoint of a platform
// is at its middle, and the block only has to touch it, even in the air. With a checkpoint every 2 or 3 platforms, the block has
// to find the platforms in between by itself.
import { advance, aim, landings, look } from '../blocks/physics.js';

const THICK = 0.5;
const TOUCH = 0.6; // distance from a checkpoint that counts

// The platforms of a course. steps: for each platform after the first one, how much the way turns (tangent of half the
// angle, right when positive), the hole to jump, half the width of the platform, and the step up or down.
export function lay(steps) {
  const course = [[0, 0, 0, 1.5]];
  let [dx, dz] = [1, 0];
  for (const [t, gap, half, rise] of steps) {
    const [cos, sin] = [(1 - t * t) / (1 + t * t), (2 * t) / (1 + t * t)];
    [dx, dz] = [dx * cos - dz * sin, dz * cos + dx * sin];
    const [x, y, z, before] = course.at(-1);
    const far = (before + half) / Math.max(Math.abs(dx), Math.abs(dz)) + gap;
    course.push([x + dx * far, y + rise, z + dz * far, half]);
  }
  return course;
}

const steps = (count, step) => Array.from({ length: count }, (_, p) => step(p));
export const COURSES = {
  line: lay(steps(12, (p) => [0, 1.4 + 0.12 * p, 1.4 - 0.05 * p, 0])),
  slalom: lay(steps(14, (p) => [Math.floor(p / 2) % 2 ? 0.42 : -0.42, 1.5, 1.2, 0])),
  stairs: lay(steps(14, (p) => [p % 4 ? 0 : p % 8 ? 0.4 : -0.4, 1.2, 1.2, p < 7 ? 0.6 : -0.6])),
  spiral: lay(steps(16, () => [0.27, 1.4, 1.1, 0.5])),
};

// A course drawn at random, as in the training. level goes from 0, a floor without holes, to 1.
export const randomCourse = (level = 1, count = 16, rng = Math.random) => lay(steps(count, () => {
  const [a, b, c, d] = steps(4, () => rng());
  return [(2 * a - 1) * (0.2 + 0.8 * level), level * (0.6 + 1.8 * c), 1.6 - 0.7 * level * b, level * (1.2 * d - 0.6)];
}));

// The platforms as boxes: [x0, y0, z0, x1, y1, z1].
export const blocks = (course) => course.map(([x, y, z, half]) => [x - half, y - THICK, z - half, x + half, y, z + half]);

export class Runner {
  // every: how many platforms there are from one checkpoint to the next.
  constructor(course, every = 1) {
    Object.assign(this, { course, every, target: 0, reached: 0, steps: 0, fallen: false, finished: false });
    this.target = this.after(0);
    this.world = { sliders: [[0, 0, 0, 0, 0, 0, 1, -1]], boxes: blocks(course), fixed: course.length, falling: [] };
  }

  get slider() { return this.world.sliders[0]; }
  after(platform) { return Math.min(platform + this.every, this.course.length - 1); }
  get done() { return this.fallen || this.finished; }

  observe() {
    const { course, target } = this;
    const [x, y, z] = course[target];
    const next = course[this.after(target)];
    const { seen, dx, dz } = look(this.world, 0, [x, y, z, 0, 0], [next[0], next[2]]);
    this.way = [dx, dz];
    return [...seen, ...landings(this.world, 0, dx, dz)];
  }

  // out: the outputs of the network, for what observe() just returned.
  step(out) {
    if (this.done) return;
    advance(this.world, [aim(out, ...this.way)]);
    this.steps++;
    const [[x, y, z], goal] = [this.slider, this.course[this.target]];
    const [dx, dz] = [goal[0] - x, goal[2] - z];
    const heights = this.course.slice(Math.max(0, this.target - this.every), this.target + 1).map((platform) => platform[1]);
    if (y < Math.min(...heights) - 1.5) this.fallen = true;
    else if (dx * dx + dz * dz < TOUCH * TOUCH && Math.abs(goal[1] - y) < 1) {
      this.reached = this.target;
      this.finished = this.reached === this.course.length - 1;
      this.target = this.finished ? this.course.length : this.after(this.target);
    }
  }
}
