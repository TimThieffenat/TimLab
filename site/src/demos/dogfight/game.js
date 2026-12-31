// Dogfight rules: two fighter planes over mountains and lakes. An exact copy of workshop/games/dogfight.py: change one
// and you must change the other. No sine or cosine here, they differ between Python and JavaScript: a plane keeps its nose
// and its roof as two arrows, turned a little at each step.
//
// Meters, seconds, y up, north is -z. A plane is a row of numbers, see the names below. A step is 25 ms.
//   const game = new Dogfight(seed);
//   game.step([[pitch, roll, yaw, throttle, fire], [...]]);   each from -1 to 1; fire above 0 shoots
//   game.planes[n][X], game.over, game.winner (-1: nobody), game.why ('shot', 'crash', 'left', 'time')
//   game.observe(n)                                            what the network of plane n receives, see INPUTS
//   game.ground(x, z)                                          height of the land, 0 on a lake

export const STEP = 0.025;
export const [X, Y, Z, VX, VY, VZ, FX, FY, FZ, UX, UY, UZ, ROLLING, PITCHING, YAWING, THROTTLE, HEAT, HEALTH, OUT, JAMMED] = Array.from({ length: 20 }, (_, n) => n);

// The land: CELLS squares of CELL meters on each side, the fight happens within ZONE meters of its middle, below CEILING.
export const CELL = 125;
export const CELLS = 64;
export const LAND = CELL * CELLS;
export const ZONE = 2500;
export const CEILING = 3000;
const PEAK = 1100;
const SEA = 0.38; // share of the height range that lies under water

// The plane. Speeds in m/s, turns in radians per second, pushes in m/s2.
export const CRUISE = 130; // level flight, hands off, at this speed
export const FASTEST = 185; // level, full throttle
const GRAVITY = 9.81;
const THRUST = 14;
const DRAG = 6.67; // at cruise speed, wings level: half the thrust
const TURN_DRAG = 0.33; // more for each g squared: a hard turn costs speed
const LIFT_ANGLE = 0.0357; // nose this far above the path adds one g at cruise speed
export const STALL = 0.25; // beyond, the wings carry less and less
const MOST_G = 9;
const SIDE_GRIP = 40;
const AGILITY = [3, 0.8, 0.25]; // roll, pitch, yaw at full stick
const QUICK = [6, 4, 4]; // how fast each one answers the stick
const LIMITER = 0.3; // the share of the stall angle over which the plane itself eases the stick, to stay just short of it
const STEADY = [0, 1, 2]; // the nose comes back to the path, up and down then sideways
const GRIP_SPEED = 100; // below, the controls get soft
const ENGINE = 0.6; // throttle travel per second

// The gun: a round every 4 steps, straight ahead.
export const RANGE = 700;
const EVERY = 4;
const NEAR_MISS = 6; // meters around the target that count as a hit
const SCATTER = 0.006; // plus this per meter of distance
export const HEALTH_FULL = 16; // with 8 and a wider gun, two networks ended most duels on their first pass, in ten seconds
export const HEAT_FULL = 25; // rounds in a row before the gun jams until it has cooled
const COOLING = 0.1;
export const OUT_LIMIT = 200; // steps allowed outside the zone: 5 seconds
export const ROUND = 3600; // 90 seconds
const BELLY = 3;

const { sqrt, min, max, abs, floor } = Math;

// The same numbers in Python: a small generator that stays exact.
export function dice(seed) {
  let state = seed % 4294967296;
  return () => {
    state = (state * 69069 + 1) % 4294967296;
    return floor(state / 65536) / 65536;
  };
}

// Heights at the corners of the squares, a row after the other: three layers of hills, the wide ones high.
function landOf(seed) {
  const rng = dice(seed);
  const side = CELLS + 1;
  const heights = new Float64Array(side * side);
  for (const [wide, tall] of [[16, 1], [8, 0.42], [4, 0.16], [1, 0.03]]) {
    const knots = CELLS / wide + 1;
    const layer = Array.from({ length: knots * knots }, () => rng());
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const [a, b] = [floor(i / wide), floor(j / wide)];
        const [a1, b1] = [min(a + 1, knots - 1), min(b + 1, knots - 1)];
        let [s, t] = [i / wide - a, j / wide - b];
        s = s * s * (3 - 2 * s);
        t = t * t * (3 - 2 * t);
        const top = layer[b * knots + a] + (layer[b * knots + a1] - layer[b * knots + a]) * s;
        const low = layer[b1 * knots + a] + (layer[b1 * knots + a1] - layer[b1 * knots + a]) * s;
        heights[j * side + i] += tall * (top + (low - top) * t);
      }
    }
  }
  for (let n = 0; n < heights.length; n++) {
    const high = max(0, (heights[n] / 1.61 - SEA) / (1 - SEA));
    heights[n] = high * sqrt(high) * PEAK * 1.5;
  }
  return heights;
}

