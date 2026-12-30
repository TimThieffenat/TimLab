// The mountains of the LYNKX scene: their shape, their colors and their forests. They spread past the picture on every
// side, so their edge never shows. Everything is in tiles, and the same every time.
import { BufferGeometry, Color, ConeGeometry, DataTexture, DataUtils, Float32BufferAttribute, Group, HalfFloatType, IcosahedronGeometry, InstancedMesh, LinearFilter, Object3D, RedFormat, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color } from '../../demos/scene.js';
import { daylight, openness, rocky, stones } from '../../demos/rocks.js';
import { erode } from '../../demos/sky.js';
import { add, ease, mix, paint } from './parts.js';
import { leaningShadow, signaled, signals } from './signals.js';

const [WEST, EAST, NORTH, SOUTH] = [-7, 23, -9, 17]; // the search happens between 0 and 16, and between 3 and 13
const STEP = 0.125; // between two points of the ground
const COLUMNS = (EAST - WEST) / STEP + 1;
const ROWS = (SOUTH - NORTH) / STEP + 1;
const TREES = 4000;

// What multiplies the green of the trees and of the grass, from the wettest places to the driest.
const [BLUISH, DRY] = [new Color(0.85, 0.9, 1.12), new Color(1.6, 1.04, 0.85)];

const dice = (a, b = 0) => {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

// Smooth random heights between 0 and 1.
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function noise(x, y) {
  const [a, b] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(x - a), smooth(y - b)];
  return mix(mix(dice(a, b), dice(a + 1, b), u), mix(dice(a, b + 1), dice(a + 1, b + 1), u), v);
}

// How fast the ground rises: a lot in the distance and on the sides, hardly where the beacons walk. Water leaves by the front.
function lift(column, row) {
  if (row === ROWS - 1) return 0;
  const [x, z] = [WEST + column * STEP, NORTH + row * STEP];
  const away = Math.max(ease(6 - z, 0, 9), 0.75 * ease(Math.abs(x - 8), 6, 12), 0.25 * ease(z, 13, 17));
  return mix(0.09, 0.75, away) * (0.3 + 1.7 * noise(x * 0.24 + 11.3, z * 0.24 + 4.6) ** 1.5);
}

// Every height becomes the mean of those up to `far` steps away, along the rows and then along the columns.
function softened(heights, far) {
  let from = heights;
  for (const [step, at, count] of [[1, (n) => n % COLUMNS, COLUMNS], [COLUMNS, (n) => Math.floor(n / COLUMNS), ROWS]]) {
    const to = new Float32Array(from.length);
    for (let n = 0; n < to.length; n++) {
      const [low, high] = [Math.max(-far, -at(n)), Math.min(far, count - 1 - at(n))];
      for (let k = low; k <= high; k++) to[n] += from[n + k * step];
      to[n] /= high - low + 1;
    }
    from = to;
  }
  return from;
}

const heights = new Float32Array(COLUMNS * ROWS);
let places; // where each point is, in steps
let ready = false;
function* survey() {
  places = yield* erode(COLUMNS, ROWS, 5, lift);
  yield;
  // Water digs small gullies side by side in the slopes at the front right, like rows of bumps: wide folds instead.
  const soft = softened(softened(places.ground, 4), 4);
  yield;
  for (let n = 0; n < heights.length; n++) {
    const [x, z] = [WEST + (n % COLUMNS) * STEP, NORTH + Math.floor(n / COLUMNS) * STEP];
    const calm = ease(x + 0.5 * (z - 9), 11.5, 13.5) * ease(z, 6.5, 9);
    if (calm) places.ground[n] = mix(places.ground[n], soft[n] + 3.2 * (noise(x * 0.9 + 0.5 * z, z * 0.7 - 0.4 * x + 90) - 0.5) + 1.1 * (noise(x * 2.3 + 30, z * 2.7 - x) - 0.5), 0.9 * calm);
    heights[n] = places.ground[n] * STEP - 0.2;
  }
  yield;
  // For the lines over the woods, which lie on the tops of the trees.
  const relief = new DataTexture(Uint16Array.from(softened(softened(heights, 3), 3), DataUtils.toHalfFloat), COLUMNS, ROWS, RedFormat, HalfFloatType);
  relief.magFilter = relief.minFilter = LinearFilter;
  relief.needsUpdate = true;
  signals.relief.value = relief;
  signals.extent.value.set(WEST, NORTH, EAST - WEST, SOUTH - NORTH);
  ready = true;
}

