// The person of the TDK scene, from the chest up: skin, eyes, hair and a sweater. The shape comes from the free models of
// MakeHuman (CC0), prepared by workshop/pack_person.py: src/data/person.bin holds its points, its bones and a few moves.
//   yield* growPerson();             the heavy work, in short steps
//   const person = createPerson();   { group, joints, hold, pose(bone, turn, at), reach(side, wrist, turn, pole), look(blink, gaze…) }
// Lengths are in decimeters, from the middle of the head. The person faces +z.
import {
  Bone, BufferAttribute, BufferGeometry, DoubleSide, Group, Matrix4, MeshPhysicalMaterial, Quaternion, RepeatWrapping,
  ShaderChunk, Skeleton, SkinnedMesh, SphereGeometry, Vector3, Vector4,
} from 'three';
import file from '../../data/person.bin?url';
import { BUMP, color, drawnTexture } from '../../demos/scene.js';
import { add, ease, mix, paint } from './parts.js';

const MOVES = ['hold', 'blink', 'smile', 'brows']; // what can change, each one from 0 to 1
const BONES = 9; // chest, neck, head, then upper arm, lower arm and hand, on the left and on the right

async function loadPerson() {
  const buffer = await (await fetch(file)).arrayBuffer();
  const long = new DataView(buffer).getUint32(0, true);
  const info = JSON.parse(String.fromCharCode(...new Uint8Array(buffer, 4, long)));
  const kinds = { Int16Array, Uint16Array, Uint8Array };
  const part = (name) => {
    const [at, count, kind] = info.parts[name];
    return new kinds[kind](buffer, 4 + long + at, count);
  };
  const count = info.count;
  const points = Float32Array.from(part('points'), (value) => value / info.unit);
  const layers = { points };
  const spread = (name) => {
    const [at, moves, all] = [part(`${name}At`), part(name), new Float32Array(3 * count)];
    at.forEach((n, k) => { for (let i = 0; i < 3; i++) all[3 * n + i] = moves[3 * k + i] / info.unit; });
    return all;
  };
  spread('easy').forEach((value, n) => (points[n] += value));
  for (let n = 1; n < points.length; n += 3) { // the lips closed: the lower one goes up to the other
    if (points[n] < -0.675 && points[n + 1] > 0.6) points[n] += 0.03 * bump(points[n - 1] / 0.34) * (1 - ease(-points[n], 0.7, 0.95));
  }
  for (const name of MOVES) layers[name] = spread(name);
  const [order, share, bones] = [part('bones'), part('shares'), new Float32Array(info.bones.length * count)];
  for (let n = 0; n < 4 * count; n++) bones[(n >> 2) * info.bones.length + order[n]] += share[n] / 255;
  Object.assign(layers, { bones, lips: Float32Array.from(part('lips'), (value) => value / 255) });
  return { info, layers, quads: part('quads') };
}

// Cuts each square in four and rounds the whole, as Catmull and Clark do. Every layer follows the shape.
function* round({ quads, layers }) {
  const count = layers.points.length / 3;
  const faces = quads.length / 4;
  const edges = new Map();
  const mids = new Uint32Array(quads.length);
  const pairs = []; // of each edge: its two ends, its two faces (or -1)
  for (let n = 0; n < quads.length; n++) {
    const [a, b] = [quads[n], quads[(n & ~3) + ((n + 1) & 3)]];
    const key = a < b ? a * 65536 + b : b * 65536 + a;
    let edge = edges.get(key);
    if (edge === undefined) {
      edges.set(key, (edge = pairs.length / 4));
      pairs.push(a, b, n >> 2, -1);
    } else pairs[4 * edge + 3] = n >> 2;
    mids[n] = edge;
  }
  yield;
  const lines = pairs.length / 4;
  const total = count + lines + faces; // the old points, one per edge, one per face
  const [touching, border] = [new Uint8Array(count), new Uint8Array(count)];
  for (const n of quads) touching[n]++;
  for (let e = 0; e < lines; e++) if (pairs[4 * e + 3] < 0) border[pairs[4 * e]] = border[pairs[4 * e + 1]] = 1;
  const next = {};
  for (const [name, old] of Object.entries(layers)) {
    const wide = old.length / count;
    const all = new Float32Array(total * wide);
    for (let i = 0; i < wide; i++) {
      const at = (n) => n * wide + i;
      for (let f = 0; f < faces; f++) all[at(count + lines + f)] = (old[at(quads[4 * f])] + old[at(quads[4 * f + 1])] + old[at(quads[4 * f + 2])] + old[at(quads[4 * f + 3])]) / 4;
      const [round, line] = [new Float32Array(count), new Float32Array(count)];
      for (let n = 0; n < quads.length; n++) round[quads[n]] += all[at(count + lines + (n >> 2))];
      const edge = new Uint8Array(count);
      for (let e = 0; e < lines; e++) {
        const [a, b, f, g] = [pairs[4 * e], pairs[4 * e + 1], pairs[4 * e + 2], pairs[4 * e + 3]];
        const middle = (old[at(a)] + old[at(b)]) / 2;
        all[at(count + e)] = g < 0 ? middle : middle / 2 + (all[at(count + lines + f)] + all[at(count + lines + g)]) / 4;
        for (const n of [a, b]) {
          if (border[n] && g >= 0) continue;
          line[n] += middle;
          edge[n]++;
        }
      }
      for (let n = 0; n < count; n++) {
        const k = touching[n];
        all[at(n)] = border[n] ? old[at(n)] / 2 + line[n] / edge[n] / 2 : (round[n] / k + (2 * line[n]) / edge[n] + (k - 3) * old[at(n)]) / k;
      }
    }
    next[name] = all;
    yield;
  }
  const cut = new Uint32Array(4 * quads.length);
  for (let n = 0; n < quads.length; n++) cut.set([quads[n], count + mids[n], count + lines + (n >> 2), count + mids[(n & ~3) + ((n + 3) & 3)]], 4 * n);
  return { quads: cut, layers: next };
}


