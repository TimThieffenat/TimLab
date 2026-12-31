// The soldier, the same in every game: the one who runs in Bullseye, and who learns to walk in Walker. Its armor is the one of
// the arms that hold the carbine.
//   const soldier = buildSoldier({ armed: true });    1.8 meters tall, its feet at y = 0, it looks toward -z
//   scene.add(soldier.body);
//   soldier.pose(elapsed, { ahead, side, pitch, air });   it runs: speeds from -1 to 1, pitch in radians, air when it jumps
//   soldier.kick();                                   at each shot. soldier.muzzle is the end of the barrel
// Without the carbine, whoever draws it moves its parts, each around its joint: trunk (its origin is between the hips), head,
// look (what shines in its visor, scale.y = 0.1 to shut it), arms [{ upper, lower }] and legs [{ thigh, shin, foot }], left first.
import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { calm } from '../../calm.js';
import { buildCarbine } from '../bullseye/weapon.js';
import { add, blend, merged } from '../parts.js';
import { addGlove, armor, sleeve, soft, STRAIGHT, tube, WRIST } from './armor.js';

const [UPPER, LOWER] = [0.28, 0.26]; // of the arm
const SHOULDER = [0.205, 0.49, 0.005];
const NECK = 0.62;
const LEG = { thigh: 0.45, shin: 0.45, foot: 0.18 };

// ---- Rounded shapes: slices [y, half width, half depth, how far back] from the bottom to the top ----
const TORSO = [[-0.13, 0.05, 0.05, 0], [-0.1, 0.115, 0.09, 0], [-0.03, 0.152, 0.112, 0.004], [0.05, 0.15, 0.108, 0.002], [0.14, 0.13, 0.096, 0], [0.22, 0.138, 0.102, -0.002], [0.33, 0.166, 0.12, 0], [0.42, 0.176, 0.122, 0.004], [0.5, 0.155, 0.1, 0.01], [0.55, 0.09, 0.075, 0.012], [0.59, 0.06, 0.062, 0.008], [0.7, 0.056, 0.06, 0]];
const HELMET = [[0.004, 0.03, 0.045, -0.005], [0.01, 0.064, 0.092, -0.014], [0.045, 0.084, 0.119, -0.017], [0.1, 0.1, 0.131, -0.009], [0.16, 0.106, 0.136, 0], [0.215, 0.096, 0.122, 0.005], [0.255, 0.068, 0.086, 0.007], [0.269, 0.045, 0.057, 0.007], [0.277, 0.024, 0.03, 0.007], [0.28, 0, 0, 0.007]];
const PAD = [[-0.062, 0, 0, 0], [-0.05, 0.037, 0.037, 0], [-0.03, 0.055, 0.055, 0], [0, 0.063, 0.063, 0], [0.03, 0.055, 0.055, 0], [0.05, 0.037, 0.037, 0], [0.062, 0, 0, 0]]; // on the shoulder
const FLAT = 2 / 2.5; // 1 would be an ellipse, less is closer to a box

function slice(shape, y) {
  const above = shape.findIndex((one) => one[0] > y);
  const n = above < 0 ? shape.length - 2 : Math.max(0, above - 1);
  const at = (k) => shape[Math.max(0, Math.min(shape.length - 1, k))];
  const [a, b, c, d] = [at(n - 1), at(n), at(n + 1), at(n + 2)];
  const t = Math.max(0, Math.min(1, (y - b[0]) / (c[0] - b[0])));
  // A smooth line through the slices.
  return [1, 2, 3].map((k) => {
    const [from, to] = [((c[k] - a[k]) / (c[0] - a[0])) * (c[0] - b[0]), ((d[k] - b[k]) / (d[0] - b[0])) * (c[0] - b[0])];
    return (2 * t ** 3 - 3 * t ** 2 + 1) * b[k] + (t ** 3 - 2 * t ** 2 + t) * from + (3 * t ** 2 - 2 * t ** 3) * c[k] + (t ** 3 - t ** 2) * to;
  });
}

