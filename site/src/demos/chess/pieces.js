// The six chess pieces, in the shape used in tournaments since 1849. A square is 1 wide.
//   pieceShapes(sides)     pawn, knight, bishop, rook, queen, king: a function for each one. sides: how round they are
import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Shape, SphereGeometry, SplineCurve, Vector2 } from 'three';
import { merged, smooth } from '../parts.js';

// Corners [x, y, how round] become a smooth line: each one is cut that far from its tip, and a curve takes its place.
function rounded(corners) {
  const points = corners.map(([x, y]) => new Vector2(x, y));
  return points.flatMap((corner, n) => {
    const soft = corners[n][2] ?? 0.008;
    if (!soft || !n || n === points.length - 1) return [corner];
    const [a, b] = [points[n - 1], points[n + 1]].map((next) => corner.clone().lerp(next, Math.min(0.48, soft / corner.distanceTo(next))));
    const steps = soft > 0.03 ? 6 : 2;
    return Array.from({ length: steps + 1 }, (_, k) => a.clone().lerp(corner, k / steps).lerp(corner.clone().lerp(b, k / steps), k / steps));
  });
}

const turned = (sides, corners) => new LatheGeometry(rounded(corners), sides);
// The same foot for all: a plinth, a step, then a bell that the body stands on.
const foot = (wide) => [[0, 0], [wide, 0], [wide, 0.075, 0.02], [wide * 0.9, 0.095], [wide * 0.9, 0.12, 0.012], [wide * 0.8, 0.185, 0.05]];
const collar = (wide, y, high = 0.03) => [[wide, y], [wide, y + high]];
const ball = (radius, y, sides) => new SphereGeometry(radius, sides, Math.ceil(sides / 2)).translate(0, y, 0);

function pawn(sides) {
  return merged([
    turned(sides, [...foot(0.29), [0.12, 0.25, 0.12], [0.085, 0.47, 0.06], ...collar(0.165, 0.485), [0.07, 0.54], [0.07, 0.6]]),
    ball(0.14, 0.655, sides),
  ]);
}

function rook(sides) {
  const wall = new Shape().absarc(0, 0, 0.235, 0.12, Math.PI / 3 - 0.12, false).absarc(0, 0, 0.15, Math.PI / 3 - 0.12, 0.12, true).closePath();
  const stone = new ExtrudeGeometry(wall, { depth: 0.085, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 4 }).rotateX(-Math.PI / 2).translate(0, 0.78, 0);
  return merged([
    turned(sides, [...foot(0.32), [0.18, 0.26, 0.1], [0.155, 0.6, 0.1], ...collar(0.225, 0.635), [0.2, 0.68], [0.243, 0.73, 0.03], [0.243, 0.785], [0.143, 0.785], [0.143, 0.745], [0, 0.745]]),
    ...Array.from({ length: 6 }, (_, n) => stone.clone().rotateY((n * Math.PI) / 3)),
  ]);
}

function bishop(sides) {
  // The head is a drop. Its rings lean on one side, and one of them goes deep: that is the cut.
  const CUT = 0.52;
  const wide = (share) => 0.165 * Math.sin(Math.PI * Math.min(1, Math.max(0, share)) ** 0.78) ** 0.8 * (1 - 0.12 * share);
  const rings = [0, 0.03, 0.08, 0.15, 0.24, 0.33, 0.42, CUT - 0.035, CUT - 0.027, CUT, CUT + 0.027, CUT + 0.035, 0.63, 0.72, 0.8, 0.88, 0.95, 1];
  const drop = new LatheGeometry(rings.map((share) => new Vector2(1, share)), sides);
  const { position } = drop.attributes;
  for (let n = 0; n < position.count; n++) {
    const [x, share, z] = [position.getX(n), position.getY(n), position.getZ(n)];
    const lean = 2.1 * Math.sin(Math.PI * share);
    let [at, radius] = [share, 0];
    for (let k = 0; k < 6; k++) {
      radius = wide(at);
      at = share + lean * (x * radius - 0.02);
    }
    if (Math.abs(share - CUT) < 1e-4) radius *= 1 - 0.55 * smooth(-0.1, 0.25, x);
    position.setXYZ(n, x * radius, 0.7 + 0.31 * at, z * radius);
  }
  drop.computeVertexNormals();
  return merged([
    turned(sides, [...foot(0.31), [0.13, 0.27, 0.13], [0.09, 0.61, 0.1], ...collar(0.185, 0.625), [0.11, 0.672], ...collar(0.14, 0.68, 0.02), [0.09, 0.72]]),
    drop,
    ball(0.045, 1.035, Math.ceil(sides / 2)),
  ]);
}

function queen(sides) {
  const around = Math.max(36, sides);
  const crown = new LatheGeometry(rounded([[0.09, 0.97], [0.125, 1.0, 0.03], [0.15, 1.1, 0.06], [0.215, 1.24, 0.004], [0.185, 1.24, 0.004], [0.13, 1.17, 0.03], [0, 1.165]]), around);
  const { position } = crown.attributes;
  for (let n = 0; n < position.count; n++) { // nine points around the rim
    const y = position.getY(n);
    if (y < 1.2) continue;
    position.setY(n, y - 0.026 * (1 - Math.cos(9 * Math.atan2(position.getZ(n), position.getX(n)))));
  }
  crown.computeVertexNormals();
  return merged([
    turned(sides, [...foot(0.345), [0.15, 0.29, 0.15], [0.1, 0.82, 0.12], ...collar(0.2, 0.84), [0.12, 0.89], ...collar(0.16, 0.9, 0.022), [0.1, 0.95], [0.09, 0.98]]),
    crown,
    turned(sides, [[0.12, 1.16], [0.09, 1.215, 0.04], [0, 1.225]]),
    ball(0.052, 1.255, Math.ceil(sides / 2)),
  ]);
}