const trianglesOf = (quads) => {
  const index = new Uint32Array((quads.length / 4) * 6);
  for (let n = 0, k = 0; n < quads.length; n += 4) for (const i of [0, 1, 2, 0, 2, 3]) index[k++] = quads[n + i];
  return index;
};
function normalsOf(points, index) {
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(points, 3));
  shape.setIndex(new BufferAttribute(index, 1));
  shape.computeVertexNormals();
  return shape.attributes.normal.array;
}
const bump = (...parts) => Math.exp(-parts.reduce((sum, value) => sum + value * value, 0));

// Always the same person.
let seed = 7;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Cuts the triangles along the line where `value` of a point is `level`, so that an edge is clean.
function slice({ index, layers }, name, level) {
  const names = Object.keys(layers);
  const count = layers[name].length;
  const wide = Object.fromEntries(names.map((one) => [one, layers[one].length / count]));
  const extra = Object.fromEntries(names.map((one) => [one, []]));
  const cuts = new Map();
  let total = count;
  const values = layers[name];
  const cut = (a, b) => {
    if (a > b) [a, b] = [b, a];
    const key = a * 1048576 + b;
    if (!cuts.has(key)) {
      const share = (level - values[a]) / (values[b] - values[a]);
      for (const one of names) for (let i = 0; i < wide[one]; i++) extra[one].push(mix(layers[one][a * wide[one] + i], layers[one][b * wide[one] + i], share));
      cuts.set(key, total++);
    }
    return cuts.get(key);
  };
  const next = [];
  for (let n = 0; n < index.length; n += 3) {
    const three = [index[n], index[n + 1], index[n + 2]];
    const over = three.map((k) => values[k] > level);
    const alone = over.findIndex((one, i) => one !== over[(i + 1) % 3] && one !== over[(i + 2) % 3]);
    if (alone < 0) { next.push(...three); continue; }
    const [a, b, c] = [three[alone], three[(alone + 1) % 3], three[(alone + 2) % 3]];
    const [ab, ca] = [cut(a, b), cut(a, c)];
    next.push(a, ab, ca, ab, b, c, ab, c, ca);
  }
  const all = {};
  for (const one of names) {
    all[one] = new Float32Array(total * wide[one]);
    all[one].set(layers[one]);
    all[one].set(extra[one], count * wide[one]);
  }
  return { index: Uint32Array.from(next), layers: all };
}
// Only the triangles whose middle passes the test.
function keep({ index, layers }, name, test) {
  const values = layers[name];
  const next = [];
  for (let n = 0; n < index.length; n += 3) if (test((values[index[n]] + values[index[n + 1]] + values[index[n + 2]]) / 3)) next.push(index[n], index[n + 1], index[n + 2]);
  const used = new Map();
  const small = Uint32Array.from(next, (n) => used.get(n) ?? (used.set(n, used.size), used.size - 1));
  const count = values.length;
  const all = {};
  for (const [one, old] of Object.entries(layers)) {
    const wide = old.length / count;
    all[one] = new Float32Array(used.size * wide);
    for (const [from, to] of used) for (let i = 0; i < wide; i++) all[one][to * wide + i] = old[from * wide + i];
  }
  return { index: small, layers: all };
}

// ---- The clothes ----
// How far a point is inside the sweater: 0 at the edge of the collar or of a cuff, 1 far from them.
function clothing(info) {
  const wrist = new Vector3(...info.joints.wrist);
  const arm = wrist.clone().sub(new Vector3(...info.joints.elbow)).normalize();
  const point = new Vector3();
  return (x, y, z) => {
    if (Math.abs(x) > 2.4) return Math.min(1, -0.12 - point.set(Math.abs(x), y, z).sub(wrist).dot(arm));
// A round collar: under a slope, or far around the neck.
    const under = (-1.76 - 0.42 * (z + 0.1) - y) / 1.085;
    const around = Math.hypot(x, 0.85 * (z + 0.42)) - 1.02 - 1.2 * Math.max(0, y + 1.75);
    return Math.min(1, (under + around + Math.hypot(under - around, 0.4)) / 2);
  };
}
function* soften(points, quads, inside) {
  const count = points.length / 3;
  const near = Array.from({ length: count }, () => []);
  for (let n = 0; n < quads.length; n++) near[quads[n]].push(quads[(n & ~3) + ((n + 1) & 3)], quads[(n & ~3) + ((n + 3) & 3)]);
  const much = Float32Array.from({ length: count }, (_, n) => 0.6 * ease(inside(points[3 * n], points[3 * n + 1], points[3 * n + 2]), 0.25, 0.6));
  for (let pass = 0; pass < 14; pass++) {
    const old = points.slice();
    for (let n = 0; n < count; n++) if (much[n]) for (let i = 0; i < 3; i++) {
      points[3 * n + i] = mix(old[3 * n + i], near[n].reduce((sum, k) => sum + old[3 * k + i], 0) / near[n].length, much[n]);
    }
    if (pass % 4 === 0) yield;
  }
}
const BAND = 0.2; // the ribbed edge
const thickness = (s) => (s < BAND ? 0.085 * Math.sqrt(Math.min(1, Math.max(0, s) / 0.03)) - 0.012 : mix(0.065, 0.11, ease(s, BAND, BAND + 0.12)));

