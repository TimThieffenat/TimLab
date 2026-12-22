// The mountains of the LYNKX scene: their shape, their colors and their forests. They spread past the picture on every
// side, so their edge never shows. Everything is in tiles, and the same every time.
import { BufferGeometry, Color, ConeGeometry, Float32BufferAttribute, InstancedMesh, Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color } from '../../demos/scene.js';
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

// Smooth random heights between 0 and 1, with their slope.
function noise(x, y) {
  const [a, b] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - a, y - b];
  const [su, sv] = [u, v].map((t) => t * t * t * (t * (t * 6 - 15) + 10));
  const [du, dv] = [u, v].map((t) => 30 * t * t * (t * (t - 2) + 1));
  const [p, q, r, s] = [dice(a, b), dice(a + 1, b), dice(a, b + 1), dice(a + 1, b + 1)];
  const twist = p - q - r + s;
  return [p + (q - p) * su + (r - p) * sv + twist * su * sv, du * (q - p + twist * sv), dv * (r - p + twist * su)];
}

// Smaller and smaller bumps, held back where it is already steep: this draws ridges and valleys, as rain does.
function eroded(x, y) {
  let [sum, share, dx, dy] = [0, 0.5, 0, 0];
  for (let n = 0; n < 7; n++) {
    const [height, sx, sy] = noise(x, y);
    dx += sx;
    dy += sy;
    sum += (share * height) / (1 + dx * dx + dy * dy);
    share *= 0.5;
    [x, y] = [1.6 * x - 1.2 * y + 3.1, 1.2 * x + 1.6 * y + 7.7]; // turned, so that the bumps do not line up
  }
  return sum;
}

function shape(x, z) {
  // High in the distance and on the sides, low where the beacons walk.
  const away = Math.max(ease(7 - z, 0, 9), 0.75 * ease(Math.abs(x - 8), 6, 12), 0.45 * ease(z, 12.5, 16));
  const rough = eroded(x * 0.2 + 11.3, z * 0.2 + 4.6);
  return mix(3.2, 11, away) * rough ** 1.4 - 0.7;
}

const heights = new Float32Array(COLUMNS * ROWS);
let ready = false;
function survey() {
  for (let n = 0; n < heights.length; n++) heights[n] = shape(WEST + (n % COLUMNS) * STEP, NORTH + Math.floor(n / COLUMNS) * STEP);
  ready = true;
}

// Height of the ground.
export function ground(x, z) {
  if (!ready) survey();
  const column = Math.min(COLUMNS - 1.001, Math.max(0, (x - WEST) / STEP));
  const row = Math.min(ROWS - 1.001, Math.max(0, (z - NORTH) / STEP));
  const [a, b] = [Math.floor(column), Math.floor(row)];
  const at = b * COLUMNS + a;
  const [u, v] = [column - a, row - b];
  return mix(mix(heights[at], heights[at + 1], u), mix(heights[at + COLUMNS], heights[at + COLUMNS + 1], u), v);
}

const slope = (x, z) => Math.hypot(ground(x + STEP, z) - ground(x - STEP, z), ground(x, z + STEP) - ground(x, z - STEP)) / (2 * STEP);

export function buildMountains(scene) {
  survey();
  const [night, green, steel, snow] = ['--night', '--green', '--steel', '--sky'].map(color);
  snow.lerp(color('--mist'), 0.5);
  const grass = night.clone().lerp(green, 0.14);
  const rock = night.clone().lerp(steel, 0.5);
  const shade = new Color();
  const [points, colors, faces] = [[], [], []];
  for (let n = 0; n < heights.length; n++) {
    const [x, z, y] = [WEST + (n % COLUMNS) * STEP, NORTH + Math.floor(n / COLUMNS) * STEP, heights[n]];
    const steep = slope(x, z);
    const grain = dice(x, z);
    points.push(x, y, z);
    shade.copy(grass).lerp(rock, Math.max(ease(steep, 0.45, 0.9), ease(y + grain * 0.3, 0.9, 1.6)));
    shade.lerp(snow, 0.85 * ease(y + (noise(x * 1.3, z * 1.3)[0] - 0.5) * 0.9, 1.35, 2.1) * (1 - ease(steep, 1.1, 1.9))); // snow slides off the cliffs
    shade.multiplyScalar(0.88 + 0.24 * grain);
    colors.push(shade.r, shade.g, shade.b);
    if (n % COLUMNS < COLUMNS - 1 && n < heights.length - COLUMNS) faces.push(n, n + COLUMNS, n + 1, n + 1, n + COLUMNS, n + COLUMNS + 1);
  }
  const land = new BufferGeometry();
  land.setAttribute('position', new Float32BufferAttribute(points, 3));
  land.setAttribute('color', new Float32BufferAttribute(colors, 3));
  land.setIndex(faces);
  land.computeVertexNormals();
  add(scene, land, paint(0xffffff, { vertexColors: true, roughness: 0.95 }));

  // Woods of pines on the gentle slopes, below the snow.
  const pine = mergeGeometries([[0.15, 0.3, 0.17], [0.12, 0.27, 0.31], [0.08, 0.22, 0.45]]
    .map(([wide, high, y]) => new ConeGeometry(wide, high, 7).translate(0, y, 0)));
  const trees = new InstancedMesh(pine, paint(0xffffff, { flatShading: true, roughness: 0.9 }), TREES);
  const pose = new Object3D();
  let count = 0;
  for (let tried = 0; count < TREES && tried < 60000; tried++) {
    const [x, z] = [mix(WEST, EAST, dice(tried, 1)), mix(NORTH, SOUTH, dice(tried, 2))];
    const y = ground(x, z);
    if (y > 1.05 || slope(x, z) > 0.8 || noise(x * 0.55 + 40, z * 0.55)[0] < 0.45 + 0.2 * dice(tried, 3)) continue;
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
  scene.add(trees);
}