export function groundOf(heights, x, z) {
  const side = CELLS + 1;
  const i = min(max(x / CELL + CELLS / 2, 0), CELLS - 0.001);
  const j = min(max(z / CELL + CELLS / 2, 0), CELLS - 0.001);
  const [a, b] = [floor(i), floor(j)];
  const [s, t] = [i - a, j - b];
  const top = heights[b * side + a] + (heights[b * side + a + 1] - heights[b * side + a]) * s;
  const low = heights[(b + 1) * side + a] + (heights[(b + 1) * side + a + 1] - heights[(b + 1) * side + a]) * s;
  return top + (low - top) * t;
}

// The two planes fly toward each other, not at the same height, and too far aside to shoot on the first pass.
export function startOf(seed) {
  const rng = dice(seed + 7919);
  return [0, 1].map((n) => {
    const side = n === 0 ? 1 : -1;
    const plane = new Float64Array(20);
    plane[X] = side * (500 + rng() * 400);
    plane[Y] = 1700 + rng() * 600;
    plane[Z] = side * (1500 + rng() * 300);
    plane[VZ] = -side * CRUISE;
    plane[FZ] = -side;
    plane[UY] = 1;
    plane[THROTTLE] = 0.5;
    plane[HEALTH] = HEALTH_FULL;
    return plane;
  });
}

// Moves one plane by one step. controls: pitch, roll, yaw, throttle, from -1 to 1.
export function fly(p, controls) {
  const rx = p[FY] * p[UZ] - p[FZ] * p[UY]; // the right wing
  const ry = p[FZ] * p[UX] - p[FX] * p[UZ];
  const rz = p[FX] * p[UY] - p[FY] * p[UX];
  const speed = sqrt(p[VX] * p[VX] + p[VY] * p[VY] + p[VZ] * p[VZ]);
  const [wx, wy, wz] = [p[VX] / speed, p[VY] / speed, p[VZ] / speed]; // the way it goes
  const rise = -(wx * p[UX] + wy * p[UY] + wz * p[UZ]); // nose above the path
  const slip = wx * rx + wy * ry + wz * rz; // path to the right of the nose
  const air = (speed / CRUISE) * (speed / CRUISE);
  const grip = min(1, speed / GRIP_SPEED);

  p[THROTTLE] = min(max(p[THROTTLE] + min(max((controls[3] + 1) / 2 - p[THROTTLE], -ENGINE * STEP), ENGINE * STEP), 0), 1);

  // The wings push across the path, toward the roof. Past the stall they let go.
  let carried = 1 + rise / LIFT_ANGLE;
  const most = 1 + STALL / LIFT_ANGLE;
  if (abs(rise) > STALL) carried = (rise > 0 ? most : 2 - most) * max(0.3, 1 - (abs(rise) - STALL) / STALL);
  const lift = min(max(air * carried, -MOST_G / 2), MOST_G) * GRAVITY;
  const used = lift / GRAVITY / air;
  let [lx, ly, lz] = [p[UX] + rise * wx, p[UY] + rise * wy, p[UZ] + rise * wz];
  const long = sqrt(lx * lx + ly * ly + lz * lz);
  [lx, ly, lz] = [lx / long, ly / long, lz / long];
  const drag = air * (DRAG + TURN_DRAG * used * used + (abs(rise) > STALL ? 40 * (abs(rise) - STALL) : 0));
  const push = THRUST * p[THROTTLE];
  const aside = -SIDE_GRIP * air * slip;
  p[VX] += (p[FX] * push - wx * drag + lx * lift + rx * aside) * STEP;
  p[VY] += (p[FY] * push - wy * drag + ly * lift + ry * aside - GRAVITY) * STEP;
  p[VZ] += (p[FZ] * push - wz * drag + lz * lift + rz * aside) * STEP;
  p[X] += p[VX] * STEP;
  p[Y] += p[VY] * STEP;
  p[Z] += p[VZ] * STEP;

  // The stick asks for a turn rate, the air brings the nose back to the path.
  p[ROLLING] += QUICK[0] * (controls[1] * AGILITY[0] * grip - p[ROLLING]) * STEP;
  const eased = min(max((STALL - (controls[0] > 0 ? rise : -rise)) / (LIMITER * STALL), 0), 1);
  p[PITCHING] += QUICK[1] * (controls[0] * AGILITY[1] * grip * eased - STEADY[1] * rise * air - p[PITCHING]) * STEP;
  p[YAWING] += QUICK[2] * (controls[2] * AGILITY[2] * grip + STEADY[2] * slip * air - p[YAWING]) * STEP;
  const [roll, pitch, yaw] = [p[ROLLING] * STEP, p[PITCHING] * STEP, p[YAWING] * STEP];
  let [fx, fy, fz] = [p[FX] + p[UX] * pitch + rx * yaw, p[FY] + p[UY] * pitch + ry * yaw, p[FZ] + p[UZ] * pitch + rz * yaw];
  let [ux, uy, uz] = [p[UX] - p[FX] * pitch + rx * roll, p[UY] - p[FY] * pitch + ry * roll, p[UZ] - p[FZ] * pitch + rz * roll];
  let size = sqrt(fx * fx + fy * fy + fz * fz);
  [fx, fy, fz] = [fx / size, fy / size, fz / size];
  const lean = ux * fx + uy * fy + uz * fz;
  [ux, uy, uz] = [ux - lean * fx, uy - lean * fy, uz - lean * fz];
  size = sqrt(ux * ux + uy * uy + uz * uz);
  [p[FX], p[FY], p[FZ], p[UX], p[UY], p[UZ]] = [fx, fy, fz, ux / size, uy / size, uz / size];
}