// Height of the ground.
export function ground(x, z) {
  if (!ready) for (const _ of survey());
  const column = Math.min(COLUMNS - 1.001, Math.max(0, (x - WEST) / STEP));
  const row = Math.min(ROWS - 1.001, Math.max(0, (z - NORTH) / STEP));
  const [a, b] = [Math.floor(column), Math.floor(row)];
  const at = b * COLUMNS + a;
  const [u, v] = [column - a, row - b];
  return mix(mix(heights[at], heights[at + 1], u), mix(heights[at + COLUMNS], heights[at + COLUMNS + 1], u), v);
}

const slope = (x, z) => Math.hypot(ground(x + STEP, z) - ground(x - STEP, z), ground(x, z + STEP) - ground(x, z - STEP)) / (2 * STEP);

// What the camera of the scene sees of the ground, and `more` tiles on both sides.
const inPicture = (x, z, more) => Math.abs(x - 8) < 6.3 + 0.19 * (17.8 - z) + more;

// Above 0 in the woods, more and more inside: gentle slopes, below the snow.
export function wood(x, z) {
  if (ground(x, z) > 1.05 || slope(x, z) > 0.8) return -1;
  return 0.65 * noise(x * 0.4 + z * 0.2 + 40, z * 0.4 - x * 0.2) + 0.35 * noise(x * 0.9 - z * 0.5, z * 0.9 + x * 0.5 + 70) - 0.45;
}