// Its point at a height and an angle, 0 in front and positive to the right.
function on(shape, angle, y) {
  const [wide, deep, back] = slice(shape, y);
  const bend = (value) => Math.sign(value) * Math.abs(value) ** FLAT;
  return new Vector3(wide * bend(Math.sin(angle)), y, back - deep * bend(Math.cos(angle)));
}

function surface(columns, rows, place) {
  const [points, spots, corners] = [[], [], []];
  for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
    points.push(...place(column / columns, row / rows).toArray());
    spots.push(column / columns, row / rows);
    if (row === rows || column === columns) continue;
    const [a, b] = [row * (columns + 1) + column, (row + 1) * (columns + 1) + column];
    corners.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3)).setAttribute('uv', new Float32BufferAttribute(spots, 2)).setIndex(corners);
  geometry.computeVertexNormals();
  return geometry;
}

// The whole shape. It is closed behind, where both sides of the seam get the same light.
function round(shape, columns = 48, rows = 40) {
  const [low, high] = [shape[0][0], shape.at(-1)[0]];
  const geometry = surface(columns, rows, (u, v) => on(shape, (u * 2 - 1) * Math.PI, low + ((high - low) * (1 - Math.cos(Math.PI * v))) / 2));
  const { normal } = geometry.attributes;
  for (let row = 0; row <= rows; row++) {
    const [a, b] = [row * (columns + 1), row * (columns + 1) + columns];
    const middle = new Vector3().fromBufferAttribute(normal, a).add(new Vector3().fromBufferAttribute(normal, b)).normalize();
    for (const n of [a, b]) normal.setXYZ(n, ...middle);
  }
  return geometry;
}

// A plate that follows the shape, from one angle and height to others, with rounded edges and corners.
function plate(shape, [from, to], [low, high], { thick = 0.012, edge = 0.009, corner = 0.022 } = {}) {
  const middle = (low + high) / 2;
  const wide = on(shape, from, middle).distanceTo(on(shape, to, middle)) * 1.08;
  const tall = high - low;
  const dense = (share) => share - 0.11 * Math.sin(2 * Math.PI * share); // more points near the edges
  return surface(30, 22, (u, v) => {
    const [a, y] = [from + (to - from) * dense(u), low + tall * dense(v)];
    const [dx, dy] = [corner - Math.min(dense(u), 1 - dense(u)) * wide, corner - Math.min(dense(v), 1 - dense(v)) * tall];
    const inside = corner - Math.hypot(Math.max(0, dx), Math.max(0, dy)) - Math.min(0, Math.max(dx, dy));
    const lift = inside <= 0 ? -0.006 : thick * Math.sqrt(1 - (1 - Math.min(1, inside / edge)) ** 2);
    const point = on(shape, a, y);
    const [e, f] = [on(shape, a + 0.01, y).sub(on(shape, a - 0.01, y)), on(shape, a, y + 0.002).sub(on(shape, a, y - 0.002))];
    return point.addScaledVector(f.cross(e).normalize(), lift);
  });
}
const belt = (shape, low, high, thick) => surface(48, 6, (u, v) => {
  const point = on(shape, (u * 2 - 1) * Math.PI, low + (high - low) * v);
  const [, , back] = slice(shape, point.y);
  const out = new Vector3(point.x, 0, point.z - back);
  return point.addScaledVector(out.normalize(), thick * Math.sin(Math.PI * Math.min(1, v)) ** 0.35 - 0.002);
});

const both = (make) => [-1, 1].flatMap(make);
const ball = (size) => new SphereGeometry(size, 24, 18);
const disc = (size, wide, x, y, z) => tube(wide / 2, -wide / 2, size, 0, 0).rotateY(Math.PI / 2).translate(x, y, z);
// A sleeve that hangs from the joint of its wide end, its large plates ahead, or toward turn.
const hang = (long, wide, thin, turn = 0) => sleeve(long, wide, thin).map(([name, shapes]) => [name, shapes.map((shape) => shape.rotateX(-Math.PI / 2).translate(0, -long, 0).rotateY(turn))]);

