// The physics of the sliding blocks, shared by all their games: the exact copy of workshop/games/blocks.py, where the
// choices are explained. Numbers must stay in the same order as there: tests/blocks.test.js compares both.
//   slider: [x, y, z, speed x, y, z, on the floor, loose block it carries or -1,
//            and with hands, where it holds this block: x, y, z from the slider]     box: [x0, y0, z0, x1, y1, z1]
//   world:  { sliders, boxes, fixed, falling }     action: [push x, push z, jump, hold, and with hands x, z, y]
export const STEP_MS = 50; // one decision
export const [HALF, TALL, LOOSE] = [0.3, 0.6, 0.8];
const STEPS = 3;
const H = 1 / 60;
const [PUSH, AIR_PUSH, TOP_SPEED] = [12, 4, 6];
const [GRAVITY, JUMP] = [20, 6];
const LOADED = 0.6;
const REACH = 0.4;
export const [ARM, HAND] = [0.8, 4];
const EPS = 1e-6;
export const FAR = 5;
const D = 0.7071067811865476;
const AROUND = [[1, 0], [D, D], [0, 1], [-D, D], [-1, 0], [-D, -D], [0, -1], [D, -D]];
const { abs, max, min, sqrt } = Math;
const [A, B] = [0.9238795325112867, 0.3826834323650898];
export const FINE = [[1, 0], [A, B], [D, D], [B, A], [0, 1], [-B, A], [-D, D], [-A, B], [-1, 0], [-A, -B], [-D, -D], [-B, -A], [0, -1], [B, -A], [D, -D], [A, -B]];
const clip = (value) => max(-2, min(2, value));

const free = (boxes, skip, x0, y0, z0, x1, y1, z1) => !boxes.some((o, b) => b !== skip
  && x1 > o[0] + EPS && x0 < o[3] - EPS && y1 > o[1] + EPS && y0 < o[4] - EPS && z1 > o[2] + EPS && z0 < o[5] - EPS);

export function slide(s, boxes, skip, axis, by) {
  let stopped = false;
  for (let part = 0; part < (s[7] >= 0 ? 2 : 1); part++) {
    const [half, tall] = part ? [LOOSE / 2, LOOSE] : [HALF, TALL];
    const [x, low, z] = part ? [s[0] + (s[8] ?? 0), s[9] ?? TALL, s[2] + (s[10] ?? 0)] : [s[0], 0, s[2]];
    const before = [x - half, s[1] + low, z - half];
    const after = [x + half, s[1] + low + tall, z + half];
    boxes.forEach((o, b) => {
      if (b === skip || [0, 1, 2].some((other) => other !== axis && !(after[other] > o[other] + EPS && before[other] < o[other + 3] - EPS))) return;
      if (by > 0 && after[axis] <= o[axis] + EPS && after[axis] + by > o[axis]) [by, stopped] = [max(0, o[axis] - after[axis]), true];
      else if (by < 0 && before[axis] >= o[axis + 3] - EPS && before[axis] + by < o[axis + 3]) [by, stopped] = [min(0, o[axis + 3] - before[axis]), true];
    });
  }
  s[axis] += by;
  return stopped;
}

function carry(s, boxes, held) {
  const [x, y, low, z] = [s[0] + (s[8] ?? 0), s[1], s[9] ?? TALL, s[2] + (s[10] ?? 0)];
  boxes[held].splice(0, 6, x - LOOSE / 2, y + low, z - LOOSE / 2, x + LOOSE / 2, y + low + LOOSE, z + LOOSE / 2);
}

function moveHands(s, boxes, held, action) {
  const wide = ARM / max(1, sqrt(action[4] * action[4] + action[5] * action[5]));
  const wanted = [action[4] * wide, TALL + TALL * max(-1, min(0, action[6])), action[5] * wide];
  const o = boxes[held];
  const around = [...boxes, [s[0] - HALF, s[1], s[2] - HALF, s[0] + HALF, s[1] + TALL, s[2] + HALF]];
  for (const axis of [0, 1, 2]) {
    let by = max(-HAND * H, min(HAND * H, wanted[axis] - s[8 + axis]));
    around.forEach((p, b) => {
      if (b === held || [0, 1, 2].some((other) => other !== axis && !(o[other + 3] > p[other] + EPS && o[other] < p[other + 3] - EPS))) return;
      if (by > 0 && o[axis + 3] <= p[axis] + EPS && o[axis + 3] + by > p[axis]) by = max(0, p[axis] - o[axis + 3]);
      else if (by < 0 && o[axis] >= p[axis + 3] - EPS && o[axis] + by < p[axis + 3]) by = min(0, p[axis + 3] - o[axis]);
    });
    s[8 + axis] += by;
    carry(s, boxes, held);
  }
}

