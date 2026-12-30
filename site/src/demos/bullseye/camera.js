// What the AI of Bullseye sees: a small color picture, worked out ray by ray. Its CNN reads it. The picture is as wide as it is
// far: 90 degrees from side to side. Colors go from 0 to 1.
// workshop/games/bullseye_camera.py does the same: change one and you must change the other.
import { AHEAD } from './courses.js';
import { RISE } from './game.js';

export const [ROWS, COLUMNS] = [28, 48];
const HALF = COLUMNS / 2;
const SKY = [0.13, 0.09, 0.22];
const [FLOOR, WALL, CRATE] = [[0.42, 0.44, 0.48], [0.62, 0.62, 0.66], [0.62, 0.42, 0.22]];
const SHADES = [0.7, 1, 0.85]; // of a face that looks along x, y, z
const [RED, WHITE, GREEN] = [[1, 0.1, 0.1], [1, 0.95, 0.9], [0.1, 1, 0.35]];
const FINE = 4; // each dot of a target is cut in 4 by 4
const { abs, ceil, cos, floor, max, min, sin } = Math;

// Fills out with red, then green, then blue, ROWS x COLUMNS each.
export function picture(game, out) {
  const [cy, sy, cp, sp] = [cos(game.yaw), sin(game.yaw), cos(game.pitch), sin(game.pitch)];
  const [front, right, up] = [[-sy * cp, sp, -cy * cp], [cy, 0, -sy], [sy * sp, cp, cy * sp]];
  const eye = game.eye();
  const size = ROWS * COLUMNS;
  const depth = new Float64Array(size).fill(200);
  SKY.forEach((value, color) => out.fill(value, color * size, (color + 1) * size));
  // How far ahead a point is, then its place in the picture: 0 in the middle, 1 at the right edge, and the same scale upward.
  const onScreen = (x, y, z) => {
    const ahead = x * front[0] + y * front[1] + z * front[2];
    const far = max(ahead, 1e-6);
    return [ahead, (x * right[0] + y * right[1] + z * right[2]) / far, (x * up[0] + y * up[1] + z * up[2]) / far];
  };

  const { boxes, floors, walls } = game.course;
  boxes.forEach((box, n) => {
    // The part of the picture where it may show.
    let [left, side, low, top, nearest, furthest] = [9, -9, 9, -9, 1e9, -1e9];
    for (let corner = 0; corner < 8; corner++) {
      const [ahead, x, y] = onScreen(box[3 * (corner & 1)] - eye[0], box[1 + 3 * ((corner >> 1) & 1)] - eye[1], box[2 + 3 * (corner >> 2)] - eye[2]);
      [nearest, furthest] = [min(nearest, ahead), max(furthest, ahead)];
      [left, side, low, top] = [min(left, x), max(side, x), min(low, y), max(top, y)];
    }
    if (furthest < 0.05) return;
    if (nearest < 0.05) [left, side, low, top] = [-9, 9, -9, 9];
    const [first, last] = [max(0, floor((left + 1) * HALF)), min(COLUMNS, ceil((side + 1) * HALF))];
    const [above, below] = [max(0, floor(ROWS / 2 - top * HALF)), min(ROWS, ceil(ROWS / 2 - low * HALF))];
    const paint = n < floors.length ? FLOOR : n < floors.length + walls.length ? WALL : CRATE;
    for (let row = above; row < below; row++) {
      const high = (ROWS / 2 - row - 0.5) / HALF;
      for (let column = first; column < last; column++) {
        const aside = (column + 0.5 - HALF) / HALF;
        const dot = row * COLUMNS + column;
        let [near, far, face] = [0, depth[dot], -1];
        for (let axis = 0; axis < 3 && near < far; axis++) {
          const way = front[axis] + aside * right[axis] + high * up[axis];
          if (abs(way) < 1e-9) {
            if (eye[axis] < box[axis] || eye[axis] > box[axis + 3]) near = far;
            continue;
          }
          const [a, b] = [(box[axis] - eye[axis]) / way, (box[axis + 3] - eye[axis]) / way];
          if (min(a, b) > near) [near, face] = [min(a, b), axis];
          far = min(far, max(a, b));
        }
        if (near >= far || face < 0) continue;
        depth[dot] = near;
        const pale = near / (near + 40);
        for (let color = 0; color < 3; color++) out[color * size + dot] = paint[color] * SHADES[face] * (1 - pale) + SKY[color] * pale;
      }
    }
  });

  for (const target of game.targets) {
    if (target.up < RISE || target.over || target.off !== null) continue;
    const [x, z] = game.place(target);
    const [dx, dy, dz] = [x - eye[0], target.y - eye[1], z - eye[2]];
    const [ahead, across, high] = onScreen(dx, dy, dz);
    if (ahead < 0.3) continue;
    const reach = (target.size / max(0.2, ahead - target.size)) * HALF * 1.3;
    const [middle, line] = [(across + 1) * HALF, ROWS / 2 - high * HALF];
    const way = AHEAD[target.way];
    const facing = dx * way[0] + dz * way[1];
    for (let row = max(0, floor(line - reach)); row < min(ROWS, ceil(line + reach)); row++) {
      for (let column = max(0, floor(middle - reach)); column < min(COLUMNS, ceil(middle + reach)); column++) {
        const place = row * COLUMNS + column;
        let [inside, bull] = [0, 0];
        for (let dot = 0; dot < FINE * FINE; dot++) {
          const a = (column + ((dot % FINE) + 0.5) / FINE - HALF) / HALF;
          const u = (ROWS / 2 - row - (floor(dot / FINE) + 0.5) / FINE) / HALF;
          const [wx, wy, wz] = front.map((value, axis) => value + a * right[axis] + u * up[axis]);
          const toward = wx * way[0] + wz * way[1];
          if (abs(toward) < 1e-3) continue;
          const far = facing / toward;
          if (far <= 0 || far >= depth[place]) continue;
          const off = ((wx * far - dx) ** 2 + (wy * far - dy) ** 2 + (wz * far - dz) ** 2) / target.size ** 2;
          inside += off <= 1;
          bull += off <= 0.09;
        }
        for (let color = 0; inside && color < 3; color++) {
          const plate = target.red ? (RED[color] * (inside - bull) + WHITE[color] * bull) / inside : GREEN[color];
          out[color * size + place] += ((plate - out[color * size + place]) * inside) / FINE ** 2;
        }
      }
    }
  }
  return out;
}

// One more picture for the CNN: how steeply each row looks up or down, which the player knows from its neck.
export function heights({ pitch }, out) {
  const [c, s] = [cos(pitch), sin(pitch)];
  for (let row = 0; row < ROWS; row++) {
    const up = (ROWS / 2 - row - 0.5) / HALF;
    out.fill((s + up * c) / (c - up * s), row * COLUMNS, (row + 1) * COLUMNS);
  }
}
