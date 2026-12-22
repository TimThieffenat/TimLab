// TDK InvenSense: smart glasses that switch on when someone puts them on, and off when they come off.
import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, DirectionalLight, DoubleSide, Euler, ExtrudeGeometry, Group,
  LatheGeometry, MeshPhysicalMaterial, Path, PointLight, Quaternion, RepeatWrapping, Shape, ShapeGeometry, SphereGeometry, TorusGeometry,
  TubeGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';
import { color, drawnTexture } from '../../demos/scene.js';
import { add, ease, mix, paint } from './parts.js';

const LOOP = 10; // seconds

function rounded(shape, width, height, radius) {
  const [x, y] = [width / 2, height / 2];
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y).quadraticCurveTo(x, -y, x, -y + radius);
  shape.lineTo(x, y - radius).quadraticCurveTo(x, y, x - radius, y);
  shape.lineTo(-x + radius, y).quadraticCurveTo(-x, y, -x, y - radius);
  shape.lineTo(-x, -y + radius).quadraticCurveTo(-x, -y, -x + radius, -y);
  return shape;
}

// Everything faces +z, towards the viewer. x is folded: both halves of the face are the same.
const bump = (x, y) => Math.exp(-(x * x + y * y));

// Pushes a point of a ball to where the skin is.
function skinAt(x, y, z) {
  const thin = 1 - 0.27 * ease(-y, 0.15, 1);
  let [px, py, pz] = [x * 0.72 * thin, y < 0 ? 0.08 + y * 1.0 : 0.08 + y * 0.88, z * 0.82 * (z > 0 ? 1 - 0.12 * ease(-y, 0.1, 1) : 1)];
  if (z > 0) {
    const w = Math.abs(px);
    const front = ease(z, 0.05, 0.45);
    const down = ease(-py, -0.14, 0.2); // along the nose
    pz += front * (
      -0.1 * bump((w - 0.28) / 0.15, (py - 0.06) / 0.1) + // eyes
      0.05 * bump((w - 0.24) / 0.2, (py - 0.22) / 0.07) + // brow
      (0.05 + 0.16 * down) * bump(px / (0.06 + 0.035 * down), 0) * (1 - ease(py, 0.08, 0.3)) * ease(py, -0.29, -0.19) +
      0.06 * bump((w - 0.095) / 0.045, (py + 0.205) / 0.05) + // sides of the nose
      0.045 * bump((w - 0.4) / 0.16, (py + 0.12) / 0.12) - // cheekbones
      0.03 * bump((w - 0.38) / 0.14, (py + 0.42) / 0.16) +
      0.05 * bump(px / 0.24, (py + 0.46) / 0.13) + // mouth
      0.03 * bump((w - 0.045) / 0.09, (py + 0.415) / 0.03) +
      0.04 * bump(px / 0.12, (py + 0.515) / 0.035) -
      0.035 * bump(px / 0.17, (py + 0.462) / 0.012) -
      0.02 * bump(px / 0.14, (py + 0.6) / 0.04) +
      0.07 * bump(px / 0.17, (py + 0.76) / 0.12) // chin
    );
  }
  return [px, py, pz];
}

function* sculpt(shape, wide = 180, high = 140) {
  const geometry = new SphereGeometry(1, wide, high);
  const points = geometry.attributes.position;
  for (let n = 0; n < points.count; n++) {
    if (n % 1000 === 0) yield;
    points.setXYZ(n, ...shape(points.getX(n), points.getY(n), points.getZ(n)));
  }
  yield;
  geometry.computeVertexNormals();
  // The first and last columns of the ball are the same line: without this it would show.
  const { normal } = geometry.attributes;
  for (let row = 0; row <= high; row++) {
    const [a, b] = [row * (wide + 1), row * (wide + 1) + wide];
    const sum = new Vector3().fromBufferAttribute(normal, a).add(new Vector3().fromBufferAttribute(normal, b)).normalize();
    for (const n of [a, b]) normal.setXYZ(n, sum.x, sum.y, sum.z);
  }
  return geometry;
}

