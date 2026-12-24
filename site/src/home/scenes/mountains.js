// The mountains of the LYNKX scene: their shape, their colors and their forests. They spread past the picture on every
// side, so their edge never shows. Everything is in tiles, and the same every time.
import { BufferGeometry, Color, ConeGeometry, Float32BufferAttribute, Group, InstancedMesh, Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color } from '../../demos/scene.js';
import { daylight, openness, rocky } from '../../demos/rocks.js';
import { erode } from '../../demos/sky.js';
import { add, ease, mix, paint } from './parts.js';

const [WEST, EAST, NORTH, SOUTH] = [-7, 23, -9, 17]; // the search happens between 0 and 16, and between 3 and 13
const STEP = 0.125; // between two points of the ground
const COLUMNS = (EAST - WEST) / STEP + 1;
const ROWS = (SOUTH - NORTH) / STEP + 1;
const TREES = 4500;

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

const heights = new Float32Array(COLUMNS * ROWS);
let places; // where each point is, in steps
let ready = false;
function* survey() {
  places = yield* erode(COLUMNS, ROWS, 5, lift);
  for (let n = 0; n < heights.length; n++) heights[n] = places.ground[n] * STEP - 0.2;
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

// In small steps, with a yield between them so that the page can answer.
export function* buildMountains() {
  if (!ready) yield* survey();
  const [night, green, steel, snow] = ['--night', '--green', '--steel', '--sky'].map(color);
  snow.lerp(color('--mist'), 0.5);
  const grass = night.clone().lerp(green, 0.14);
  const rock = night.clone().lerp(steel, 0.36);
  const shade = new Color();
  const [points, colors, cover, faces] = [[], [], [], []];
  const open = openness(places.ground, COLUMNS, ROWS, false, 0.12);
  yield;
  const light = daylight(places.ground, COLUMNS, ROWS, false, {}); // the sun of the scene makes the shadows
  for (let n = 0; n < heights.length; n++) {
    const [x, z, y] = [WEST + (n % COLUMNS) * STEP, NORTH + Math.floor(n / COLUMNS) * STEP, heights[n]];
    if (n % COLUMNS === 0) yield;
    const steep = slope(x, z);
    const grain = dice(x, z);
    points.push(WEST + places.x[n] * STEP, y, NORTH + places.z[n] * STEP);
    shade.copy(grass).lerp(rock, Math.max(ease(steep, 0.45, 0.9), ease(y + grain * 0.3, 0.9, 1.6)));
    cover.push((y + (noise(x * 1.3, z * 1.3) - 0.5) * 1.6 - 2.5) / 1.2, open[n], light[n]);
    colors.push(shade.r, shade.g, shade.b);
    if (n % COLUMNS < COLUMNS - 1 && n < heights.length - COLUMNS) faces.push(n, n + COLUMNS, n + 1, n + 1, n + COLUMNS, n + COLUMNS + 1);
  }
  yield;
  const land = new BufferGeometry();
  land.setAttribute('position', new Float32BufferAttribute(points, 3));
  land.setAttribute('color', new Float32BufferAttribute(colors, 3));
  land.setAttribute('cover', new Float32BufferAttribute(cover, 3));
  land.setIndex(faces);
  land.computeVertexNormals();
  const mountains = new Group();
  add(mountains, land, rocky(paint(0xffffff, { vertexColors: true, roughness: 0.95 }), { top: snow.multiplyScalar(0.8), tile: 3 }));
  yield;

  // Woods of pines on the gentle slopes, below the snow.
  const pine = mergeGeometries([[0.15, 0.3, 0.17], [0.12, 0.27, 0.31], [0.08, 0.22, 0.45]]
    .map(([wide, high, y]) => new ConeGeometry(wide, high, 7).translate(0, y, 0)));
  const trees = new InstancedMesh(pine, paint(0xffffff, { flatShading: true, roughness: 0.9 }), TREES);
  const pose = new Object3D();
  let count = 0;
  for (let tried = 0; count < TREES && tried < 60000; tried++) {
    if (tried % 500 === 0) yield;
    const [x, z] = [mix(WEST, EAST, dice(tried, 1)), mix(NORTH, SOUTH, dice(tried, 2))];
    const y = ground(x, z);
    if (y > 1.05 || slope(x, z) > 0.8 || 0.65 * noise(x * 0.4 + z * 0.2 + 40, z * 0.4 - x * 0.2) + 0.35 * noise(x * 0.9 - z * 0.5, z * 0.9 + x * 0.5 + 70) < 0.45 + 0.12 * dice(tried, 3)) continue;
    pose.position.set(x, y - 0.03, z);
    pose.rotation.y = tried;
    pose.scale.setScalar(0.38 + 0.3 * dice(tried, 4));
    pose.updateMatrix();
    trees.setMatrixAt(count, pose.matrix);
    trees.setColorAt(count++, shade.copy(night).lerp(green, 0.12 + 0.4 * dice(tried, 5)));
  }
  trees.count = count;
  trees.castShadow = trees.receiveShadow = true;
  trees.frustumCulled = false;
  mountains.add(trees);
  return mountains;
}