// Pushes the cloth out of the body, folds it a little and lays the stitches: around the arms and around the neck.
const STITCH = 0.055;
function* dress({ index, layers }, info) {
  const { points, normals, cloth, bones } = layers;
  const [shoulder, elbow, wrist] = ['shoulder', 'elbow', 'wrist'].map((name) => new Vector3(...info.joints[name]));
  const bend = elbow.clone().sub(shoulder).cross(wrist.clone().sub(elbow)).normalize();
  const segments = [[shoulder, elbow, 0], [elbow, wrist, elbow.distanceTo(shoulder)]].map(([a, b, from]) => {
    const way = b.clone().sub(a);
    const long = way.length();
    return { a, way: way.divideScalar(long), long, from };
  });
  const [p, q] = [new Vector3(), new Vector3()];
  const onArm = (x, y, z) => { // [the angle around the arm, how far along it]
    let best;
    for (const { a, way, long, from } of segments) {
      p.set(Math.abs(x), y, z).sub(a);
      const along = p.dot(way);
      p.addScaledVector(way, -Math.min(long, Math.max(from ? 0 : -9, along)));
      if (!best || p.length() < best[2]) best = [Math.atan2(p.dot(q.crossVectors(way, bend)), p.dot(bend)), from + along, p.length()];
    }
    return best;
  };
  const fold = segments[1].from;
  const onBody = (x, y, z) => [Math.atan2(x, z + 0.45), Math.hypot(x, y + 1.4, z + 0.45)];
  for (let n = 0; n < cloth.length; n++) {
    const [x, y, z] = [points[3 * n], points[3 * n + 1], points[3 * n + 2]];
    let out = thickness(cloth[n]);
    const free = ease(cloth[n], 0.35, 0.9);
    out += 0.035 * free * wave(x * 1.1, y * 1.3, z * 1.1, 3);
    if (z > -0.4) { // the cloth pulled from the armpit toward the collar
      const [w, h] = [Math.abs(x) - 1.55, y + 2.55];
      const far = Math.hypot(w, h);
      out += 0.035 * free * Math.sin(6.5 * Math.atan2(h, -w) + 0.8 * Math.sign(x)) * ease(far, 0.25, 0.75) * (1 - ease(far, 0.9, 1.7));
    }
    if (Math.abs(x) > 1.9) {
      const [angle, along] = onArm(x, y, z);
      out += 0.04 * free * Math.sin(along * 11 + 1.2 * Math.sin(angle + along) + angle) * (bump((along - fold) / 0.55) + 0.35 * bump((along - 2 * fold) / 0.5));
    }
    for (let i = 0; i < 3; i++) points[3 * n + i] += out * normals[3 * n + i];
  }
  yield;
  layers.normals = normalsOf(points, index);
  yield;
  const uv = new Float32Array(2 * index.length);
  for (let n = 0; n < index.length; n += 3) {
    let arm = 0;
    for (const k of index.subarray(n, n + 3)) arm += [3, 4, 5, 6, 7, 8].reduce((sum, bone) => sum + bones[k * BONES + bone], 0) / 3;
    let first;
    for (let i = 0; i < 3; i++) {
      const k = 3 * index[n + i];
      let [angle, along] = (arm > 0.5 ? onArm : onBody)(points[k], points[k + 1], points[k + 2]);
      first ??= angle;
      angle -= 2 * Math.PI * Math.round((angle - first) / (2 * Math.PI));
      uv.set([(angle / (2 * Math.PI)) * (arm > 0.5 ? 26 : 126), along / STITCH / 2], 2 * (n + i));
    }
  }
  const loose = {}; // each triangle has its own points, because the stitches do not join everywhere
  for (const [name, old] of Object.entries(layers)) {
    const wide = old.length / cloth.length;
    loose[name] = new Float32Array(index.length * wide);
    for (let n = 0; n < index.length; n++) for (let i = 0; i < wide; i++) loose[name][n * wide + i] = old[index[n] * wide + i];
  }
  loose.uv = uv;
  return { index: Uint32Array.from(index, (_, n) => n), layers: loose };
}

// ---- The hair ----
// How low it goes: points of [z, y], from the neck to the forehead, going around the ear.
const LINE = [[-1.3, -0.95], [-0.95, -0.85], [-0.62, -0.72], [-0.5, -0.4], [-0.42, 0.02], [-0.2, 0.12], [-0.1, 0.06], [-0.04, -0.12], [0.14, -0.12], [0.2, 0.2], [0.27, 0.42], [0.36, 0.6], [0.5, 0.7], [1, 0.76]];
function hairline(z) {
  const n = LINE.findIndex(([at]) => at > z);
  if (n <= 0) return n ? LINE.at(-1)[1] : LINE[0][1];
  const [[a, low], [b, high]] = [LINE[n - 1], LINE[n]];
  return mix(low, high, (z - a) / (b - a));
}
const haired = (x, y, z) => y - hairline(z);

const wave = (x, y, z, n) => Math.sin(x * 1.7 + 2.1 * Math.sin(y * 1.3 + n) + n) * Math.sin(z * 1.9 + 1.7 * Math.sin(x * 1.1 - n) + 2 * n) + Math.sin(y * 2.3 + z + 3 * n) * 0.5;