// A leg of any length, its parts hanging from the hip, the knee and the heel, which is on the ground. outside: the side where its
// joints shine, 1 for the right. thin: one that ends in a point.
export function buildLeg(materials, { thigh, shin, foot }, outside, thin = false) {
  const joint = (size, wide) => [['rubber', [disc(size, wide, 0, 0, 0)]], ['light', [new TorusGeometry(size * 0.6, 0.007, 8, 28).rotateY(Math.PI / 2).translate(outside * wide / 2, 0, 0)]]];
  if (thin) return [
    group(materials, [...hang(thigh, 0.05, 0.036), ...joint(0.058, 0.125)]),
    group(materials, [...hang(shin - 0.02, 0.044, 0.012), ...joint(0.05, 0.115)]),
    group(materials, [['dark', [soft(0.03, 0.03, foot + 0.03, 0, 0.016, -foot / 2, 0.012)]]]),
  ];
  const size = Math.min(1, 0.55 + thigh); // short legs are thinner
  const long = foot + 0.13;
  return [
    group(materials, [...hang(thigh, 0.086 * size, 0.058 * size), ['plate', [soft(0.085 * size, 0.42 * thigh, 0.022, 0, -0.5 * thigh, 0.066 * size, 0.009), ...both((side) => soft(0.022, 0.5 * thigh, 0.092 * size, side * 0.07 * size, -0.49 * thigh, 0.002, 0.009))]], ...joint(0.07 * size, 0.17 * size), ['dark', [ball(0.082 * size)]]]),
    group(materials, [...hang(shin - 0.07, 0.066 * size, 0.043 * size), ['plate', [soft(0.066 * size, 0.42 * shin, 0.022, 0, -0.42 * shin, 0.054 * size, 0.009), ...both((side) => soft(0.02, 0.4 * shin, 0.072 * size, side * 0.054 * size, -0.4 * shin, 0.004, 0.008))]], ...joint(0.056 * size, 0.135 * size),
      ['dark', [ball(0.06 * size)]], ['plate', [soft(0.085 * size, 0.1 * size, 0.03, 0, 0.004, -0.055 * size, 0.013)]]]), // the knee
    group(materials, [
      ['dark', [soft(0.084, 0.13, 0.1, 0, 0.09, 0.004, 0.03), soft(0.09, 0.07, long - 0.01, 0, 0.056, 0.05 - long / 2, 0.028)]],
      ['plate', [soft(0.08, 0.05, 0.08, 0, 0.072, 0.012 - foot, 0.02), soft(0.07, 0.06, 0.03, 0, 0.075, 0.052, 0.013), ...both((side) => soft(0.016, 0.034, 0.1, side * 0.042, 0.062, -0.07, 0.007))]],
      ['rubber', [soft(0.1, 0.03, long, 0, 0.015, 0.055 - long / 2, 0.012), soft(0.092, 0.018, 0.108, 0, 0.115, 0.004, 0.008)]],
    ]),
  ];
}

// Shapes by material: one mesh for each.
function group(materials, pieces) {
  const parent = new Group();
  for (const name of new Set(pieces.map(([one]) => one))) {
    const mesh = add(parent, merged(pieces.filter(([one]) => one === name).flatMap(([, shapes]) => shapes)), materials[name]);
    if (name === 'light') mesh.castShadow = false;
  }
  return parent;
}

