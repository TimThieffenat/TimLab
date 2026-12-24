// How the bird flies in the room of the Sandbox page: the exact copy of
// workshop/games/aquarium.py, where the choices are explained. Numbers must stay in the same order as there:
// tests/aquarium.test.js compares both.
//   bird: [x, y, z, speed ahead, speed up, where it heads x, z, decisions before its next flap]
//   box: [x0, y0, z0, x1, y1, z1]
export const SIDE = 12;
export const SPOT = 0.6;
const REST = 5;
const D = 0.7071067811865476;
const AROUND = [[1, 0], [D, D], [0, 1], [-D, D], [-1, 0], [-D, -D], [0, -1], [D, -D]];
const [SIGHT, BIRD_STEP, BIRD_HALF, BIRD_TOP, GRAVITY, FLAP, SINK] = [3, 0.05, 0.28, 3.5, 6, 2.1, 1.6];
const { abs, max, min, sqrt } = Math;

function ray(boxes, x, z, dx, dz, half, low, high) {
  let close = SIGHT;
  for (const [at, way] of [[x, dx], [z, dz]]) {
    if (way > 1e-9) close = min(close, max(0, (SIDE - half - at) / way));
    else if (way < -1e-9) close = min(close, max(0, (half - at) / way));
  }
  for (const o of boxes) {
    if (o[4] <= low || o[1] >= high) continue;
    let [enter, leave] = [-1e9, 1e9];
    for (const [at, way, a, b] of [[x, dx, o[0] - half, o[3] + half], [z, dz, o[2] - half, o[5] + half]]) {
      if (abs(way) < 1e-9) {
        if (at > a && at < b) continue;
        [enter, leave] = [1, 0];
        break;
      }
      const [one, two] = [(a - at) / way, (b - at) / way];
      [enter, leave] = [max(enter, min(one, two)), min(leave, max(one, two))];
    }
    if (enter < leave && leave > 0) close = min(close, max(0, enter));
  }
  return close;
}

export const touches = (boxes, x, z, half, low, high) => x < half || z < half || x > SIDE - half || z > SIDE - half
  || boxes.some((o) => x + half > o[0] && x - half < o[3] && z + half > o[2] && z - half < o[5] && high > o[1] && low < o[4]);

const sense = (boxes, x, z, hx, hz, half, low, high) => AROUND.map(([a, c]) => 1 - ray(boxes, x, z, hx * a - hz * c, hz * a + hx * c, half, low, high) / SIGHT);

function toward(x, z, hx, hz, tx, tz) {
  const [dx, dz] = [tx - x, tz - z];
  const far = sqrt(dx * dx + dz * dz) + 1e-9;
  return [(dx * hx + dz * hz) / far, (dz * hx - dx * hz) / far, 1 - min(far, 6) / 6];
}

// u: the tangent of half the angle.
function turned(hx, hz, u) {
  const [c, s] = [(1 - u * u) / (1 + u * u), (2 * u) / (1 + u * u)];
  return [hx * c - hz * s, hz * c + hx * s];
}

export function birdLook([x, y, z, ahead, up, hx, hz, rest], boxes, spot) {
  let under = 0;
  for (const o of boxes) {
    if (o[4] <= y && x + BIRD_HALF > o[0] && x - BIRD_HALF < o[3] && z + BIRD_HALF > o[2] && z - BIRD_HALF < o[5]) under = max(under, o[4]);
  }
  return [
    ...toward(x, z, hx, hz, spot[0], spot[2]), max(-1, min(1, spot[1] - y)), ahead / 2, up / 2, rest / REST,
    1 - min(y - under, 2) / 2, 1 - min(BIRD_TOP - y, 2) / 2, ...sense(boxes, x, z, hx, hz, BIRD_HALF, y - 0.35, y + 0.35),
  ];
}

export function birdStep(b, [flap, turn, go]) {
  b[7] = max(0, b[7] - 1);
  b[4] = max(-SINK, b[4] - GRAVITY * BIRD_STEP);
  if (flap > 0 && b[7] === 0) {
    [b[4], b[7]] = [FLAP, REST];
    b[3] += 0.35 * (1 + go);
  }
  b[3] *= 0.93;
  [b[5], b[6]] = turned(b[5], b[6], 0.09 * max(-1, min(1, turn)));
  b[0] += b[5] * b[3] * BIRD_STEP;
  b[2] += b[6] * b[3] * BIRD_STEP;
  b[1] += b[4] * BIRD_STEP;
}

export const birdHits = (b, boxes) => b[1] < 0.3 || b[1] > BIRD_TOP || touches(boxes, b[0], b[2], BIRD_HALF, b[1] - 0.25, b[1] + 0.25);