// Ribbons that follow lines of points: thin ones, by the thousand, make hair.
function* ribbons(lines, steps) { // a line with a `move` goes that way when its first morph target is on
  const [points, normals, tints, moves, index] = [[], [], [], [], []];
  const [way, side, a, b] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let n = 0; n < lines.length; n++) {
    if (n % 1500 === 0) yield;
    const { line, width, tint, up, move } = lines[n];
    const first = points.length / 3;
    for (let k = 0; k <= steps; k++) {
      a.copy(line[Math.max(0, k - 1)]);
      b.copy(line[Math.min(steps, k + 1)]);
      way.subVectors(b, a).normalize();
      side.crossVectors(way, up).normalize().multiplyScalar(width * (1 - (k / steps) ** 3 * 0.85));
      const normal = b.copy(up).addScaledVector(way, -way.dot(up)).normalize();
      for (const s of [-1, 1]) {
        points.push(line[k].x + s * side.x, line[k].y + s * side.y, line[k].z + s * side.z);
        normals.push(normal.x + (s * side.x * 0.5) / width, normal.y + (s * side.y * 0.5) / width, normal.z + (s * side.z * 0.5) / width);
        const c = tint * mix(0.45, 1.1, k / steps); // dark near the skin
        tints.push(c, c, c);
        if (move) moves.push(...move);
      }
      if (k < steps) index.push(first + 2 * k, first + 2 * k + 1, first + 2 * k + 2, first + 2 * k + 1, first + 2 * k + 3, first + 2 * k + 2);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(Float32Array.from(points), 3));
  shape.setAttribute('normal', new BufferAttribute(Float32Array.from(normals), 3));
  shape.setAttribute('color', new BufferAttribute(Float32Array.from(tints), 3));
  shape.setIndex(new BufferAttribute(Uint32Array.from(index), 1));
  if (moves.length) {
    shape.morphTargetsRelative = true;
    shape.morphAttributes.position = [new BufferAttribute(Float32Array.from(moves), 3)];
  }
  return shape;
}

const MIDDLE = new Vector3(0, 0.2, -0.3); // of the skull
// Points picked on the skin where `density` says so, with the direction out of it.
function plantOn({ index, layers: { points, normals } }, count, density) {
  const [a, b, c, u, v] = Array.from({ length: 5 }, () => new Vector3());
  const areas = [];
  let sum = 0;
  for (let n = 0; n < index.length; n += 3) {
    [a, b, c].forEach((corner, i) => corner.fromArray(points, 3 * index[n + i]));
    const middle = u.copy(a).add(b).add(c).divideScalar(3);
    const much = density(middle.x, middle.y, middle.z);
    if (much <= 0) continue;
    sum += much * v.subVectors(b, a).cross(c.clone().sub(a)).length();
    areas.push([sum, n]);
  }
  const roots = [];
  for (let k = 0, at = 0; k < count; k++) {
    const goal = ((k + random()) / count) * sum;
    while (at < areas.length - 1 && areas[at][0] < goal) at++;
    const n = areas[at][1];
    let [p, q] = [random(), random()];
    if (p + q > 1) [p, q] = [1 - p, 1 - q];
    const blend = (from) => new Vector3().fromArray(from, 3 * index[n]).multiplyScalar(1 - p - q).addScaledVector(a.fromArray(from, 3 * index[n + 1]), p).addScaledVector(b.fromArray(from, 3 * index[n + 2]), q);
    roots.push({ at: blend(points), out: blend(normals).normalize() });
  }
  return roots;
}

// Short on the sides, longer on the top: locks that start from the crown, fall to one side and touch the forehead.
const CROWN = new Vector3(-0.2, 1.2, -0.75);
function* growHair(skin) {
  const STEPS = 5;
  const density = (x, y, z) => ease(haired(x, y, z) + 0.03 * wave(x * 9, y * 9, z * 9, 1), 0, 0.09);
  const roots = plantOn(skin, 12500, (x, y, z) => density(x, y, z) * (1 + 1.2 * ease(z, 0.3, 0.6))).filter(({ at: { x, y, z } }) => density(x, y, z) > 0.02);
  yield;
  const [out, step] = [new Vector3(), new Vector3()];
  // The way of a strand, from its root. All those of a lock have the same mood: how it bends, how long it is.
  const grow = (root, [bend, reach, lift], loose) => {
    const { x, y, z } = root.at;
    const top = ease(y + 0.1 * z, 0.5, 0.85); // 0 on the sides, 1 on the top
    const front = ease(z, 0, 0.55) * top;
    const edge = ease(haired(x, y, z), 0, 0.2);
    const flow = root.at.clone().sub(CROWN).normalize();
    const over = ease(x, 0.25, 0.8); // where the hair falls: it follows the head there
    flow.x += mix(0.75, 0.1, over) * top + 0.35 * front * (1 - over) + 0.4 * bend * top;
    flow.y += mix(-1.3, -0.1 - 0.5 * over, top);
    flow.z += mix(-0.55, 0.15 + 0.35 * bend, top);
    const long = mix(0.15, 0.6 + 0.1 * front - 0.18 * over, top) * mix(0.8, 1.15, reach) * mix(0.35, 1, Math.max(edge, front)) * (1 + 0.26 * loose);
    const high = mix(0.22, 0.62 + 0.4 * front - 0.35 * over, top) * mix(0.75, 1.3, lift);
    const at = root.at.clone().addScaledVector(root.out, -0.015);
    const line = [at.clone()];
    for (let k = 1; k <= STEPS; k++) {
      const share = (k - 1) / (STEPS - 1);
      out.subVectors(at, MIDDLE).normalize();
      step.copy(flow).addScaledVector(out, -flow.dot(out)).normalize().addScaledVector(out, mix(high, 0.04 - 0.24 * top - 0.12 * over, share ** 0.7)).normalize();
      flow.x += 0.16 * bend * top; // a light wave
      at.addScaledVector(step, long / STEPS);
      line.push(at.clone());
    }
    return line;
  };
  const locks = [];
  for (let n = 0; n < roots.length; n += 45) {
    const mood = [random() * 2 - 1, random(), random()];
    locks.push({ at: roots[n].at, mood, shade: mix(-0.14, 0.14, random()), line: grow(roots[n], mood, 0) });
  }
  const lines = [];
  for (let n = 0; n < roots.length; n++) {
    if (n % 700 === 0) yield;
    const root = roots[n];
    const { x, y, z } = root.at;
    let [lock, nearest] = [locks[0], Infinity];
    for (const one of locks) {
      const far = (one.at.x - x) ** 2 + (one.at.y - y) ** 2 + (one.at.z - z) ** 2;
      if (far < nearest) [lock, nearest] = [one, far];
    }
    const top = ease(y + 0.1 * z, 0.5, 0.85);
    const line = grow(root, lock.mood, random() * 2 - 1);
    const stray = random() < 0.06 ? 0 : 0.6 * top; // the ends of a lock come together
    line.forEach((point, k) => point.lerp(lock.line[k], stray * (k / STEPS) ** 1.5));
    lines.push({ line, up: root.out, width: mix(0.0047, 0.008, top) * mix(0.4, 1, ease(haired(x, y, z), 0, 0.18)), tint: mix(0.7, 1.2, random()) + lock.shade });
  }
  return yield* ribbons(lines, STEPS);
}