export function buildSoldier({ armed = false, legs: withLegs = true, materials = armor() } = {}) {
  const body = new Group();
  const trunk = group(materials, [
    ['dark', [round(TORSO)]],
    ['plate', [
      ...both((side) => [
        plate(TORSO, side < 0 ? [-1.25, -0.035] : [0.035, 1.25], [0.305, 0.475]), // the chest
        plate(TORSO, side < 0 ? [0.04 - Math.PI, -1.85] : [1.85, Math.PI - 0.04], [0.29, 0.5]), // the shoulder blades
        plate(TORSO, side < 0 ? [-1.95, -1.1] : [1.1, 1.95], [-0.085, 0.022], { corner: 0.03 }), // the hips
        plate(TORSO, side < 0 ? [-3.08, -2.1] : [2.1, 3.08], [-0.075, 0.022], { corner: 0.03 }),
        plate(TORSO, side < 0 ? [-1.75, -0.95] : [0.95, 1.75], [0.135, 0.255], { thick: 0.009 }), // the ribs
      ]),
      plate(TORSO, [-0.72, 0.72], [0.215, 0.285], { thick: 0.01, corner: 0.016 }), plate(TORSO, [-0.66, 0.66], [0.135, 0.2], { thick: 0.01, corner: 0.016 }), // the belly
      plate(TORSO, [-0.5, 0.5], [-0.095, 0.022], { corner: 0.03 }),
    ]],
    ['rubber', [belt(TORSO, 0.045, 0.092, 0.013), belt(TORSO, 0.575, 0.61, 0.012), ...[0, 1, 2, 3].map((n) => soft(0.034, 0.045, 0.03, 0, 0.13 + 0.055 * n, 0.105 + 0.004 * n, 0.01))]], // with the spine
    ['light', [soft(0.05, 0.007, 0.006, 0, 0.069, -0.1235, 0.0025), soft(0.007, 0.085, 0.006, 0, 0.39, 0.134, 0.0025)]],
  ]);
  if (withLegs) trunk.position.y = LEG.thigh + LEG.shin;
  body.add(trunk);

  const head = group(materials, [
    ['plate', [round(HELMET, 56, 44), plate(HELMET, [-0.62, 0.62], [0.018, 0.072], { thick: 0.012, corner: 0.018 }), plate(HELMET, [-0.3, 0.3], [0.2, 0.262], { thick: 0.007, corner: 0.02 })]],
    ['glass', [plate(HELMET, [-1.32, 1.32], [0.09, 0.182], { thick: 0.007, edge: 0.008, corner: 0.03 })]],
    ['rubber', [disc(0.034, 0.226, 0, 0.115, 0.02), plate(HELMET, [2.2, 2 * Math.PI - 2.2], [0.03, 0.085], { thick: 0.008 })]],
    ['dark', [disc(0.022, 0.236, 0, 0.115, 0.02)]],
  ]);
  head.position.y = NECK;
  const look = new Group();
  look.position.y = 0.138;
  look.add(group(materials, [['light', [plate(HELMET, [-0.86, 0.86], [0.125, 0.151], { thick: 0.0095, edge: 0.004, corner: 0.012 }).translate(0, -0.138, 0)]]]));
  head.add(look);
  trunk.add(head);

  const arms = [-1, 1].map((side) => {
    const upper = group(materials, [...hang(UPPER, 0.054, 0.042, side * -Math.PI / 2), ['dark', [ball(0.062)]], ['plate', [plate(PAD, [side * Math.PI / 2 - 1.45, side * Math.PI / 2 + 1.45], [-0.034, 0.053], { thick: 0.014, corner: 0.02 })]]]);
    const lower = group(materials, [...hang(LOWER, 0.05, 0.034, side * -Math.PI / 2), ['dark', [ball(0.05)]]]);
    upper.position.set(side * SHOULDER[0], SHOULDER[1], SHOULDER[2]);
    lower.position.y = -UPPER;
    upper.add(lower);
    trunk.add(upper);
    if (!armed) lower.add(fist(side, materials.leather));
    return { side, upper, lower };
  });
  const legs = !withLegs ? [] : [-1, 1].map((side) => {
    const [thigh, shin, foot] = buildLeg(materials, LEG, side);
    thigh.position.set(side * 0.095, LEG.thigh + LEG.shin, 0);
    shin.position.y = -LEG.thigh;
    foot.position.y = -LEG.shin;
    thigh.add(shin);
    shin.add(foot);
    body.add(thigh);
    return { side, thigh, shin, foot };
  });
  const soldier = { body, trunk, head, look, arms, legs, materials };
  return armed ? Object.assign(soldier, arm(soldier)) : soldier;
}

// The glove at the end of an arm that hangs: the thumb ahead, the palm toward the body.
function fist(side, leather) {
  const [hand, sided] = [new Group(), new Group()];
  addGlove(sided, side, leather);
  hand.add(sided);
  const frame = (elbow, thumb) => {
    const across = new Vector3().crossVectors(elbow, thumb).normalize();
    return new Matrix4().makeBasis(elbow, across, new Vector3().crossVectors(elbow, across));
  };
  const turn = frame(new Vector3(0, 1, 0), new Vector3(0, 0, -1)).multiply(frame(new Vector3(side * STRAIGHT[0], STRAIGHT[1], STRAIGHT[2]).normalize(), new Vector3(0, 0, -1)).transpose());
  hand.quaternion.setFromRotationMatrix(turn);
  hand.position.set(side * WRIST[0], WRIST[1], WRIST[2]).applyQuaternion(hand.quaternion).negate().add(new Vector3(0, -LOWER, 0));
  return hand;
}