function nearest(s, { boxes, fixed, falling }) {
  let [best, close] = [-1, 1e9];
  for (let b = fixed; b < boxes.length; b++) {
    if (falling[b - fixed] < 0) continue;
    const o = boxes[b];
    const gx = max(0, o[0] - s[0] - HALF, s[0] - HALF - o[3]);
    const gz = max(0, o[2] - s[2] - HALF, s[2] - HALF - o[5]);
    const gap = sqrt(gx * gx + gz * gz) + abs(o[1] - s[1]);
    if (gap < close) [best, close] = [b, gap];
  }
  return [best, close];
}

function hands(s, world, action) {
  const { boxes, fixed, falling } = world;
  const held = s[7];
  const half = LOOSE / 2;
  if (held < 0 && action[3] > 0 && s[6] > 0) {
    const [b, gap] = nearest(s, world);
    if (b < 0 || gap > REACH || falling[b - fixed] > 0) return;
    const o = boxes[b];
    if (!free(boxes, b, o[0], o[4], o[2], o[3], o[4] + 0.1, o[5])) return;
    if (!free(boxes, b, s[0] - half, s[1] + TALL, s[2] - half, s[0] + half, s[1] + TALL + LOOSE, s[2] + half)) return;
    [s[7], falling[b - fixed]] = [b, -1];
    if (s.length > 8) s.splice(8, 3, 0, TALL, 0);
    carry(s, boxes, b);
  } else if (held >= 0 && action[3] <= 0) {
    if (s.length > 8 && max(abs(s[8]), abs(s[10])) >= HALF + half - EPS) {
      [s[7], falling[held - fixed]] = [-1, 0];
      return;
    }
    let [x, z] = [s[0], s[2]];
    const away = HALF + half + 0.02;
    const [px, pz] = action[0] === 0 && action[1] === 0 ? [s[3], s[5]] : action;
    if (abs(px) >= abs(pz)) x += px >= 0 ? away : -away;
    else z += pz >= 0 ? away : -away;
    const [low, high] = [s[1] + TALL, s[1] + TALL + LOOSE];
    if (!free(boxes, held, x - half, low, z - half, x + half, high, z + half)) return;
    boxes[held].splice(0, 6, x - half, low, z - half, x + half, high, z + half);
    [s[7], falling[held - fixed]] = [-1, 0];
  }
}

// One decision of every slider.
export function advance(world, actions) {
  const { sliders, boxes, fixed, falling } = world;
  sliders.forEach((s, n) => hands(s, world, actions[n]));
  for (let step = 0; step < STEPS; step++) {
    sliders.forEach((s, n) => {
      const [px, pz, jump] = actions[n];
      const held = s[7];
      const push = (((s[6] > 0 ? PUSH : AIR_PUSH) * (held >= 0 ? LOADED : 1)) / max(1, sqrt(px * px + pz * pz))) * H;
      s[3] += px * push;
      s[5] += pz * push;
      const speed = sqrt(s[3] * s[3] + s[5] * s[5]);
      if (speed > TOP_SPEED) {
        s[3] *= TOP_SPEED / speed;
        s[5] *= TOP_SPEED / speed;
      }
      if (s[6] > 0 && jump > 0) s[4] = JUMP;
      if (slide(s, boxes, held, 0, s[3] * H)) s[3] = 0;
      if (slide(s, boxes, held, 2, s[5] * H)) s[5] = 0;
      const fall = s[4] * H - (GRAVITY * H * H) / 2;
      s[4] -= GRAVITY * H;
      s[6] = 0;
      if (slide(s, boxes, held, 1, fall)) {
        s[6] = fall < 0 ? 1 : 0;
        s[4] = 0;
      }
      if (held >= 0) carry(s, boxes, held);
      if (held >= 0 && s.length > 8) moveHands(s, boxes, held, actions[n]);
    });
    for (let b = fixed; b < boxes.length; b++) {
      if (falling[b - fixed] < 0) continue;
      const o = boxes[b];
      falling[b - fixed] += GRAVITY * H;
      let low = o[1] - falling[b - fixed] * H;
      boxes.forEach((p, f) => {
        if (f !== b && o[3] > p[0] + EPS && o[0] < p[3] - EPS && o[5] > p[2] + EPS && o[2] < p[5] - EPS && o[1] >= p[4] - EPS && low <= p[4]) {
          [low, falling[b - fixed]] = [p[4], 0];
        }
      });
      [o[1], o[4]] = [low, low + LOOSE];
    }
  }
}

function cross(o, x, z, dx, dz) {
  let [enter, leave] = [-1e9, 1e9];
  for (const [at, way, low, high] of [[x, dx, o[0] - HALF, o[3] + HALF], [z, dz, o[2] - HALF, o[5] + HALF]]) {
    if (abs(way) < 1e-9) {
      if (at <= low + EPS || at >= high - EPS) return [0, 0];
      continue;
    }
    const [a, b] = [(low - at) / way, (high - at) / way];
    [enter, leave] = [max(enter, min(a, b)), min(leave, max(a, b))];
  }
  return enter >= leave - EPS || leave <= EPS ? [0, 0] : [max(0, enter), leave];
}

