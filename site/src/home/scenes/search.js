// A beacon looks for a hidden one. It only knows how far away the hidden beacon is, with some error,
// so it measures from several places. Guesses that disagree with a measure die (a particle filter).

export const WIDTH = 1.6; // the map is 1.6 wide and 1 high
const GUESSES = 500;
const SPEED = 0.3; // per second
const LISTEN = 0.8; // seconds for one measure
const REST = 3; // seconds on the found beacon before a new search
const ERROR = 0.02;

const between = (low, high) => low + Math.random() * (high - low);
const noise = () => Math.random() + Math.random() + Math.random() - 1.5; // about normal, spread 0.5
const inside = ([x, y]) => [Math.min(WIDTH - 0.06, Math.max(0.06, x)), Math.min(0.94, Math.max(0.06, y))];
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export class Search {
  constructor() {
    this.position = [0.14, between(0.6, 0.88)];
    this.hidden = [between(0.8, 1.45), between(0.12, 0.7)];
    this.guesses = Array.from({ length: GUESSES }, () => [between(0, WIDTH), between(0, 1)]);
    this.path = [this.position];
    this.measures = []; // { from, radius }
    this.state = 'listen'; // then 'move', and in the end 'found'
    this.clock = 0; // seconds in this state
    this.side = 1;
  }

  get estimate() {
    const sum = this.guesses.reduce(([x, y], g) => [x + g[0], y + g[1]], [0, 0]);
    return sum.map((n) => n / GUESSES);
  }

  get spread() {
    const center = this.estimate;
    return this.guesses.reduce((sum, g) => sum + distance(g, center), 0) / GUESSES;
  }

  get over() {
    return this.state === 'found' && this.clock > REST;
  }

  step(seconds) {
    this.clock += seconds;
    if (this.state === 'listen' && this.clock > LISTEN) {
      this.measure();
      this.go(distance(this.position, this.hidden) < 0.04 ? 'found' : 'move');
    } else if (this.state === 'move') {
      const left = distance(this.position, this.target);
      const share = left > SPEED * seconds ? (SPEED * seconds) / left : 1;
      this.position = this.position.map((n, i) => n + (this.target[i] - n) * share);
      if (share === 1) this.go('listen');
    }
  }

  go(state) {
    this.state = state;
    this.clock = 0;
    if (state === 'listen') this.path.push(this.position);
    if (state !== 'move') return;
    // While unsure, walk beside the estimate: measures from different angles say more.
    const estimate = this.estimate;
    const far = distance(this.position, estimate);
    const sure = this.spread < 0.05;
    const angle = Math.atan2(estimate[1] - this.position[1], estimate[0] - this.position[0]) + (sure ? 0 : 0.8 * this.side);
    const length = sure ? far : Math.min(0.4, Math.max(0.15, far * 0.6));
    this.side *= -1;
    this.target = inside([this.position[0] + length * Math.cos(angle), this.position[1] + length * Math.sin(angle)]);
  }

  measure() {
    const radius = Math.max(0, distance(this.position, this.hidden) + noise() * ERROR);
    this.measures.push({ from: this.position, radius });
    const weights = this.guesses.map((g) => Math.exp(-(((distance(g, this.position) - radius) / (2 * ERROR)) ** 2)) + 1e-9);
    const total = weights.reduce((a, b) => a + b);
    // Keep the guesses in proportion to how well they agree, slightly moved so they stay different.
    let index = 0;
    let sum = weights[0];
    this.guesses = this.guesses.map((_, i) => {
      const goal = ((i + 0.5) / GUESSES) * total;
      while (sum < goal && index < GUESSES - 1) sum += weights[++index];
      return this.guesses[index].map((n) => n + noise() * 0.025);
    });
  }
}