function king(sides) {
  const arm = [[0.022, 0.022], [0.052, 0.098], [-0.052, 0.098], [-0.022, 0.022]]; // of the cross, wider at its end
  const outline = [0, 1, 2, 3].flatMap((n) => arm.map(([x, y]) => new Vector2(x, y).rotateAround(new Vector2(), (n * Math.PI) / 2)));
  const cross = new ExtrudeGeometry(new Shape(outline), { depth: 0.036, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 1 }).translate(0, 1.44, -0.018);
  return merged([
    turned(sides, [...foot(0.36), [0.16, 0.3, 0.16], [0.11, 0.88, 0.12], ...collar(0.215, 0.9), [0.13, 0.95], ...collar(0.175, 0.96, 0.022), [0.11, 1.01], [0.115, 1.03, 0.02], [0.2, 1.24, 0.03], [0.19, 1.275, 0.02], [0.05, 1.33, 0.05], [0.04, 1.36], [0, 1.36]]),
    cross,
  ]);
}

// ---- The knight: its outline seen from the side, filled with a skin that swells away from the edge ----
const FACE = [[-0.15, 0.1], [-0.175, 0.29], [-0.135, 0.41], [-0.075, 0.5], [-0.06, 0.575], [-0.12, 0.605], [-0.2, 0.575], [-0.285, 0.525], [-0.345, 0.54], [-0.375, 0.6], [-0.35, 0.68], [-0.275, 0.77], [-0.2, 0.87], [-0.155, 0.94], [-0.125, 1.055]];
const MANE = [[-0.125, 1.055], [-0.065, 0.975], [0.03, 0.96], [0.125, 0.9], [0.195, 0.79], [0.23, 0.64], [0.235, 0.47], [0.22, 0.31], [0.2, 0.1]];
const spot = (x, y, at, wide) => Math.exp(-((x - at[0]) ** 2 + (y - at[1]) ** 2) / wide ** 2);

function headOf(step) {
  const curve = (points, count) => new SplineCurve(points.map(([x, y]) => new Vector2(x, y))).getPoints(count);
  const [face, mane] = [curve(FACE, 70), curve(MANE, 40)];
  const edge = [...face, ...mane.slice(1)];
  const nearest = (x, y, line = edge, closed = true) => {
    let [far, at] = [Infinity, null];
    for (let n = 0; n < line.length - (closed ? 0 : 1); n++) {
      const [a, b] = [line[n], line[(n + 1) % line.length]];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const share = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      const [px, py] = [a.x + share * dx, a.y + share * dy];
      const gap = Math.hypot(x - px, y - py);
      if (gap < far) [far, at] = [gap, [px, py]];
    }
    return [far, at];
  };
  const inside = (x, y) => edge.reduce((is, a, n) => {
    const b = edge[(n + 1) % edge.length];
    return a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x ? !is : is;
  }, false);

  // Half as thick as the neck, or the head, at this point.
  const thick = (x, y) => {
    const [deep] = nearest(x, y, edge, false); // the bottom is hidden in the foot
    const back = nearest(x, y, mane, false)[0];
    const most = 0.175 - 0.055 * smooth(0.2, 0.6, y) - 0.02 * smooth(0.75, 0.95, y) - 0.04 * smooth(-0.12, -0.3, x);
    const round = Math.sqrt(1 - (1 - Math.min(1, deep / 0.13)) ** 2);
    const hair = smooth(0.115, 0.095, back); // a lock over the neck, combed backward
    const comb = Math.sin(Math.atan2(y - 0.55, x + 0.25) * 34);
    return most * round
      + round * hair * (0.018 + 0.009 * comb)
      + 0.03 * spot(x, y, [-0.075, 0.69], 0.075) // cheek
      - 0.016 * spot(x, y, [-0.19, 0.79], 0.045) + 0.03 * spot(x, y, [-0.185, 0.79], 0.022) // eye
      - 0.024 * spot(x, y, [-0.335, 0.625], 0.02) // nostril
      - 0.018 * round * smooth(0.016, 0, Math.abs(y - 0.578 - 0.15 * (x + 0.33))) * smooth(-0.21, -0.25, x); // mouth
  };

  const [positions, index, known] = [[], [], new Map()];
  const vertex = (i, j, side) => {
    const [x, y] = [i * step, j * step];
    const inner = inside(x, y);
    const key = `${i} ${j} ${inner ? side : 0}`; // both sides meet on the edge
    if (!known.has(key)) {
      known.set(key, positions.length / 3);
      if (inner) positions.push(x, y, side * thick(x, y));
      else positions.push(...nearest(x, y)[1], 0);
    }
    return known.get(key);
  };
  for (let i = Math.floor(-0.4 / step); i * step < 0.26; i++) {
    for (let j = Math.floor(0.08 / step); j * step < 1.08; j++) {
      const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      if (!corners.some(([x, y]) => inside(x * step, y * step))) continue;
      for (const side of [1, -1]) {
        const [a, b, c, d] = corners.map(([x, y]) => vertex(x, y, side));
        index.push(...(side > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
      }
    }
  }
  const skin = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)).setIndex(index);
  skin.setAttribute('uv', new Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)); // to merge it with the others
  skin.computeVertexNormals();
  return skin;
}

function knight(sides) {
  return merged([
    turned(sides, [...foot(0.32), [0.235, 0.2], [0.225, 0.225, 0.015], [0, 0.23]]),
    headOf(sides > 24 ? 0.021 : 0.035),
  ]);
}

export const pieceShapes = (sides) => [pawn, knight, bishop, rook, queen, king].map((build) => () => build(sides));
