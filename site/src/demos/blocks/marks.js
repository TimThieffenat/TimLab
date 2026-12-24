// Where each input and output of the network is, for the three games of blocks. Numbers are read back from what the network
// sees, in the order of look() and landings() in physics.js.
//   at: the block as it is drawn. from: where it was when it looked around. way: [dx, dz] toward its target
//   landings: the first input of landings()
import { FAR, FINE, HALF, LOOSE, TALL } from './physics.js';

const HELD = 42; // the first input about the hands, for those that have some
const ARM = 0.8; // as in physics.js

export function marks({ output, index, seen, value }, { at, from, way: [dx, dz], target, landings = HELD, extra }) {
  const up = TALL / 2;
  const start = [at[0], at[1] + up, at[2]];
  const eye = [from[0], from[1] + up, from[2]];
  const toward = ([a, c]) => [dx * a - dz * c, dz * a + dx * c];
  const move = ([x, y, z], [a, c], far, rise = 0) => {
    const [wx, wz] = toward([a, c]);
    return [x + wx * far, y + rise, z + wz * far];
  };
  const [AHEAD, RIGHT] = [[1, 0], [0, 1]];
  const arrow = (place, side, far, rise) => [{ line: [place, move(place, side, far, rise)], arrow: true }];
  // Lasers stop at the side of what they found: distances are between the middle of the block and where it would touch.
  const side = (ray) => HALF / Math.max(...toward(ray).map(Math.abs));
  const laser = (ray, near, rise = 0) => {
    const end = near ? move(eye, ray, (1 - near) * FAR + side(ray)) : move(eye, ray, FAR);
    return [{ line: near && rise ? [start, end, [end[0], end[1] + rise, end[2]]] : [start, end], dot: near > 0, lost: !near }];
  };
  const landing = (ray, near, rise) => {
    if (!near) return laser(ray, 0);
    const end = move(from, ray, (1 - near) * FAR + side(ray), rise);
    return [{ line: [start, end], dot: true }];
  };
  const target3 = [target[0], target[1] + 0.1, target[2]];

  if (output) {
    return [
      () => arrow(start, AHEAD, 1.6 * value), () => arrow(start, RIGHT, 1.6 * value), () => arrow(start, AHEAD, 0, 1.6 * Math.max(0, value)),
      () => [{ ring: start, size: 0.65, lost: value <= 0 }],
      () => arrow([at[0], at[1] + TALL, at[2]], AHEAD, 1.6 * value), () => arrow([at[0], at[1] + TALL, at[2]], RIGHT, 1.6 * value),
      () => arrow([at[0], at[1] + TALL, at[2]], AHEAD, 0, value),
    ][index]();
  }
  if (index < 13) {
    return [
      () => arrow(start, AHEAD, 2.5 * value), () => arrow(start, RIGHT, 2.5 * value), () => arrow(start, AHEAD, 0, 2.5 * value),
      () => [{ ring: at, size: 0.45, lost: !value }],
      () => [{ ring: [at[0], at[1] + (value ? TALL + LOOSE / 2 : up), at[2]], size: 0.6, lost: !value }],
      () => [{ line: [start, target3], dot: true }],
      () => [{ line: [[target[0], at[1], target[2]], target3], dot: true }],
      () => arrow(target3, AHEAD, 2.5 * value), () => arrow(target3, RIGHT, 2.5 * value),
      () => arrow(target3, AHEAD, 1.5 * value), () => arrow(target3, RIGHT, 1.5 * value),
      () => landing(AHEAD, seen[11], seen[12]), () => landing(AHEAD, seen[11], seen[12]),
    ][index]();
  }
  if (index < 37) {
    const ray = FINE[2 * Math.floor((index - 13) / 3)];
    const [near, high, edge] = seen.slice(index - ((index - 13) % 3)).slice(0, 3);
    const kind = (index - 13) % 3;
    if (kind < 2) return laser(ray, near, kind ? 2 * high : 0);
    const end = move(from, ray, edge ? Math.max(0, (1 - edge) * FAR - side(ray)) : FAR, 0.05);
    return [{ line: [[at[0], at[1] + 0.05, at[2]], end], dot: edge > 0, lost: !edge }];
  }
  // Something it knows by its direction, how close it is and its height.
  const thing = (a, c, far, high) => [{ line: [start, move(eye, [a, c], far, high)], dot: true }];
  if (index < 42) return seen[41] ? thing(seen[37], seen[38], (1 - seen[39]) * FAR, seen[40]) : [{ ring: start, size: 0.6, lost: true }];
  if (index >= landings && index < landings + 32) {
    const n = (index - landings) >> 1;
    return landing(FINE[n], ...seen.slice(landings + 2 * n, landings + 2 * n + 2));
  }
  if (index < HELD + 3) {
    if (!seen[4]) return [{ ring: start, size: 0.6, lost: true }];
    const held = move([at[0], at[1] + TALL * (1 + seen[HELD + 2]) + LOOSE / 2, at[2]], [seen[HELD], seen[HELD + 1]], ARM);
    return [{ line: [start, held], dot: true }, { ring: held, size: 0.6 }];
  }
  return extra(thing);
}

// One choice of the head of Mover, in the order of weigh() in mover/game.js.
export function choiceMarks({ output, index }, { at, errand, button, cargo, gray }) {
  const lift = ([x, y, z]) => [x, y + 0.3, z];
  const [me, spot, goal, green] = [at, errand.slice(2), button, cargo].map(lift);
  const beam = (a, b) => [{ line: [a, b], dot: true }];
  const here = [{ ring: spot, size: 0.6 }];
  if (output || index < 5 || index === 24) return here;
  if (index === 5 || index === 6) return [{ ring: me, size: 0.6 }];
  if (index < 10) return beam(me, spot);
  if (index < 20) return beam(spot, index < 15 ? goal : green);
  return [() => beam(me, goal), () => beam(me, green), () => beam(green, goal), () => [{ ring: gray ? lift(gray) : spot, size: 0.6, lost: !gray }], () => here, () => beam(me, spot), () => beam(spot, goal), () => beam(spot, green)][index - 20]();
}
