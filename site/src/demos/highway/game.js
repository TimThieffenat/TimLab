// The rules of Highway, an exact copy of workshop/games/highway.py: change one and you must change the other. Lengths are
// in tiles, one for each lane, or 3.5 meters. x goes to the right, y up and s along the road.
//   const game = new Highway(seed);
//   game.step([steer, gas, jump, below, behind, sides, front]);     from -1 to 1. The last four are the thrusters: each pushes
//                                   as hard as its number says, those on the sides to the left below 0. A jump is on above 0
//   game.car: { x, y, s, aside, up, ahead, fuel, rest }     game.traffic: rows of { x, s, speed, long, tall, to, wanted, used }
//   game.passed, game.crashed

export const STEP_MS = 50;
const DT = 1 / 20;
export const LANES = 4;
export const EDGE = 1.7; // how far from the middle of the road the rails let the car go
export const VEHICLES = 24;
export const LONG = 1.2; // Zoom, and every car
export const WIDE = 0.62;
export const TALL = 0.4;
export const TRUCK_LONG = 3.6;
export const TRUCK_TALL = 1.1;
export const TOP_SPEED = 24;
const [ENGINE, BRAKE] = [7, 14];
const [ASIDE, TIRES, FLAPS] = [2.2, 22, 2]; // speed aside, and how fast the wheels change it on the road, and in the air, where they hardly do
const [GRAVITY, JUMP, AGAIN, THRUST] = [5, 3.2, 0.4, 6];
const [PUSH, FASTEST] = [12, 32]; // the thrusters behind, up to this speed
const [DODGE, KICK, STOP] = [4, 45, 26]; // those on the sides: more speed aside, and how fast it comes. Those in front brake
const [FUEL_FLY, FUEL_PUSH, FUEL_SIDE, FUEL_STOP] = [0.6, 0.5, 0.35, 0.3]; // shares of the tank per second, for each group of thrusters
const FUEL_BACK = 0.25; // what comes back per second on the road
export const FUEL_JUMP = 0.2;
const [SLOWEST, HASTE] = [16, 4]; // it never drives slower than anyone else, and that limit grows with the distance
const [AHEAD, BEHIND] = [46, 10]; // where vehicles come and go
const TILE = 3.5; // meters

export const kilometers = (tiles) => (tiles * TILE) / 1000;
export const kmh = (speed) => speed * TILE * 3.6;

const { min, max, abs, trunc } = Math;
const limited = (value) => min(1, max(-1, value));
const crowd = (s) => min(1, s / 4000);

export class Highway {
  constructor(seed = 1 + trunc(Math.random() * 2147483645), first = 0) {
    this.car = { x: 0.5, y: 0, s: first, aside: 0, up: 0, ahead: SLOWEST, fuel: 1, rest: 0 };
    this.traffic = Array.from({ length: VEHICLES }, () => ({ x: 0, s: 0, speed: 0, long: 0, tall: 0, to: 0, wanted: 0, used: false }));
    this.random = seed;
    this.next = first + 16;
    this.passed = 0;
    this.crashed = false;
    for (let n = 0; n < 5; n++) this.chance();
    this.fill();
  }

  chance() {
    this.random = (this.random * 48271) % 2147483647;
    return this.random / 2147483647;
  }

  // New vehicles far ahead, in rows. Now and then a row takes all the lanes: there is no way around that one.
  fill() {
    const { car, traffic } = this;
    while (this.next < car.s + AHEAD) {
      const busy = crowd(this.next);
      const wall = this.chance() < 0.05 + 0.1 * busy;
      const many = wall ? 4 : 1 + trunc(this.chance() * (2 + 0.99 * busy));
      const first = trunc(this.chance() * LANES);
      const together = 7 + 2 * this.chance();
      for (let n = 0; n < many; n++) {
        const lane = (first + n * (many > 2 ? 1 : 1 + trunc(this.chance() * 2))) % LANES;
        const heavy = this.chance() < (wall ? 0.12 : 0.25);
        const speed = wall ? together : heavy ? 6 + this.chance() : 6.5 + 4 * this.chance();
        const s = this.next + (wall ? 0 : 2 * this.chance());
        const long = heavy ? TRUCK_LONG : LONG;
        const free = traffic.find(({ used }) => !used);
        const x = lane - 1.5;
        if (!free || traffic.some((t) => t.used && abs(t.to - x) < 0.9 && abs(t.s - s) < (long + t.long) / 2 + 0.8)) continue;
        Object.assign(free, { x, to: x, s, speed, wanted: speed, long, tall: heavy ? TRUCK_TALL : TALL, used: true });
      }
      this.next += (13 - 5 * busy) * (0.7 + 0.6 * this.chance());
    }
  }