// Short hair, combed back: a second skin, thick above the hairline and hidden under the first one below it.
function hairAt(x, y, z) {
  const [px, py, pz] = skinAt(x, y, z);
  const side = Math.abs(x);
  const line = mix(mix(-0.42, 0.24, ease(z, -0.45, 0.1)), 0.57 - 0.1 * side, ease(z, 0.1, 0.6)); // the neck, the ears, the forehead
  const inside = ease(y - line, -0.04, 0.12);
  const across = Math.atan2(x, 0.35 + y) * 34;
  const locks = 0.014 * Math.sin(across + 3 * Math.sin(z * 5)) + 0.009 * Math.sin(across * 2.3 + z * 9) + 0.02 * Math.sin(across * 0.31 + z * 4);
  const thick = inside * (0.06 + 0.12 * ease(y, 0.2, 0.9) + 0.05 * ease(z, 0.1, 0.7) * ease(y, 0.4, 0.8) + locks) - 0.03 * (1 - inside);
  return [px + x * thick, py + y * thick, pz + z * thick];
}

// A fine weave, for the clothes.
function weave(repeat) {
  const map = drawnTexture(64, (ctx) => {
    ctx.fillStyle = '#777';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 9;
    for (const x of [16, 48]) {
      for (let y = -32; y < 96; y += 32) {
        ctx.beginPath();
        ctx.moveTo(x - 14, y);
        ctx.quadraticCurveTo(x - 4, y + 20, x, y + 26);
        ctx.quadraticCurveTo(x + 4, y + 20, x + 14, y);
        ctx.stroke();
      }
    }
  });
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(...repeat);
  return map;
}
const cloth = (...repeat) => paint(color('--green').lerp(color('--night'), 0.6), { roughness: 0.95, bumpMap: weave(repeat), bumpScale: 1.2 });
const skinPaint = () => new MeshPhysicalMaterial({
  color: color('--steel').lerp(color('--mist'), 0.3), roughness: 0.55, sheen: 0.5, sheenRoughness: 0.5, sheenColor: color('--mist'),
});

function buildHead() {
  const person = new Group();
  const head = new Group();
  const skin = skinPaint();
  const dark = paint(color('--night').lerp(color('--ink'), 0.5), { roughness: 0.55 });
  const ball = new SphereGeometry(1, 48, 32);
  add(head, shapes.head, skin);
  add(head, shapes.hair, dark);
  const lids = [];
  const gazes = [];
  for (const side of [-1, 1]) {
    const ear = add(head, shapes.ear, skin, side * 0.725, -0.04, -0.05);
    ear.scale.set(side * 1.15, 1.15, 1.15);
    ear.rotation.set(-0.14, side * 0.42, side * -0.1); // its back stands away from the head

    const eye = new Group();
    const gaze = new Group(); // what turns under the lids
    eye.add(gaze);
    gazes.push(gaze);
    add(gaze, ball, paint(0xe9efec, { roughness: 0.15 })).scale.setScalar(0.112);
    add(gaze, new SphereGeometry(0.114, 32, 16, 0, 2 * Math.PI, 0, 0.5), paint(color('--green').lerp(color('--night'), 0.3), { roughness: 0.15 })).rotation.x = Math.PI / 2;
    add(gaze, new SphereGeometry(0.1155, 32, 12, 0, 2 * Math.PI, 0, 0.24), paint(color('--ink'), { roughness: 0.1 })).rotation.x = Math.PI / 2;
    const half = new SphereGeometry(0.123, 40, 20, 0, 2 * Math.PI, 0, Math.PI / 2);
    const upper = add(eye, half, skin);
    add(eye, half, skin).rotation.x = Math.PI + 0.42;
    add(upper, new TorusGeometry(0.1235, 0.006, 8, 40, Math.PI), dark).rotation.x = Math.PI / 2; // lashes
    eye.position.set(side * 0.28, 0.05, 0.615);
    head.add(eye);
    lids.push(upper);

    const brow = new CatmullRomCurve3([[0.13, 0.2, 0.75], [0.27, 0.255, 0.725], [0.42, 0.215, 0.62]].map(([x, y, z]) => new Vector3(side * x, y, z)));
    add(head, new TubeGeometry(brow, 24, 0.022, 10), dark).scale.y = 1.05;
  }
  // Neck and shoulders, turned on a wheel and flattened.
  const turned = (points, flat, material, y, z) => {
    const curve = new CatmullRomCurve3(points.map(([r, h]) => new Vector3(r, h, 0)));
    const mesh = add(person, new LatheGeometry(curve.getPoints(60).map(({ x, y: h }) => new Vector2(Math.max(0, x), h)), 96), material, 0, y, z);
    mesh.scale.z = flat;
    material.side = DoubleSide;
    return mesh;
  };
  turned([[0.37, -0.9], [0.335, -0.55], [0.32, -0.2], [0.34, 0.15]], 0.95, skinPaint(), -0.72, -0.14).rotation.x = 0.1;
  turned([[1.5, -2], [1.46, -1.1], [1.3, -0.62], [0.95, -0.3], [0.6, -0.1], [0.43, 0.05]], 0.6, cloth(60, 26), -1.2, -0.14);
  const collar = add(person, new TorusGeometry(0.42, 0.065, 20, 96), cloth(90, 3), 0, -1.13, -0.14);
  collar.rotation.x = Math.PI / 2 - 0.08;
  collar.scale.set(1, 0.86, 1.3);
  person.add(head);
  return { person, head, lids, gazes };
}