// Darker at the foot and toward the trunk, where less light comes in.
function shaded(shape) {
  const { position } = shape.attributes;
  const colors = [];
  for (let n = 0; n < position.count; n++) {
    const light = mix(0.55, 1.25, ease(position.getY(n), 0, 0.8)) * mix(0.75, 1.1, ease(Math.hypot(position.getX(n), position.getZ(n)), 0.03, 0.18));
    colors.push(light, light, light);
  }
  return shape.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

// Branches in floors of [radius, height, middle], one side out of two longer and lower.
function spruce(floors, sides) {
  return shaded(mergeGeometries(floors.map(([wide, high, y], floor) => {
    const cone = new ConeGeometry(wide, high, sides, 1, true).rotateY(floor * 1.3);
    const { position } = cone.attributes;
    for (let n = 0; n < position.count; n++) {
      if (position.getY(n) > 0) continue;
      const out = (n % (sides + 1)) % sides % 2 ? 0.78 : 1.12;
      position.setXYZ(n, position.getX(n) * out, position.getY(n) - (out > 1 ? 0.03 : -0.03), position.getZ(n) * out);
    }
    return cone.translate(0, y, 0);
  })));
}

// Three heaps of leaves.
function round() {
  const crown = mergeGeometries([[0.19, 0, 0.3, 0], [0.14, 0.11, 0.2, 0.07], [0.13, -0.1, 0.19, 0.09]]
    .map(([wide, ...at]) => new IcosahedronGeometry(wide).translate(...at)));
  const { position, normal } = crown.attributes;
  for (let n = 0; n < position.count; n++) {
    const [x, y, z] = [position.getX(n), position.getY(n), position.getZ(n)];
    const out = 0.85 + 0.3 * dice(Math.round(x * 90), Math.round(y * 90) + Math.round(z * 90) * 3);
    position.setXYZ(n, x * out, y * mix(1, out, 0.4), z * out);
    normal.setXYZ(n, ...new Vector3(x, y - 0.2, z).normalize());
  }
  return shaded(crown);
}

// In small steps, with a yield between them so that the page can answer.
export function* buildMountains() {
  if (!ready) yield* survey();
  const [night, green, steel, snow] = ['--night', '--green', '--steel', '--sky'].map(color);
  snow.lerp(color('--mist'), 0.5);
  const grass = night.clone().lerp(green, 0.14);
  const rock = night.clone().lerp(steel, 0.36);
  const [shade, warm] = [new Color(), new Color()];
  const [points, colors, cover, faces, broad] = [[], [], [], [], []]; // broad: one point out of two, enough for shadows
  const open = openness(places.ground, COLUMNS, ROWS, false, 0.12);
  yield;
  const light = daylight(places.ground, COLUMNS, ROWS, false, {}); // the sun of the scene makes the shadows
  for (let n = 0; n < heights.length; n++) {
    const [x, z, y] = [WEST + (n % COLUMNS) * STEP, NORTH + Math.floor(n / COLUMNS) * STEP, heights[n]];
    if (n % COLUMNS === 0) yield;
    const steep = slope(x, z);
    const grain = dice(x, z);
    points.push(WEST + places.x[n] * STEP, y, NORTH + places.z[n] * STEP);
    const dry = ease(noise(x * 0.5 + 60, z * 0.5 + 25) + 0.3 * (noise(x * 2.1, z * 2.1 + 40) - 0.5), 0.35, 0.75);
    shade.copy(grass).multiply(warm.copy(BLUISH).lerp(DRY, dry)).lerp(rock, Math.max(ease(steep, 0.45, 0.9), ease(y + grain * 0.3, 0.9, 1.6)));
    // Bare slopes: beds of paler and darker rock, and gray fans of what falls from them.
    const bare = ease(y, 0.7, 1.4);
    const bed = noise(y * 5.5 + 0.8 * noise(x * 0.6 + 8, z * 0.6 + 3), 0.15 * (x + z) + 50);
    const fallen = ease(noise(x * 1.9 + 13, z * 0.55 + 77), 0.55, 0.75) * ease(steep, 1.3, 0.6) * bare;
    shade.multiplyScalar(1 + bare * (1.5 * (bed - 0.5) * ease(steep, 0.25, 0.8) + 0.6 * fallen));
    cover.push((y + (noise(x * 1.3, z * 1.3) - 0.5) * 1.6 - 2.5) / 1.2, open[n], light[n]);
    colors.push(shade.r, shade.g, shade.b);
    const square = (list, far) => list.push(n, n + far * COLUMNS, n + far, n + far, n + far * COLUMNS, n + far * COLUMNS + far);
    const row = Math.floor(n / COLUMNS);
    if (n % COLUMNS < COLUMNS - 1 && row < ROWS - 1 && inPicture(x, z, 2)) square(faces, 1);
    if (n % COLUMNS < COLUMNS - 2 && row < ROWS - 2 && n % COLUMNS % 2 === 0 && row % 2 === 0) square(broad, 2);
  }
  yield;
  const land = new BufferGeometry();
  land.setAttribute('position', new Float32BufferAttribute(points, 3));
  land.setAttribute('color', new Float32BufferAttribute(colors, 3));
  land.setAttribute('cover', new Float32BufferAttribute(cover, 3));
  const { length } = faces;
  for (const point of broad) faces.push(point);
  land.setIndex(faces);
  land.computeVertexNormals();
  land.setDrawRange(0, length);
  const mountains = new Group();
  const relief = add(mountains, land, signaled(rocky(paint(0xffffff, { vertexColors: true, roughness: 0.95 }), { top: snow.multiplyScalar(0.8), tile: 3 }), { bare: true }));
  relief.onBeforeShadow = () => land.setDrawRange(length, broad.length);
  relief.onAfterShadow = () => land.setDrawRange(0, length);
  yield;

  // Woods below the snow: tall pines inside, young ones and round trees at the edges, a few dead trunks.
  const kinds = [
    { shape: spruce([[0.17, 0.3, 0.2], [0.145, 0.27, 0.36], [0.115, 0.25, 0.51], [0.075, 0.25, 0.67]], 8), share: 0.6, tint: [0.16, 0.46] },
    { shape: spruce([[0.21, 0.34, 0.2], [0.165, 0.31, 0.38], [0.1, 0.28, 0.55]], 7), share: 0.4, tint: [0.24, 0.54] },
    { shape: round(), share: 0, tint: [0.26, 0.55] },
    { shape: shaded(new ConeGeometry(0.03, 0.75, 4, 1, true).translate(0, 0.37, 0)), share: 0, tint: [0, 0] },
  ];
  const spots = kinds.map(() => []);
  for (let tried = 0, count = 0; count < TREES && tried < 60000; tried++) {
    if (tried % 500 === 0) yield;
    const [x, z] = [mix(WEST, EAST, dice(tried, 1)), mix(NORTH, SOUTH, dice(tried, 2))];
    if (!inPicture(x, z, 0.9)) continue;
    const deep = wood(x, z) - 0.1 * dice(tried, 3); // how far inside
    if (deep < 0) continue;
    const edge = 1 - ease(deep, 0, 0.09);
    const kind = dice(tried, 6) < 0.012 ? 3 : dice(tried, 7) < 0.06 + 0.3 * edge ? 2 : dice(tried, 8) < kinds[0].share ? 0 : 1;
    spots[kind].push([x, z, tried, (0.4 + 0.34 * dice(tried, 4)) * mix(1.05, 0.62, edge * dice(tried, 9))]);
    count++;
  }
  // Low bushes in the open grass, in groups.
  for (let tried = 0; tried < 1500; tried++) {
    const [x, z] = [mix(0, 17, dice(tried, 31)), mix(5, 15, dice(tried, 32))];
    if (wood(x, z) > -0.03 || slope(x, z) > 0.6 || ground(x, z) > 0.9 || noise(x * 0.9 + 21, z * 0.9 + 33) < 0.58 + 0.2 * dice(tried, 33)) continue;
    spots[2].push([x, z, tried, 0.16 + 0.2 * dice(tried, 34)]);
  }
  const pose = new Object3D();
  const shadow = leaningShadow();
  for (const [n, { shape, tint }] of kinds.entries()) {
    const trees = new InstancedMesh(shape, signaled(paint(0xffffff, { vertexColors: true, flatShading: n !== 2, roughness: 0.9 }), { leans: true, needles: n < 2 }), spots[n].length);
    spots[n].forEach(([x, z, tried, tall], at) => {
      pose.position.set(x, ground(x, z) - 0.03, z);
      pose.rotation.set(0.12 * (dice(tried, 10) - 0.5), tried, 0.12 * (dice(tried, 11) - 0.5));
      pose.scale.set(tall * (0.85 + 0.35 * dice(tried, 12)), tall, tall * (0.85 + 0.35 * dice(tried, 12)));
      pose.updateMatrix();
      trees.setMatrixAt(at, pose.matrix);
      // Whole groups of trees are paler or darker, and each one a little.
      const pale = 0.6 * noise(x * 0.7 + 5, z * 0.7 + 9) + 0.4 * dice(tried, 5);
      shade.copy(night);
      if (n === 3) shade.lerp(steel, 0.5);
      else shade.lerp(green, mix(...tint, pale)).lerp(steel, 0.05 + 0.07 * pale);
      // Bluish and darker in the hollows, drier at the edges and up the slopes.
      const dry = ease(noise(x * 0.33 + 60, z * 0.33 + 25) + 0.35 * (dice(tried, 13) - 0.5) + 0.25 * (ground(x, z) - 0.4), 0.42, 0.8);
      if (n < 3) shade.multiply(warm.copy(BLUISH).lerp(DRY, n === 2 ? 0.4 + 0.6 * dry : dry));
      trees.setColorAt(at, shade);
    });
    trees.castShadow = trees.receiveShadow = true;
    trees.customDepthMaterial = shadow;
    trees.frustumCulled = false;
    mountains.add(trees);
    yield;
  }

  // Fallen rocks, in the grass and at the foot of the slopes.
  const rocks = new InstancedMesh(stones(), signaled(rocky(paint(0xffffff, { roughness: 0.9 }), { top: color('--night').lerp(color('--steel'), 0.45), tile: 0.8 })), 260);
  let laid = 0;
  for (let tried = 0; laid < 260 && tried < 9000; tried++) {
    const [x, z] = [mix(-1, 17, dice(tried, 21)), mix(1, 14, dice(tried, 22))];
    const steep = slope(x, z);
    if (ground(x, z) > 1.7 || steep > 1.1 || wood(x, z) > 0 || dice(tried, 23) > 0.1 + 0.5 * ease(noise(x * 0.8 + 3, z * 0.8 + 55), 0.6, 0.75) + steep * (0.4 + 0.8 * ease(ground(x, z), 0.6, 1.3))) continue;
    pose.position.set(x, ground(x, z) - 0.02, z);
    pose.rotation.set(0, tried, 0);
    pose.scale.setScalar(0.07 + 0.2 * dice(tried, 24) ** 3);
    pose.updateMatrix();
    rocks.setMatrixAt(laid, pose.matrix);
    rocks.setColorAt(laid++, shade.copy(night).lerp(steel, 0.35 + 0.35 * dice(tried, 25)));
  }
  rocks.count = laid;
  rocks.castShadow = rocks.receiveShadow = true;
  rocks.frustumCulled = false;
  mountains.add(rocks);
  return mountains;
}