// What the AI sees, from slider n and in the direction of its target. target: [x, y, z, speed x, speed z], after: [x, z].
// Returns { seen, dx, dz }.
export function look(world, n, target, after) {
  const { sliders, boxes } = world;
  const s = sliders[n];
  let [dx, dz] = [target[0] - s[0], target[2] - s[2]];
  let far = sqrt(dx * dx + dz * dz);
  [dx, dz] = far > 1e-6 ? [dx / far, dz / far] : [1, 0];
  const held = s[7];
  const [ex, ez] = [after[0] - target[0], after[1] - target[2]];
  const size = sqrt(ex * ex + ez * ez) + 1e-9;
  const seen = [
    (s[3] * dx + s[5] * dz) / 6, (s[5] * dx - s[3] * dz) / 6, s[4] / 6, s[6], held >= 0 ? 1 : 0,
    min(far, 6) / 3, clip(target[1] - s[1]), (target[3] * dx + target[4] * dz) / 6, (target[4] * dx - target[3] * dz) / 6,
    (ex * dx + ez * dz) / size, (ez * dx - ex * dz) / size, 0, 0,
  ];
  let under = -1;
  boxes.forEach((o, b) => {
    if (b !== held && s[0] + HALF > o[0] + EPS && s[0] - HALF < o[3] - EPS && s[2] + HALF > o[2] + EPS && s[2] - HALF < o[5] - EPS) {
      if (o[4] <= s[1] + EPS && (under < 0 || o[4] > boxes[under][4])) under = b;
    }
  });
  let close = FAR;
  boxes.forEach((o, b) => {
    if (b === held || b === under || o[4] > s[1] + 1 || o[4] < s[1] - 3) return;
    const [enter, leave] = cross(o, s[0], s[2], dx, dz);
    if (leave > 0 && enter < close) [close, seen[11], seen[12]] = [enter, 1 - enter / FAR, clip(o[4] - s[1])];
  });
  for (const [a, c] of AROUND) {
    const [rx, rz] = [dx * a - dz * c, dz * a + dx * c];
    let high = 0;
    close = FAR;
    boxes.forEach((o, b) => {
      if (b === held || o[4] <= s[1] + 0.05 || o[1] >= s[1] + TALL) return;
      const [enter, leave] = cross(o, s[0], s[2], rx, rz);
      if (leave > 0 && enter < close) [close, high] = [enter, o[4] - s[1]];
    });
    seen.push(1 - close / FAR, min(high, 2) / 2, under >= 0 ? 1 - min(FAR, cross(boxes[under], s[0], s[2], rx, rz)[1]) / FAR : 1);
  }
  const b = held >= 0 ? -1 : nearest(s, world)[0];
  if (b < 0) seen.push(0, 0, 0, 0, 0);
  else {
    const o = boxes[b];
    const [bx, bz] = [(o[0] + o[3]) / 2 - s[0], (o[2] + o[5]) / 2 - s[2]];
    far = sqrt(bx * bx + bz * bz) + 1e-9;
    seen.push((bx * dx + bz * dz) / far, (bz * dx - bx * dz) / far, 1 - min(far, FAR) / FAR, clip(o[1] - s[1]), 1);
  }
  if (s.length > 8) {
    const [hx, hz] = held >= 0 ? [s[8] / ARM, s[10] / ARM] : [0, 0];
    seen.push(hx * dx + hz * dz, hz * dx - hx * dz, held >= 0 ? s[9] / TALL - 1 : 0);
  }
  return { seen, dx, dz };
}

// In 16 directions, from dx, dz that look() returned: the next box that a jump can reach, and its height.
export function landings({ sliders, boxes }, n, dx, dz) {
  const s = sliders[n];
  return FINE.flatMap(([a, c]) => {
    const [rx, rz] = [dx * a - dz * c, dz * a + dx * c];
    let [close, near, high] = [FAR, 0, 0];
    boxes.forEach((o, b) => {
      if (b === s[7] || o[4] > s[1] + 1 || o[4] < s[1] - 3) return;
      const [enter, leave] = cross(o, s[0], s[2], rx, rz);
      // enter is 0 for what is right below
      if (enter > 0 && leave > 0 && enter < close) [close, near, high] = [enter, 1 - enter / FAR, clip(o[4] - s[1])];
    });
    return [near, high];
  });
}

// The outputs of a network (push toward the target, push to its right, jump, hold) as an action.
// With hands, three more: where to hold the block, toward the target, to its right, and up.
export const aim = (out, dx, dz) => [
  out[0] * dx - out[1] * dz, out[0] * dz + out[1] * dx, out[2], out[3],
  ...(out.length > 4 ? [out[4] * dx - out[5] * dz, out[4] * dz + out[5] * dx, out[6]] : []),
];