// What the glasses show: a level line, a ring and the signal of a gesture.
function screen() {
  const map = drawnTexture(256, (ctx) => {
    ctx.fillStyle = '#4a4a4a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(74, 128, 34, 0.4, 5.4);
    ctx.stroke();
    ctx.beginPath();
    for (let x = 124; x < 232; x += 2) ctx.lineTo(x, 128 + 30 * Math.sin((x - 124) / 7) * Math.exp(-(((x - 176) / 26) ** 2)));
    ctx.stroke();
    ctx.globalAlpha = 0.5;
    ctx.fillRect(124, 186, 0, 0);
    for (let n = 0; n < 6; n++) ctx.strokeRect(126 + n * 18, 194, 8, 3);
  });
  map.repeat.set(1 / 0.49, 1 / 0.33);
  map.offset.set(0.5, 0.5);
  return map;
}

function buildGlasses() {
  const glasses = new Group();
  const frame = new MeshPhysicalMaterial({ color: color('--ink'), roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  const steel = paint(color('--steel'), { roughness: 0.3, metalness: 0.8 });
  const lens = new MeshPhysicalMaterial({
    color: color('--night'), transparent: true, opacity: 0.4, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, side: DoubleSide,
    emissive: color('--sun'), emissiveIntensity: 0, emissiveMap: screen(),
  });
  const led = paint(color('--ink'), { emissive: color('--sun'), emissiveIntensity: 0 });
  const outline = rounded(new Shape(), 0.58, 0.42, 0.15);
  outline.holes.push(rounded(new Path(), 0.48, 0.32, 0.11));
  const bevel = { bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 5, curveSegments: 24 };
  const rim = new ExtrudeGeometry(outline, { depth: 0.045, ...bevel });
  const glass = new ShapeGeometry(rounded(new Shape(), 0.49, 0.33, 0.11), 24);
  // An arm seen from the side: it gets thinner, then bends behind the ear.
  const side = new Shape();
  side.moveTo(0, 0.055).lineTo(0.8, 0.045).quadraticCurveTo(0.98, 0.03, 1.02, -0.18);
  side.quadraticCurveTo(1.0, -0.23, 0.95, -0.18).quadraticCurveTo(0.92, -0.05, 0.78, -0.03).lineTo(0, -0.055);
  const branch = new ExtrudeGeometry(side, { depth: 0.032, ...bevel }).rotateY(Math.PI / 2).translate(-0.016, 0, 0);
  for (const way of [-1, 1]) {
    add(glasses, rim, frame, way * 0.34, 0, 0);
    add(glasses, glass, lens, way * 0.34, 0, 0.03).castShadow = false;
    add(glasses, new RoundedBoxGeometry(0.14, 0.09, 0.07, 4, 0.025), frame, way * 0.665, 0.08, 0.02);
    add(glasses, branch, frame, way * 0.72, 0.08, 0);
    add(glasses, new CylinderGeometry(0.014, 0.014, 0.1, 16), steel, way * 0.7, 0.08, -0.025); // hinge
    add(glasses, new RoundedBoxGeometry(0.02, 0.03, 0.24, 3, 0.009), led, way * 0.752, 0.085, -0.24);
    const pad = add(glasses, new SphereGeometry(1, 24, 16), steel, way * 0.095, -0.07, -0.05);
    pad.scale.set(0.014, 0.05, 0.03);
    pad.rotation.y = way * 0.5;
    // A tiny camera in each corner.
    add(glasses, new CylinderGeometry(0.02, 0.02, 0.02, 24), steel, way * 0.665, 0.085, 0.055).rotation.x = Math.PI / 2;
    add(glasses, new CylinderGeometry(0.012, 0.012, 0.024, 24), led, way * 0.665, 0.085, 0.056).rotation.x = Math.PI / 2;
  }
  const bridge = new CatmullRomCurve3([[-0.09, 0.05, 0.02], [0, 0.085, 0.035], [0.09, 0.05, 0.02]].map((point) => new Vector3(...point)));
  add(glasses, new TubeGeometry(bridge, 20, 0.03, 14), frame);
  return { glasses, lens, led };
}

// Melts bones into one smooth skin. A bone is [from, to, thickness at each end]; the bones of a group melt together softly
// (`soft`), the groups between them a little less, so that two fingers side by side stay two fingers.
const blend = (a, b, soft) => {
  const h = Math.max(soft - Math.abs(a - b), 0) / soft;
  return Math.min(a, b) - h * h * soft * 0.25;
};
function* melt(groups, middle, reach, cells) {
  const cubes = new MarchingCubes(cells, undefined, false, false, 60000);
  cubes.isolation = 0;
  const ready = groups.map(({ bones, soft, join }) => ({
    soft,
    join,
    bones: bones.map(([a, b, ra, rb]) => {
      const way = b.map((value, i) => value - a[i]);
      return { a, way, long: way.reduce((sum, value) => sum + value * value, 0), ra, rb };
    }),
  }));
  const place = (n, axis) => ((n - cells / 2) / (cells / 2)) * reach + middle[axis];
  // How far a point is from the skin, below 0 inside.
  function distance(x, y, z) {
    let all = 9;
    for (const { bones, soft, join } of ready) {
      let near = 9;
      for (const { a, way, long, ra, rb } of bones) { // no list and no hypot() here: too slow, this runs millions of times
        const dx = x - a[0];
        const dy = y - a[1];
        const dz = z - a[2];
        const along = Math.min(1, Math.max(0, (dx * way[0] + dy * way[1] + dz * way[2]) / long));
        const ex = dx - way[0] * along;
        const ey = dy - way[1] * along;
        const ez = dz - way[2] * along;
        near = blend(near, Math.sqrt(ex * ex + ey * ey + ez * ez) - mix(ra, rb, along), soft);
      }
      all = blend(all, near, join);
    }
    return all;
  }
  // By blocks: most of them are far from the skin, and one measure is enough.
  const BLOCK = 4;
  const far = ((2 * reach) / cells) * BLOCK;
  for (let k = 0; k < cells; k += BLOCK) for (let j = 0; j < cells; j += BLOCK) for (let i = 0; i < cells; i += BLOCK) {
    if (i === 0) yield;
    const center = distance(place(i + BLOCK / 2, 0), place(j + BLOCK / 2, 1), place(k + BLOCK / 2, 2));
    for (let c = k; c < k + BLOCK; c++) for (let b = j; b < j + BLOCK; b++) for (let a = i; a < i + BLOCK; a++) {
      cubes.field[(c * cells + b) * cells + a] = Math.abs(center) > far ? -center : -distance(place(a, 0), place(b, 1), place(c, 2));
    }
  }
  yield;
  cubes.update();
  yield;
  const index = cubes.indexArray.slice(0, cubes.geometry.drawRange.count);
  const smooth = new BufferGeometry();
  smooth.setIndex(new BufferAttribute(index, 1));
  smooth.setAttribute('position', new BufferAttribute(cubes.positionArray.slice(0, (index.reduce((a, b) => Math.max(a, b), 0) + 1) * 3), 3));
  smooth.scale(reach, reach, reach).translate(...middle);
  smooth.computeVertexNormals();
  cubes.geometry.dispose();
  return smooth;
}
// Bones that follow a line of points, each with its thickness: [x, y, z, thickness].
const chain = (...points) => points.slice(1).map((b, n) => [points[n].slice(0, 3), b.slice(0, 3), points[n][3], b[3]]);

// An ear seen from its side: z goes to the face, x comes out of the head. The rim, the fold inside it, the small flap
// in front of the hole and the lobe stand on a thin dish.
const EAR = [
  { soft: 0.07, join: 0.02, bones: [ // the dish
    ...chain([-0.02, 0.12, -0.02, 0.036], [-0.026, 0.04, -0.02, 0.042], [-0.03, -0.04, -0.01, 0.042], [-0.016, -0.12, 0.0, 0.036]),
    ...chain([-0.014, 0.09, -0.06, 0.032], [-0.014, 0, -0.07, 0.032], [-0.014, -0.07, -0.045, 0.032]),
    ...chain([-0.02, 0.1, 0.03, 0.034], [-0.034, 0, 0.035, 0.036], [-0.026, -0.09, 0.03, 0.034]),
  ] },
  { soft: 0.05, join: 0.02, bones: chain( // the rim, down to the lobe
    [0.0, 0.03, 0.055, 0.017], [0.018, 0.09, 0.066, 0.02], [0.026, 0.145, 0.042, 0.023], [0.03, 0.17, 0, 0.024], [0.034, 0.165, -0.048, 0.024],
    [0.036, 0.13, -0.085, 0.024], [0.036, 0.07, -0.104, 0.023], [0.034, 0.005, -0.1, 0.022], [0.028, -0.055, -0.08, 0.022], [0.022, -0.11, -0.05, 0.026],
    [0.016, -0.15, -0.012, 0.034], [0.006, -0.14, 0.025, 0.03],
  ) },
  { soft: 0.04, join: 0.024, bones: chain( // the fold
    [0.006, 0.11, 0.0, 0.016], [0.014, 0.06, -0.042, 0.019], [0.018, 0, -0.054, 0.02], [0.016, -0.05, -0.04, 0.02], [0.012, -0.085, -0.005, 0.02],
  ) },
  { soft: 0.04, join: 0.03, bones: chain([-0.004, 0, 0.062, 0.022], [0.012, -0.035, 0.05, 0.024], [-0.002, -0.075, 0.052, 0.022]) }, // the flap
];

// A right hand that holds something running along z at its origin: the index and the middle finger come over it from outside,
// the thumb stays inside, the two other fingers are at rest. The palms face each other, so the thumb is on the side of the face (-z).
const FINGERS = [
  [[0.19, -0.3, -0.145, 0.054], [0.205, -0.09, -0.135, 0.049], [0.13, 0.05, -0.12, 0.043], [0.045, 0.072, -0.11, 0.036]],
  [[0.205, -0.275, -0.045, 0.056], [0.222, -0.055, -0.04, 0.051], [0.14, 0.078, -0.032, 0.044], [0.05, 0.085, -0.026, 0.037]],
  [[0.2, -0.29, 0.052, 0.053], [0.24, -0.09, 0.06, 0.048], [0.185, 0.045, 0.066, 0.042], [0.105, 0.075, 0.068, 0.035]],
  [[0.18, -0.335, 0.14, 0.046], [0.228, -0.18, 0.156, 0.041], [0.205, -0.065, 0.166, 0.036], [0.15, -0.01, 0.17, 0.03]],
];
const THUMB = [[0.14, -0.6, -0.075, 0.07], [0.05, -0.42, -0.165, 0.062], [-0.03, -0.22, -0.155, 0.05], [-0.052, -0.05, -0.105, 0.039]];
const HAND = [
  { soft: 0.09, join: 0.03, bones: [
    ...FINGERS.map(([knuckle], n) => [[0.165, -0.64, [-0.035, 0, 0.035, 0.06][n]], knuckle.slice(0, 3), 0.075, knuckle[3] + 0.006]),
    ...chain([0.165, -0.62, 0.012, 0.088], [0.165, -0.82, 0.016, 0.076]), // wrist
  ] },
  ...FINGERS.map((points) => ({ soft: 0.03, join: 0.022, bones: chain(...points) })),
  { soft: 0.04, join: 0.05, bones: chain(...THUMB) },
];
const HAND_SIZE = 1.18;
const WRIST = new Vector3(0.165, -0.8, 0.016).multiplyScalar(HAND_SIZE);

function buildHands() {
  const skin = skinPaint();
  const nail = skin.clone();
  nail.color.lerp(color('--mist'), 0.6);
  nail.roughness = 0.3;
  return [-1, 1].map((side) => {
    const hand = new Group();
    const shape = new Group(); // the left hand is the right one in a mirror
    shape.scale.set(side * HAND_SIZE, HAND_SIZE, HAND_SIZE);
    add(shape, shapes.hand, skin);
    for (const [points, out] of [...FINGERS.map((points) => [points, 1]), [THUMB, -1]]) {
      const [[ax, ay], [bx, by, bz, thick]] = points.slice(-2);
      const turn = Math.atan2(by - ay, bx - ax);
      const tip = add(shape, new SphereGeometry(1, 24, 16), nail, bx + out * Math.sin(turn) * thick * 0.86, by - out * Math.cos(turn) * thick * 0.86, bz);
      tip.scale.set(thick * 0.85, thick * 0.24, thick * 0.68);
      tip.rotation.z = turn;
    }
    hand.add(shape);
    return { side, hand };
  });
}

export const still = 4.6;
export const size = 4;
export const light = { bloom: 0.3, daylight: 0.6 };

const UP = new Vector3(0, 1, 0);
const GRIP = new Vector3(0.72, 0.08, -0.24); // where a hand holds the glasses
const HELD = { at: new Vector3(0, -0.98, 1.5), turn: new Quaternion().setFromEuler(new Euler(0.42, 0, 0.06)) };

// The shapes that take long to compute.
const shapes = {};
export function* prepare() {
  shapes.head = yield* sculpt(skinAt);
  yield;
  shapes.hair = yield* sculpt(hairAt);
  yield;
  shapes.ear = yield* melt(EAR, [0, 0, -0.02], 0.24, 64);
  shapes.hand = yield* melt(HAND, [0.09, -0.42, 0], 0.62, 80);
}

export function create({ scene, sun, look }) {
  const { person, head, lids, gazes } = buildHead();
  const { glasses, lens, led } = buildGlasses();
  person.add(glasses);
  const glow = new PointLight(color('--sun'), 0, 4);
  glow.position.set(0, -0.45, 0.4);
  glasses.add(glow);
  const sleeve = cloth(14, 26);
  const cuffs = cloth(24, 2);
  const limbs = buildHands().map(({ side, hand }) => {
    const arm = add(person, new CylinderGeometry(0.155, 0.26, 2, 40), sleeve);
    const cuff = add(person, new TorusGeometry(0.142, 0.042, 14, 40).scale(1, 1, 1.6).rotateX(Math.PI / 2), cuffs);
    person.add(hand);
    return { side, hand, arm, cuff, rest: new Vector3(side * 1.25, -2.9, 1.1), elbow: new Vector3(side * 1.5, -3.3, 0.7) };
  });
  person.position.set(2, 0.32, 2);
  scene.add(person);
  // A photo studio: a large light in front, on the left, and a thin one behind that draws the outline.
  sun.position.set(-1.2, 6.5, 7.5);
  sun.target.position.set(2, 0, 2);
  sun.intensity = 2.1;
  sun.shadow.radius = 5;
  const rim = new DirectionalLight(color('--mist'), 2.2);
  rim.position.set(6, 4, -3);
  rim.target = person;
  scene.add(rim);
  scene.background = drawnTexture(512, (ctx) => {
    const wall = ctx.createRadialGradient(256, 230, 20, 256, 230, 360);
    const css = getComputedStyle(document.documentElement);
    wall.addColorStop(0, css.getPropertyValue('--night'));
    wall.addColorStop(1, css.getPropertyValue('--ink'));
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 512, 512);
  });
  scene.background.colorSpace = 'srgb';
  look(2, 2, 5.5, 1.5);

  const [grip, wrist, way] = [new Vector3(), new Vector3(), new Vector3()];
  return (seconds) => {
    const t = seconds % LOOP;
    // The way of the glasses: 0 in the hands, 1 in front of the eyes, then `on` slides them over the ears.
    const near = ease(t, 0.7, 2) - ease(t, 8.1, 9.3);
    const on = ease(t, 1.9, 2.8) - ease(t, 7.3, 8.2);
    const light = ease(t, 2.9, 3.4) * (1 - ease(t, 7.1, 7.4));
    const free = ease(t, 2.9, 3.7) * (1 - ease(t, 6.2, 7.1)); // the hands let go, and come back

    // Looks down at the glasses in the hands, then around once they are on.
    const around = ease(t, 3.6, 4.2) * (1 - ease(t, 5.9, 6.5));
    head.rotation.set(0.3 * (1 - near) + around * 0.07 * Math.sin((t - 3.6) * 4.2), around * 0.32 * Math.sin((t - 3.6) * 2.1), 0);
    const blink = [2.6, 5.2, 8.6].some((at) => Math.abs(t - at) < 0.07);
    for (const lid of lids) lid.rotation.x = blink ? 1.15 : -0.18 + 0.5 * (1 - near); // half closed when looking down
    for (const gaze of gazes) gaze.rotation.x = 0.42 * (1 - near);

    glasses.position.set(0, 0.05, mix(1.85, 0.86, on)).applyQuaternion(head.quaternion);
    glasses.position.lerpVectors(HELD.at, glasses.position, near);
    glasses.quaternion.slerpQuaternions(HELD.turn, head.quaternion, near);
    lens.emissiveIntensity = light * (1.05 + 0.1 * Math.sin(seconds * 3));
    lens.opacity = mix(0.4, 0.6, light);
    led.emissiveIntensity = light * 3;
    glow.intensity = light * 0.45;

    glasses.updateMatrix();
    for (const { side, hand, arm, cuff, rest, elbow } of limbs) {
      grip.set(side * GRIP.x, GRIP.y, GRIP.z).applyMatrix4(glasses.matrix);
      hand.position.lerpVectors(grip, rest, free);
      hand.quaternion.copy(glasses.quaternion);
      // The forearm goes from the elbow to the wrist.
      wrist.copy(WRIST).setX(side * WRIST.x).applyQuaternion(hand.quaternion).add(hand.position);
      way.subVectors(wrist, elbow);
      arm.position.copy(elbow).addScaledVector(way, 0.5);
      arm.scale.y = way.length() / 2;
      arm.quaternion.setFromUnitVectors(UP, way.normalize());
      cuff.position.copy(wrist);
      cuff.quaternion.copy(arm.quaternion);
    }
    person.rotation.y = 0.42 + 0.12 * Math.sin((seconds / LOOP) * 2 * Math.PI);
  };
}