// The brows: thin hair lying along the bone, up near the nose, then toward the ear.
function* growBrows(skin) {
  const shape = (x, y) => {
    const w = Math.abs(x);
    const along = (w - 0.1) / 0.42;
    if (along < 0 || along > 1) return 0;
    const middle = 0.235 + 0.085 * along - 0.12 * along ** 3;
    return ease(1 - Math.abs(y - middle) / (0.04 * (1 - 0.6 * along)), 0, 1) * ease(along, -0.02, 0.4) * (1 - 0.6 * ease(along, 0.75, 1));
  };
  const roots = plantOn(skin, 650, (x, y, z) => (z > 0.3 ? shape(x, y) : 0));
  const lines = roots.map(({ at, out }) => {
    const side = Math.sign(at.x);
    const along = (Math.abs(at.x) - 0.1) / 0.42;
    const flow = new Vector3(side * mix(0.6, 1, along), mix(0.55, -0.12, ease(along, 0, 0.6)), 0).addScaledVector(out, 0.25);
    flow.x += (random() - 0.5) * 0.3;
    flow.y += (random() - 0.5) * 0.3;
    const line = [0, 1, 2, 3].map((k) => at.clone().addScaledVector(out, 0.004).addScaledVector(flow, (k / 3) * 0.07).addScaledVector(new Vector3(-0.0, 0, -0.25), (k / 3) ** 2 * 0.05 * along));
    return { line, up: out, width: 0.002, tint: mix(0.9, 1.5, random()) };
  });
  return yield* ribbons(lines, 3);
}

// The upper lashes: along the edge of the lid, which is where the skin goes the furthest down when the eye closes.
function* growLashes({ layers: { points, blink } }, info) {
  const BINS = 14;
  const [ex, ey, ez] = info.eye;
  const lines = [];
  for (const side of [-1, 1]) {
    const edge = [];
    for (let n = 0; n < points.length; n += 3) {
      const x = side * points[n] - ex;
      if (Math.abs(x) > 0.15 || Math.abs(points[n + 1] - ey) > 0.15 || points[n + 2] < ez - 0.02 || blink[n + 1] > -0.02) continue;
      const bin = Math.floor(((x + 0.15) / 0.3) * BINS);
      if (!edge[bin] || blink[n + 1] < edge[bin].move[1]) edge[bin] = { at: new Vector3(points[n], points[n + 1], points[n + 2]), move: [blink[n], blink[n + 1], blink[n + 2]] };
    }
    const rim = edge.filter(Boolean);
    for (let k = 0; k < 90; k++) {
      const place = (k / 90) * (rim.length - 1);
      const [a, b, share] = [rim[Math.floor(place)], rim[Math.floor(place) + 1], place % 1];
      const at = a.at.clone().lerp(b.at, share);
      const outward = place / (rim.length - 1); // 0 near the nose
      const way = new Vector3(side * mix(-0.35, 0.8, outward) + (random() - 0.5) * 0.2, -0.1, 1).normalize();
      const long = mix(0.05, 0.085, outward) * mix(0.8, 1.1, random());
      const line = [0, 1, 2, 3].map((i) => at.clone().addScaledVector(way, (i / 3) * long).add(new Vector3(0, 0.55 * long * (i / 3) ** 2, 0)));
      lines.push({ line, up: new Vector3(0, 1, 0), width: 0.0028, tint: 0.35, move: a.move.map((value, i) => mix(value, b.move[i], share)) });
    }
  }
  return yield* ribbons(lines, 3);
}