  // The other drivers: they keep their distance, and sometimes change lanes.
  flow() {
    const { car, traffic } = this;
    for (const t of traffic) {
      if (!t.used) continue;
      let { wanted } = t;
      const follow = (x, to, s, speed, long) => {
        if (s <= t.s || (abs(x - t.x) >= 0.8 && abs(to - t.to) >= 0.5)) return;
        const gap = s - t.s - (long + t.long) / 2;
        if (gap < 2.5) wanted = min(wanted, speed * (gap < 1 ? 0.8 : 1));
      };
      for (const o of traffic) if (o !== t && o.used) follow(o.x, o.to, o.s, o.speed, o.long);
      if (car.y <= 0.05) follow(car.x, car.x, car.s, car.ahead, LONG);
      t.speed += min(2 * DT, max(-12 * DT, wanted - t.speed));
      if (t.to === t.x) {
        if (t.long === LONG && this.chance() < 0.004 + 0.004 * crowd(car.s) && t.s > car.s) {
          const to = t.x + (this.chance() < 0.5 ? 1 : -1);
          const free = abs(to) < 2 && !(abs(to - car.x) < 1 && t.s - car.s < 5)
            && !traffic.some((o) => o !== t && o.used && (abs(o.x - to) < 0.8 || abs(o.to - to) < 0.8) && abs(o.s - t.s) < (o.long + t.long) / 2 + 1.5);
          if (free) t.to = to;
        }
      } else {
        const step = 0.8 * DT;
        t.x = abs(t.to - t.x) <= step ? t.to : t.x + (t.to > t.x ? step : -step);
      }
    }
    for (const t of traffic) {
      if (!t.used) continue;
      const behind = t.s < car.s;
      t.s += t.speed * DT;
      if (behind && t.s < car.s - BEHIND) t.used = false;
    }
  }

  step([steer, gas, jump, below, behind, sides, front]) {
    const { car, traffic } = this;
    let grounded = car.y <= 0 && car.up <= 0;
    const slowest = SLOWEST + HASTE * crowd(car.s);
    const works = car.fuel > 0;
    [below, behind, front] = [below, behind, front].map((value) => (works ? max(0, limited(value)) : 0));
    sides = works ? limited(sides) : 0;
    const limit = ((grounded ? TIRES : FLAPS) + KICK * abs(sides)) * DT;
    car.aside += min(limit, max(-limit, ASIDE * limited(steer) + DODGE * sides - car.aside));
    let used = FUEL_SIDE * abs(sides) + FUEL_PUSH * behind + FUEL_STOP * front;
    if (grounded) {
      const push = limited(gas);
      car.ahead += DT * (push > 0 ? ENGINE * push * (1 - car.ahead / TOP_SPEED) : BRAKE * push);
      car.rest = max(0, car.rest - DT);
      if (jump > 0 && car.rest <= 0 && car.fuel >= FUEL_JUMP) {
        car.up = JUMP;
        car.rest = AGAIN;
        car.fuel -= FUEL_JUMP;
        grounded = false;
      }
    } else car.ahead -= DT * 0.05 * car.ahead;
    if (!grounded) {
      car.up += (THRUST * below - GRAVITY) * DT;
      used += FUEL_FLY * below;
    }
    car.ahead += DT * (PUSH * behind * max(0, 1 - car.ahead / FASTEST) - STOP * front);
    car.fuel = min(1, max(0, car.fuel + ((grounded ? FUEL_BACK : 0) - used) * DT));
    car.ahead = max(slowest, car.ahead);
    const before = traffic.map((t) => t.used && t.s > car.s);
    car.x += car.aside * DT;
    car.y += car.up * DT;
    car.s += car.ahead * DT;
    if (car.y <= 0) car.y = car.up = 0;
    if (abs(car.x) > EDGE) { // it scrapes along the rail
      car.x = car.x > 0 ? EDGE : -EDGE;
      car.aside = 0;
      car.ahead = max(slowest, car.ahead - 6 * DT);
    }
    this.flow();
    traffic.forEach((t, n) => {
      if (!t.used) return;
      if (before[n] && t.s <= car.s) this.passed++;
      else if (!before[n] && t.s > car.s) this.passed--; // it has taken the lead back
      if (abs(t.x - car.x) < WIDE && abs(t.s - car.s) < (LONG + t.long) / 2 && car.y < t.tall) this.crashed = true;
    });
    this.fill();
  }
}

// What the car knows about itself.
export const feel = ({ car }) => [
  car.x / EDGE, car.aside / ASIDE, car.ahead / TOP_SPEED, car.y, car.up / JUMP, car.fuel,
  car.rest <= 0 && car.y <= 0 && car.fuel >= FUEL_JUMP ? 1 : 0,
];

// Two short sensors, left and right, for what the camera cannot see: 1 when a vehicle is right there.
export function beside({ car, traffic }) {
  const seen = [0, 0];
  for (const t of traffic) {
    const aside = t.x - car.x;
    if (t.used && abs(t.s - car.s) < (LONG + t.long) / 2 + 0.4 && abs(aside) >= WIDE && abs(aside) < 1.5 && car.y < t.tall) seen[aside < 0 ? 0 : 1] = 1;
  }
  return seen;
}
