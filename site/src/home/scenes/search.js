// A beacon looks for a hidden one. At each stop it measures one thing: how far away the hidden beacon is.
// That puts the hidden beacon somewhere on a circle. Two circles cross at two places, the third one tells which.

export const WIDTH = 1.6; // the map is 1.6 wide and 1 high
const SPEED = 0.3; // per second
export const WAVE = 1.1; // seconds for the wave to reach the hidden beacon
const LISTEN = WAVE + 0.6;
const REST = 3; // seconds on the found beacon before a new search

const between = (low, high) => low + Math.random() * (high - low);
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// The two places where two circles cross.
export function crossings(a, b) {
  const apart = distance(a.from, b.from);
  const along = (apart ** 2 + a.radius ** 2 - b.radius ** 2) / (2 * apart);
  const aside = Math.sqrt(Math.max(0, a.radius ** 2 - along ** 2));
  const [x, y] = [0, 1].map((i) => (b.from[i] - a.from[i]) / apart);
  return [1, -1].map((side) => [a.from[0] + along * x - side * aside * y, a.from[1] + along * y + side * aside * x]);
}

export class Search {
  // hides() tells whether a beacon would be out of sight there.
  constructor(hides = () => true) {
    for (let tried = 0; tried < 200; tried++) if (hides((this.hidden = [between(0.85, 1.45), between(0.3, 0.75)]))) break;
    // Never in line: the third circle could not choose.
    this.stops = [[0.14, between(0.6, 0.85)], [between(0.55, 0.75), between(0.8, 0.92)], [between(0.4, 0.6), between(0.12, 0.3)]];
    this.position = this.stops[0];
    this.measures = []; // { from, radius }
    this.state = 'listen'; // then 'move', and in the end 'found'
    this.clock = 0; // seconds in this state
  }

  // Where the hidden beacon can be, from what was measured: two places, then one.
  get places() {
    const [a, b, c] = this.measures;
    if (!b) return [];
    const both = crossings(a, b);
    if (!c) return both;
    const miss = (place) => Math.abs(distance(place, c.from) - c.radius);
    return [miss(both[0]) < miss(both[1]) ? both[0] : both[1]];
  }

  get over() {
    return this.state === 'found' && this.clock > REST;
  }

  step(seconds) {
    this.clock += seconds;
    if (this.state === 'listen') {
      if (this.clock > WAVE && this.position !== this.measures.at(-1)?.from) {
        this.measures.push({ from: this.position, radius: distance(this.position, this.hidden) });
      }
      if (this.clock > LISTEN) this.go('move');
    } else if (this.state === 'move') {
      const target = this.stops[this.measures.length] ?? this.places[0];
      const left = distance(this.position, target);
      const share = left > SPEED * seconds ? (SPEED * seconds) / left : 1;
      this.position = share === 1 ? target : this.position.map((n, i) => n + (target[i] - n) * share);
      if (share === 1) this.go(this.measures.length < this.stops.length ? 'listen' : 'found');
    }
  }

  go(state) {
    this.state = state;
    this.clock = 0;
  }
}