// The g that the pilot feels, for the instruments. Not used by the rules.
export function load(p) {
  const speed = sqrt(p[VX] * p[VX] + p[VY] * p[VY] + p[VZ] * p[VZ]);
  const rise = -(p[VX] * p[UX] + p[VY] * p[UY] + p[VZ] * p[UZ]) / speed;
  const air = (speed / CRUISE) * (speed / CRUISE);
  const most = 1 + STALL / LIFT_ANGLE;
  const carried = abs(rise) > STALL ? (rise > 0 ? most : 2 - most) * max(0.3, 1 - (abs(rise) - STALL) / STALL) : 1 + rise / LIFT_ANGLE;
  return min(max(air * carried, -MOST_G / 2), MOST_G);
}

// Whether a round fired by `p` now touches `other`.
export function aimed(p, other) {
  const [dx, dy, dz] = [other[X] - p[X], other[Y] - p[Y], other[Z] - p[Z]];
  const ahead = dx * p[FX] + dy * p[FY] + dz * p[FZ];
  const far = dx * dx + dy * dy + dz * dz;
  const wide = NEAR_MISS + SCATTER * ahead;
  return ahead > 0 && far < RANGE * RANGE && far - ahead * ahead < wide * wide;
}

export const INPUTS = [
  'Height above ground', 'Climbing', 'Nose up', 'Banked right', 'Roof up', 'Speed', 'Nose above path', 'Throttle',
  'Ground ahead in 2 s', 'Ground ahead in 5 s', 'Zone edge', 'Zone center ahead', 'Zone center right', 'Gun heat', 'Own health',
  'Rival ahead', 'Rival right', 'Rival above', 'Rival distance', 'Rival closing', 'Rival nose ahead', 'Rival nose right', 'Rival nose above', 'Rival health',
];
export const OUTPUTS = ['Pitch', 'Roll', 'Yaw', 'Throttle', 'Fire'];

const squash = (value) => value / (1 + abs(value)); // any number to -1..1, without tanh