// ---- The skin ----
const SKIN = 0xc49a84;
function tints({ points, lips, cloth }, info) {
  const count = lips.length;
  const colors = new Float32Array(3 * count);
  const [base, tint] = [color('--ink'), color('--ink')];
  const toward = (hex, share) => base.lerp(tint.set(hex), share);
  const [ex, ey, ez] = info.eye;
  for (let n = 0; n < count; n++) {
    const [x, y, z] = [points[3 * n], points[3 * n + 1], points[3 * n + 2]];
    const w = Math.abs(x);
    base.set(SKIN);
    if (w < 1.5) {
      const front = ease(z, 0.2, 0.6);
      toward(0xb0705c, 0.4 * front * bump((w - 0.42) / 0.2, (y + 0.32) / 0.2)); // cheeks
      toward(0xb0664f, 0.45 * front * bump(x / 0.17, (y + 0.36) / 0.13)); // nose
      toward(0xb96a56, 0.5 * ease(w, 0.7, 0.85)); // ears
      toward(0x8d5c50, 0.45 * bump((w - ex) / 0.2, (y - ey) / 0.11, (z - ez) / 0.4)); // around the eyes
      toward(0x86695c, 0.3 * ease(-y, 0.42, 0.62) * ease(z, -0.2, 0.15) * (1 - ease(-y, 1.05, 1.3))); // a shaved beard
      toward(0x96594e, 0.6 * ease(lips[n], 0.15, 0.6));
      toward(0x2a2320, 0.88 * ease(haired(x, y, z) + 0.025 * wave(x * 9, y * 9, z * 9, 1), -0.06, 0.07) * ease(-cloth[n], 0, 0.3));
    }
    base.toArray(colors, 3 * n);
  }
  return colors;
}
// Light goes a little into the skin: the edge of a shadow is wide and red.
const LIGHTS = ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', `
  // The lights from behind have no shadows: the hair keeps them off the temples and the forehead.
  float open = 1.0 - smoothstep( 0.2, 0.45, vRest.y ) * smoothstep( 0.1, -0.2, dot( directLight.direction, geometryViewDir ) );
  vec3 irradiance = dotNL * open * directLight.color;`).replace('reflectedLight.directDiffuse += irradiance *', `
  float facing = dot( geometryNormal, directLight.direction );
  vec3 soft = max( ( facing + vec3( 0.34, 0.1, 0.05 ) ) / vec3( 1.34, 1.1, 1.05 ), 0.0 );
  reflectedLight.directDiffuse += max( irradiance, soft * open * directLight.color ) *`);
const NOISE = `float dice(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 at) {
  vec3 i = floor(at), f = fract(at);
  f *= f * (3.0 - 2.0 * f);
  return mix(mix(mix(dice(i), dice(i + vec3(1, 0, 0)), f.x), mix(dice(i + vec3(0, 1, 0)), dice(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(dice(i + vec3(0, 0, 1)), dice(i + vec3(1, 0, 1)), f.x), mix(dice(i + vec3(0, 1, 1)), dice(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;
function skinPaint(nails = []) {
  const skin = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.52, specularIntensity: 0.62, sheen: 0.16, sheenRoughness: 0.45, sheenColor: 0xffd9c8 });
  skin.onBeforeCompile = (shader) => {
    shader.uniforms.nails = { value: nails };
    const spots = nails.length && `
  float nail = 0.0, edge = 0.0;
  for (int n = 0; n < ${nails.length}; n += 3) { // where it is, the way of the finger, the way out: the same on both hands
    vec3 from = vec3(abs(vRest.x), vRest.yz) - nails[n].xyz;
    vec2 at = vec2(dot(from, nails[n + 1].xyz) / nails[n + 1].w, dot(from, cross(nails[n + 1].xyz, nails[n + 2].xyz)) / nails[n + 2].w);
    if (dot(from, nails[n + 2].xyz) < -0.07 || max(abs(at.x), abs(at.y)) > 1.3) continue;
    float out1 = pow(pow(abs(at.x), 3.0) + pow(abs(at.y), 3.0), 0.333);
    nail = 1.0 - smoothstep(0.93, 1.0, out1);
    edge = smoothstep(0.86, 1.0, out1) * (1.0 - smoothstep(1.0, 1.16, out1));
    float moon = smoothstep(-0.45, -0.62, at.x - 0.25 * at.y * at.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.74, 0.44, 0.38), vec3(0.88, 0.76, 0.68), max(moon, smoothstep(0.72, 0.82, at.x))), 0.9 * nail) * (1.0 - 0.35 * edge);
    diffuseColor.rgb *= 1.0 - 0.3 * edge;
  }`;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 vRest;\nvoid main() {\n  vRest = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', () => `varying vec3 vRest;\n${LIGHTS}`)
      .replace('void main() {', () => `${spots ? `uniform vec4 nails[${nails.length}];` : ''}\n${NOISE}\n${BUMP}\nvoid main() {`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n  float blotch = noise(vRest * 7.0) + 0.6 * noise(vRest * 23.0) - 0.8;\n  diffuseColor.rgb *= 1.0 + blotch * vec3(0.08, 0.17, 0.18);\n  float grain = noise(vRest * 60.0);\n  diffuseColor.rgb *= 0.95 + 0.1 * grain;' + (spots || ''))
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  // Shiny on the forehead, the nose and the lips, dull on the cheeks, and never twice the same.
  roughnessFactor += 0.2 * (noise(vRest * 11.0) - 0.5) + 0.1 * (grain - 0.5) + ${spots ? '0.04' : 'mix(-0.03, 0.1, smoothstep(0.12, 0.35, abs(vRest.x)))'};
  ${spots ? 'roughnessFactor = mix(roughnessFactor, 0.22, nail);' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  float seen = 1.0 - smoothstep(0.25, 0.9, length(fwidth(vRest)) * 85.0); // nothing smaller than a pixel
  normal = bumped(normal, ${spots ? '-0.008 * edge + (1.0 - nail) * ' : ''}seen * (0.0015 * noise(vRest * 85.0) + 0.0011 * noise(vRest * vec3(170.0, 130.0, 170.0))));`);
  };
  skin.customProgramCacheKey = () => `skin ${nails.length}`;
  return skin;
}

// ---- All together ----
let parts;
export function* growPerson() {
  let data;
  yield loadPerson().then((loaded) => (data = loaded));
  const { info, layers, quads } = data;
  const inside = clothing(info);
  // The sweater does not show every muscle.
  yield* soften(layers.points, quads, inside);
  const fine = yield* round({ quads, layers });
  const all = { index: trianglesOf(fine.quads), layers: fine.layers };
  const { points } = all.layers;
  const count = points.length / 3;
  all.layers.normals = normalsOf(points, all.index);
  for (const name of MOVES) {
    yield;
    const moved = normalsOf(points.map((value, n) => value + all.layers[name][n]), all.index);
    all.layers[`${name}Normals`] = moved.map((value, n) => value - all.layers.normals[n]);
  }
  all.layers.cloth = Float32Array.from({ length: count }, (_, n) => inside(points[3 * n], points[3 * n + 1], points[3 * n + 2]));
  yield;
  const bare = keep(all, 'cloth', (s) => s < 0.25);
  yield;
  bare.layers.tints = tints(bare.layers, info);
  bare.layers.far = bare.layers.points.filter((_, n) => n % 3 === 0).map(Math.abs);
  yield;
  const face = keep(bare, 'far', (x) => x < 2.4);
  yield;
  const hands = keep(bare, 'far', (x) => x > 2.4);
  yield;
  let sweater = all;
  for (const level of [0, 0.008, 0.03, BAND - 0.02, BAND, BAND + 0.04, BAND + 0.12]) {
    sweater = slice(sweater, 'cloth', level);
    yield;
  }
  sweater = keep(sweater, 'cloth', (s) => s > 0);
  yield;
  sweater = yield* dress(sweater, info);
  yield;
  parts = { info, hands: skinnedShape(hands, ['hold']) };
  yield;
  parts.face = skinnedShape(face, ['blink', 'smile', 'brows']);
  yield;
  parts.cloth = skinnedShape(keep(sweater, 'cloth', (s) => s > BAND));
  yield;
  parts.ribs = skinnedShape(keep(sweater, 'cloth', (s) => s <= BAND));
  yield;
  parts.hair = yield* growHair(face);
  parts.brows = yield* growBrows(face);
  parts.lashes = yield* growLashes(face, info);
}

function skinnedShape({ index, layers }, moves = []) {
  const shape = new BufferGeometry();
  const count = layers.points.length / 3;
  const give = (name, layer, wide) => shape.setAttribute(name, new BufferAttribute(layer, wide));
  give('position', layers.points, 3);
  give('normal', layers.normals, 3);
  if (layers.tints) give('color', layers.tints, 3);
  if (layers.uv) give('uv', layers.uv, 2);
  const [order, share] = [new Uint8Array(4 * count), new Float32Array(4 * count)];
  for (let n = 0; n < count; n++) {
    const best = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort((a, b) => layers.bones[n * BONES + b] - layers.bones[n * BONES + a]).slice(0, 4);
    const sum = best.reduce((all, bone) => all + layers.bones[n * BONES + bone], 0);
    best.forEach((bone, i) => {
      order[4 * n + i] = bone;
      share[4 * n + i] = layers.bones[n * BONES + bone] / sum;
    });
  }
  give('skinIndex', order, 4);
  give('skinWeight', share, 4);
  shape.setIndex(new BufferAttribute(index, 1));
  if (moves.length) {
    shape.morphTargetsRelative = true;
    shape.morphAttributes.position = moves.map((name) => new BufferAttribute(layers[name], 3));
    shape.morphAttributes.normal = moves.map((name) => new BufferAttribute(layers[`${name}Normals`], 3));
  }
  return shape;
}
function skinned(shape, material) {
  const mesh = new SkinnedMesh(shape, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

// The white, the iris and its fibers, the pupil. Seen from the front.
const EYE = 0.143;
function eyeTexture() {
  return drawnTexture(512, (ctx) => {
    const ring = (r, inner, outer) => {
      const fill = ctx.createRadialGradient(256, 256, 0, 256, 256, r);
      inner.forEach(([at, value]) => fill.addColorStop(at, value));
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(256, 256, outer, 0, 7);
      ctx.fill();
    };
    ctx.fillStyle = '#d9d3cc';
    ctx.fillRect(0, 0, 512, 512);
    ring(256, [[0, '#ece8e3'], [0.7, '#ddd6cf'], [1, '#c39a8e']], 256);
    ring(136, [[0, '#33260f'], [0.45, '#4a4c22'], [0.75, '#2e3b26'], [0.9, '#16261f'], [1, 'rgba(22,38,31,0)']], 136);
    for (let n = 0; n < 420; n++) {
      const angle = random() * 7;
      const [from, to] = [50 + 20 * random(), 80 + 38 * random()];
      ctx.strokeStyle = random() < 0.5 ? `rgba(150,150,90,${0.3 * random()})` : `rgba(10,26,18,${0.4 * random()})`;
      ctx.lineWidth = 0.6 + 1.6 * random();
      ctx.beginPath();
      ctx.moveTo(256 + from * Math.cos(angle), 256 + from * Math.sin(angle));
      ctx.lineTo(256 + to * Math.cos(angle + 0.05), 256 + to * Math.sin(angle + 0.05));
      ctx.stroke();
    }
    const lid = ctx.createLinearGradient(0, 130, 0, 260); // the shadow of the lid
    lid.addColorStop(0, 'rgba(30,14,10,0.75)');
    lid.addColorStop(1, 'rgba(30,14,10,0)');
    ring(54, [[0, '#050605'], [0.86, '#050605'], [1, 'rgba(5,6,5,0)']], 54);
    ctx.fillStyle = lid;
    ctx.fillRect(0, 0, 512, 512);
  });
}
function eyeball() {
  const ball = new SphereGeometry(EYE, 48, 32);
  const { position, uv } = ball.attributes;
  for (let n = 0; n < uv.count; n++) uv.setXY(n, 0.5 + position.getX(n) / EYE / 2, 0.5 + position.getY(n) / EYE / 2);
  return ball;
}

function knit(ribs) {
  const map = drawnTexture(64, (ctx) => {
    ctx.fillStyle = '#777';
    ctx.fillRect(0, 0, 64, 64);
    if (ribs) {
      for (let x = 0; x < 64; x++) {
        const c = Math.round(128 + 110 * Math.cos((x / 32) * 2 * Math.PI));
        ctx.fillStyle = `rgb(${c},${c},${c})`;
        ctx.fillRect(x, 0, 1, 64);
      }
      return;
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 9;
    for (const x of [16, 48]) for (let y = -32; y < 96; y += 32) {
      ctx.beginPath();
      ctx.moveTo(x - 14, y);
      ctx.quadraticCurveTo(x - 4, y + 20, x, y + 26);
      ctx.quadraticCurveTo(x + 4, y + 20, x + 14, y);
      ctx.stroke();
    }
  });
  map.colorSpace = '';
  map.wrapS = map.wrapT = RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

// The turn that lays the axis `way` and the side `normal` of a limb where they must be.
function frame(way, normal) {
  const x = way.clone().normalize();
  const z = x.clone().cross(normal).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z));
}

export function createPerson() {
  const { info, face, hands, hair, brows, lashes } = parts;
  const group = new Group();
  const joint = (name, side = 1) => new Vector3(...info.joints[name]).multiply(new Vector3(side, 1, 1));
  const joints = [new Vector3(0, -2.4, -0.5), joint('neck'), joint('head')];
  for (const side of [1, -1]) joints.push(joint('shoulder', side), joint('elbow', side), joint('wrist', side));
  const bones = joints.map((at) => {
    const bone = new Bone();
    bone.position.copy(at);
    group.add(bone);
    return bone;
  });
  const skeleton = new Skeleton(bones, joints.map(({ x, y, z }) => new Matrix4().makeTranslation(-x, -y, -z)));
  const wear = (mesh) => {
    group.add(mesh);
    mesh.bind(skeleton, new Matrix4());
    return mesh;
  };
  const skin = skinPaint();
  const head = wear(skinned(face, skin));
  const fingers = wear(skinned(hands, skinPaint(info.nails.flatMap(({ at, way, out, long, wide }) => [new Vector4(...at, 0), new Vector4(...way, 0.3 * long), new Vector4(...out, 0.4 * wide)]))));
  const wool = color('--green').lerp(color('--night'), 0.74);
  const cloth = (ribs) => new MeshPhysicalMaterial({ color: wool, roughness: 0.95, bumpMap: knit(ribs), bumpScale: ribs ? 3 : 1.6, sheen: 0.5, sheenRoughness: 0.7, sheenColor: color('--green').lerp(color('--mist'), 0.4) });
  wear(skinned(parts.cloth, cloth(false)));
  wear(skinned(parts.ribs, cloth(true)));

  const inHead = new Group(); // in the coordinates of the head at rest
  inHead.position.copy(joints[2]).negate();
  bones[2].add(inHead);
  const strands = new MeshPhysicalMaterial({ color: 0x3b2a20, vertexColors: true, roughness: 0.46, side: DoubleSide, specularIntensity: 1, specularColor: 0xd09a70, sheen: 0.25, sheenColor: 0x8a5a3a, sheenRoughness: 0.5 });
  add(inHead, hair, strands);
  add(inHead, brows, strands).castShadow = false;
  const lash = add(inHead, lashes, strands);
  lash.castShadow = false;
  add(inHead, new SphereGeometry(1, 24, 12), paint(0x120606, { roughness: 1 }), 0, -0.675, 0.7).scale.set(0.23, 0.06, 0.15); // the dark inside of the mouth
  const white = new MeshPhysicalMaterial({ map: eyeTexture(), roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.02 });
  const ball = eyeball();
  const eyes = [1, -1].map((side) => add(inHead, ball, white, side * info.eye[0], info.eye[1], info.eye[2]));

  // The hand at rest, to turn it: from the wrist to what it holds, the way of the fingers, the back of the hand.
  const { along, back, hold } = info.hand;
  const [d, n, at] = [new Vector3(), new Vector3(), new Vector3()];
  const hand = [1, -1].map((side) => {
    const turned = (list) => new Vector3(side * list[0], list[1], list[2]);
    const [shoulder, elbow, wrist] = joints.slice(side > 0 ? 3 : 6);
    const [upper, lower] = [elbow.clone().sub(shoulder), wrist.clone().sub(elbow)];
    const bend = upper.clone().cross(lower);
    return {
      side, shoulder, bones: bones.slice(side > 0 ? 3 : 6), upper: upper.length(), lower: lower.length(),
      grip: turned(hold).sub(wrist), // from the wrist
      rest: { upper: frame(upper, bend).invert(), lower: frame(lower, bend).invert(), hand: frame(turned(along), turned(back)).invert() },
    };
  });
  const [turnA, turnB, twist] = [new Quaternion(), new Quaternion(), new Quaternion()];
  return {
    group, head: bones[2], neck: bones[1], eyes, inHead,
    face(blink, smile, brow) {
      head.morphTargetInfluences = [blink, smile, brow];
      lash.morphTargetInfluences = [blink];
    },
    hold(much) { fingers.morphTargetInfluences = [much]; },
    // The turn of a hand whose fingers go toward `way`, its back toward `out`.
    turn: (side, way, out) => frame(way, out).multiply(hand[side > 0 ? 0 : 1].rest.hand),
    // Puts what a hand holds at `goal`; the elbow bends toward `pole`.
    reach(side, goal, turn, pole) {
      const { shoulder, bones: [up, low, end], upper, lower, grip, rest } = hand[side > 0 ? 0 : 1];
      end.quaternion.copy(turn);
      end.position.copy(grip).applyQuaternion(turn).negate().add(goal);
      d.subVectors(end.position, shoulder);
      const far = Math.min(d.length(), 0.999 * (upper + lower));
      d.normalize();
      const lean = (far * far + upper * upper - lower * lower) / (2 * far);
      n.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
      at.copy(shoulder).addScaledVector(d, lean).addScaledVector(n, Math.sqrt(Math.max(0, upper * upper - lean * lean)));
      const [a, b] = [at.clone().sub(shoulder), end.position.clone().sub(at)];
      const bend = a.clone().cross(b);
      up.quaternion.copy(frame(a, bend)).multiply(rest.upper);
      low.position.copy(at);
      turnA.copy(frame(b, bend)).multiply(rest.lower);
      // The forearm follows half of the turn of the hand around itself.
      b.normalize();
      turnB.copy(turn).multiply(twist.copy(turnA).invert());
      const around = b.x * turnB.x + b.y * turnB.y + b.z * turnB.z;
      twist.set(b.x * around, b.y * around, b.z * around, turnB.w).normalize();
      if (twist.w < 0) twist.set(-twist.x, -twist.y, -twist.z, -twist.w);
      low.quaternion.identity().slerp(twist, 0.55).multiply(turnA);
    },
  };
}