// ---- With the carbine: the arms follow it, and the legs run ----
const DOWN = new Vector3(0, -1, 0);
function arm({ body, trunk, head, arms, legs, materials }) {
  const { body: carbine, muzzle, wrists } = buildCarbine(materials);
  carbine.traverse((part) => { part.castShadow = part.isMesh; });
  const aim = new Group(); // turns around the shoulders
  aim.position.set(0.085, SHOULDER[1] + 0.055, 0);
  aim.add(carbine);
  trunk.add(aim);

  // Bends each arm so that its wrist is where the glove is. Its elbow goes down and out.
  const [target, pole, elbow, turn] = [new Vector3(), new Vector3(), new Vector3(), new Quaternion()];
  const reach = ({ side, upper, lower }, n) => {
    aim.updateMatrix();
    carbine.updateMatrix();
    target.copy(wrists[n]).applyMatrix4(carbine.matrix).applyMatrix4(aim.matrix).sub(upper.position);
    const far = Math.min(target.length(), UPPER + LOWER - 0.002);
    target.normalize();
    const along = (UPPER ** 2 - LOWER ** 2 + far ** 2) / (2 * far);
    pole.set(side * 0.75, -1, 0.1).addScaledVector(target, -pole.dot(target)).normalize();
    elbow.copy(target).multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, UPPER ** 2 - along ** 2)));
    upper.quaternion.setFromUnitVectors(DOWN, pole.copy(elbow).normalize());
    lower.quaternion.setFromUnitVectors(DOWN, target.multiplyScalar(far).sub(elbow).normalize()).premultiply(turn.copy(upper.quaternion).invert());
  };

  let [recoil, walked] = [0, 0];
  let now = [0, 0, 0]; // ahead, side, air, a little late
  function pose(elapsed, { ahead = 0, side = 0, pitch = 0, air = false }) {
    now = blend(now, [ahead, side, Number(air)], 1 - Math.exp(-elapsed / 90));
    const [forth, aside, up] = now;
    const speed = Math.min(1, Math.hypot(forth, aside));
    recoil *= Math.exp(-elapsed / 70);
    walked += elapsed * 0.0098 * speed * (1 - up);
    let deepest = 0;
    for (const { side: which, thigh, shin, foot } of legs) {
      const [swing, lift] = [which * Math.sin(walked), Math.max(0, which * Math.cos(walked) * (forth < -0.1 ? -1 : 1))];
      const run = [0.18 * speed + 0.8 * forth * swing, -0.12 - speed * (0.22 + 1.25 * lift)];
      const [a, b] = blend(run, which < 0 ? [0.95, -1.3] : [-0.1, -0.9], up);
      thigh.rotation.set(a + 0.06, 0, 0.4 * aside * swing + 0.03 * which);
      shin.rotation.x = b;
      foot.rotation.x = -(a + b) * 0.55;
      deepest = Math.max(deepest, LEG.thigh * Math.cos(a) + LEG.shin * Math.cos(a + b));
    }
    const hips = (calm ? 0 : 0.03 * speed * Math.abs(Math.sin(walked))) + deepest;
    for (const { thigh } of legs) thigh.position.y = hips;
    trunk.position.y = hips;
    trunk.rotation.set(-0.05 - 0.2 * forth, 0, -0.08 * aside);
    aim.rotation.x = pitch - trunk.rotation.x + 0.06 * recoil;
    head.rotation.x = 0.8 * pitch - trunk.rotation.x;
    carbine.position.set(0, 0, -0.33 + 0.05 * recoil);
    arms.forEach(reach);
  }
  pose(0, {});
  return { pose, muzzle, kick: () => { recoil = 1; } };
}