function observeOf(heights, p, other) {
  const rx = p[FY] * p[UZ] - p[FZ] * p[UY];
  const ry = p[FZ] * p[UX] - p[FX] * p[UZ];
  const rz = p[FX] * p[UY] - p[FY] * p[UX];
  const speed = sqrt(p[VX] * p[VX] + p[VY] * p[VY] + p[VZ] * p[VZ]);
  const own = (x, y, z) => [x * p[FX] + y * p[FY] + z * p[FZ], x * rx + y * ry + z * rz, x * p[UX] + y * p[UY] + z * p[UZ]];
  const clear = (seconds) => squash((p[Y] + p[VY] * seconds - groundOf(heights, p[X] + p[VX] * seconds, p[Z] + p[VZ] * seconds)) / 300) * 2 - 1;
  const edge = min(ZONE - abs(p[X]), ZONE - abs(p[Z]), CEILING - p[Y]);
  const middle = sqrt(p[X] * p[X] + p[Z] * p[Z]) + 1;
  const center = own(-p[X] / middle, 0, -p[Z] / middle);
  const [dx, dy, dz] = [other[X] - p[X], other[Y] - p[Y], other[Z] - p[Z]];
  const far = sqrt(dx * dx + dy * dy + dz * dz) + 1;
  const where = own(dx / far, dy / far, dz / far);
  const closing = -((other[VX] - p[VX]) * dx + (other[VY] - p[VY]) * dy + (other[VZ] - p[VZ]) * dz) / far;
  return [
    squash((p[Y] - groundOf(heights, p[X], p[Z])) / 500) * 2 - 1, p[VY] / speed, p[FY], ry, p[UY], speed / CRUISE - 1,
    -(p[VX] * p[UX] + p[VY] * p[UY] + p[VZ] * p[UZ]) / speed / STALL, p[THROTTLE] * 2 - 1,
    clear(2), clear(5), squash(edge / 500), center[0], center[1], p[JAMMED] ? 1 : p[HEAT] / HEAT_FULL, p[HEALTH] / HEALTH_FULL,
    ...where, squash(far / RANGE) * 2 - 1, closing / CRUISE, ...own(other[FX], other[FY], other[FZ]), other[HEALTH] / HEALTH_FULL,
  ];
}

export class Dogfight {
  constructor(seed = 1) {
    this.seed = seed;
    this.heights = landOf(seed);
    this.planes = startOf(seed);
    this.steps = 0;
    this.over = false;
    this.winner = -1;
    this.why = '';
    this.fired = [false, false]; // at the last step: a round left the gun
    this.hit = [false, false]; // and it touched the other plane
  }

  ground(x, z) {
    return groundOf(this.heights, x, z);
  }

  observe(n) {
    return observeOf(this.heights, this.planes[n], this.planes[1 - n]);
  }

  step(controls) {
    if (this.over) return;
    const { planes } = this;
    planes.forEach((p, n) => fly(p, controls[n]));
    const lost = [false, false];
    let why = '';
    planes.forEach((p, n) => {
      p[OUT] = abs(p[X]) > ZONE || abs(p[Z]) > ZONE || p[Y] > CEILING ? p[OUT] + 1 : 0;
      if (p[OUT] > OUT_LIMIT) [lost[n], why] = [true, 'left'];
      if (p[Y] < this.ground(p[X], p[Z]) + BELLY) [lost[n], why] = [true, 'crash'];
    });
    planes.forEach((p, n) => {
      const firing = controls[n][4] > 0 && !p[JAMMED];
      this.fired[n] = firing && this.steps % EVERY === 0;
      this.hit[n] = this.fired[n] && aimed(p, planes[1 - n]);
      if (this.fired[n]) p[HEAT] += 1;
      if (!firing) p[HEAT] = max(0, p[HEAT] - COOLING);
      if (p[HEAT] >= HEAT_FULL) p[JAMMED] = 1;
      else if (p[HEAT] === 0) p[JAMMED] = 0;
    });
    planes.forEach((p, n) => {
      if (this.hit[1 - n]) p[HEALTH] -= 1;
      if (p[HEALTH] <= 0) [lost[n], why] = [true, why || 'shot'];
    });
    this.steps++;
    if (lost[0] || lost[1]) {
      this.over = true;
      this.winner = lost[0] && lost[1] ? -1 : lost[0] ? 1 : 0;
      this.why = why;
    } else if (this.steps >= ROUND) {
      this.over = true;
      this.winner = planes[0][HEALTH] === planes[1][HEALTH] ? -1 : planes[0][HEALTH] > planes[1][HEALTH] ? 0 : 1;
      this.why = 'time';
    }
  }
}
export const DECIDE = 4; // steps between two decisions of a network: ten per second
