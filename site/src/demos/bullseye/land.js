// The land around a course of Bullseye: a valley dug by the rain, with the course running through the middle of it.
//   const { group, height, update, mist } = buildLand(course, look, seed);
// It is only something to see: it stays below the floors, or away from them. A look is made of:
//   high      how fast the ground rises, and wide: how far from the floors it starts to
//   deep      how far below the floors the ground is; holes are deeper anyway, so that nobody falls through it
//   bank      height of the cliffs that rise right behind the walls, 0 for none
//   ground    [a color, how much of it, another one, how much]
//   snow      how high above the floors it starts, and wood: where the trees stop
//   drifts    height of the snow drifts at the bottom of the valley, with a few pines and larger stones
//   strata    how much the layers of the cliffs differ in color, 1 if not given
//   cloud     0 to 1, the mist at the bottom, and sea: its height below the lowest floor
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, MathUtils, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { nearestFirst, plant, solid } from '../parts.js';
import { daylight, openness, rocky, stone, stones } from '../rocks.js';
import { color, driftTexture, paint } from '../scene.js';
import { dice, erode, noise } from '../sky.js';
import { blades, bush, foliage, leaf, oak, pine, tuft } from '../trees.js';

const { clamp, lerp, smoothstep } = MathUtils;
const [HOLE, FALL] = [6.5, 5]; // a hole is that deep, and its sides take that long to come back up

// The voids that the player jumps over.
export function holes({ floors, legs }) {
  const [right, ahead] = [[[1, 0], [0, 1], [-1, 0], [0, -1]], [[0, -1], [1, 0], [0, 1], [-1, 0]]];
  return legs.flatMap(({ x, z, way, from, half }) => {
    const spot = (at, side) => [x + ahead[way][0] * at + right[way][0] * side, z + ahead[way][1] * at + right[way][1] * side];
    const [hx, hz] = spot(from - 0.3, 0);
    if (from < 0.5 || floors.some(([x0, , z0, x1, , z1]) => hx > x0 && hx < x1 && hz > z0 && hz < z1)) return [];
    const [a, b] = [spot(0, -half), spot(from, half)];
    return [[Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]];
  });
}
const apart = (x, z, x0, z0, x1, z1) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

export function buildLand(course, look, seed = 1) {
  const { floors } = course;
  const { margin = 30 } = look;
  const pits = holes(course);
  const [west, north] = [0, 2].map((axis) => Math.min(...floors.map((box) => box[axis])) - margin);
  const [across, along] = [3, 5].map((axis, n) => Math.max(...floors.map((box) => box[axis])) + margin - [west, north][n]);
  const STEP = Math.max(0.42, Math.sqrt((across * along) / 46000)); // a longer course gets a coarser land
  const [columns, rows] = [Math.ceil(across / STEP), Math.ceil(along / STEP)];
  const count = columns * rows;

  // How far a point is from the floors, how high they are around there, and what would stay well below each of them.
  const about = (x, z) => {
    let [near, sum, weight, below] = [Infinity, 0, 0, Infinity];
    for (const [x0, y0, z0, x1, y1, z1] of floors) {
      const far = apart(x, z, x0, z0, x1, z1);
      below = Math.min(below, y0 - 2 + 0.6 * Math.max(0, far - 2.5));
      const share = 1 / (far * far + 4) ** 2;
      near = Math.min(near, far);
      sum += share * y1;
      weight += share;
    }
    return [near, sum / weight, below];
  };
  const { x, z, ground } = finished(erode(columns, rows, seed, (column, row) => {
    const [px, pz] = [west + column * STEP, north + row * STEP];
    const far = about(px, pz)[0] + (look.wide > 3 ? 4 * (noise(px * 0.13 + 50, pz * 0.13 + 50 + seed, 1e6) - 0.5) : 0);
    if (far < look.wide) return 0; // the water leaves by the bottom of the valley
    const wild = noise(px * 0.07 + 90, pz * 0.07 + 9 * seed + 90, 1e6);
    return look.high * smoothstep(far, look.wide - 2, look.wide + 16) * (0.25 + 1.5 * wild * wild);
  }));

  const [high, away, level] = [0, 1, 2].map(() => new Float32Array(count));
  for (let n = 0; n < count; n++) {
    const [px, pz] = [west + x[n] * STEP, north + z[n] * STEP];
    const [near, middle, below] = about(px, pz);
    [away[n], level[n]] = [near, middle];
    const rough = (1 - Math.abs(2 * noise(px * 0.62, pz * 0.62, 1e6) - 1)) ** 2;
    let up = ground[n] * STEP + 0.6 * rough * smoothstep(away[n], look.wide - 4, look.wide + 3) - look.deep;
    // Cliffs start past the walls: all of this has to stay out of the way of the player.
    if (look.bank && away[n] > 1.65) up += look.deep + look.bank * (0.75 + 0.7 * noise(px * 0.34 + 20, pz * 0.34, 1e6)) * smoothstep(away[n], 0.4, 2.3);
    if (look.drifts) up += look.drifts * smoothstep(away[n], 3, 11) * smoothstep(noise(px * 0.055 + 0.04 * pz + 30, pz * 0.13 - 0.03 * px + 60, 1e6), 0.3, 0.8);
    const pit = Math.min(...pits.map((hole) => apart(px, pz, ...hole)), 99);
    if (pit < FALL) up = lerp(Math.min(up, -HOLE), up, smoothstep(pit, 1, FALL));
    if (away[n] < (look.bank ? 1.65 : 1.5)) up = Math.min(up, -0.62); // under the floors
    high[n] = look.drifts ? Math.min(up + level[n], below) : up + level[n];
  }
  const flat = high.map((value) => value / STEP);
  const open = openness(flat, columns, rows, false, 0.12);
  const light = daylight(flat, columns, rows, false, { low: 0.8, slant: -0.8 });
  const night = color('--night');
  const [first, share, second, more] = look.ground;
  const rock = night.clone().lerp(color(first), share).lerp(color(second), more);
  const grass = night.clone().lerp(color('--green'), 0.16);
  const [points, colors, cover] = [0, 1, 2].map(() => new Float32Array(3 * count));
  const faces = [];
  const shade = new Color();
  for (let n = 0; n < count; n++) {
    points.set([west + x[n] * STEP, high[n], north + z[n] * STEP], 3 * n);
    const above = high[n] - level[n] + 3 * (noise(x[n] * 0.09, z[n] * 0.09 + 30, 1e6) - 0.5);
    shade.copy(rock);
    if (look.wood) shade.lerp(grass, smoothstep(look.wood + 3 - above, 0, 4) * smoothstep(open[n], 0.5, 0.8));
    shade.toArray(colors, 3 * n);
    const wild = above + 9 * (noise(x[n] * 0.045 + 7, z[n] * 0.045, 1e6) - 0.5);
    let laid = (wild - (look.snow ?? 99)) / 9;
    if (look.drifts) laid = Math.max(laid, (2 - look.deep + look.drifts - above) / 4); // and at the bottom, where the wind brings it
    cover.set([laid + 0.8 * (1 - open[n]), open[n], light[n]], 3 * n);
    if (n % columns < columns - 1 && n < count - columns) faces.push(n, n + columns, n + 1, n + 1, n + columns, n + columns + 1);
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(points, 3));
  shape.setAttribute('color', new BufferAttribute(colors, 3));
  shape.setAttribute('cover', new BufferAttribute(cover, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  const group = new Group();
  const snow = color('--mist').multiplyScalar(0.8);
  const cliffs = rocky(paint(0xffffff, { vertexColors: true, roughness: 0.95, envMapIntensity: 0.6 }), { top: snow, tile: look.tile ?? 5, depth: 1.3, around: look.strata ?? 1 });
  group.add(Object.assign(solid(shape, cliffs), { castShadow: false, renderOrder: look.bank ? 0 : 0.5 })); // its own shade is in `cover`; drawn last where trees and floors hide most of it

  const at = (px, pz) => {
    const [column, row] = [clamp(Math.round((px - west) / STEP), 0, columns - 1), clamp(Math.round((pz - north) / STEP), 0, rows - 1)];
    return row * columns + column;
  };

  // Stones at the foot of the slopes, and trees where there is earth.
  const [rubble, pines, oaks, bushes] = [[], [], [], []];
  let distant = 0;
  for (let tried = 0; tried < 6000; tried++) {
    const [px, pz] = [west + dice(tried, seed + 0.1) * across, north + dice(tried, seed + 0.2) * along];
    const n = at(px, pz);
    const flatness = shape.getAttribute('normal').getY(n);
    const spot = { x: points[3 * n], y: high[n], z: points[3 * n + 2], turn: 6.28 * dice(tried, 3) };
    if (away[n] < 1.9) continue;
    if (look.wood && away[n] > 2.6 && flatness > 0.62 && high[n] - level[n] < look.wood && (away[n] < 9 || (dice(tried, 8) > 0.3 && noise(px * 0.13, pz * 0.13 + 70, 1e6) > 0.3))) {
      const close = away[n] < 9;
      const kind = dice(tried, 9) < 0.72 ? pines : oaks;
      if (close && dice(tried, 10) < 0.3) bushes.push({ ...spot, y: spot.y - 0.05, size: 1.1 + 1.6 * dice(tried, 6), shade: leaf(0.3) });
      else if (away[n] > 3 && (close ? pines.length + oaks.length - distant < 150 : distant < 150)) {
        kind.push({ ...spot, y: spot.y - 0.1, size: Math.min((close ? 9 : 6) + 6 * dice(tried, 6), 3 * (away[n] - 0.4)), shade: leaf(0.3), close }); // its branches stop at the edge of the floors
        if (!close) distant++;
      }
    } else if (look.drifts && pines.length < 50 && away[n] > 4 && away[n] < look.wide + 14 && flatness > 0.75 && noise(px * 0.09 + 5, pz * 0.09 + 70, 1e6) > 0.5) {
      pines.push({ ...spot, y: spot.y - 0.2, size: 4.5 + 5 * dice(tried, 6), shade: leaf(0.3).lerp(snow, 0.2 + 0.2 * dice(tried, 7)), close: away[n] < 8 });
    } else if (!look.bank && rubble.length < 260 && away[n] < look.wide + 12 && flatness > 0.6) {
      const size = (look.drifts ? 2.2 : 1) * (0.4 + 2.2 * dice(tried, 4) ** 4);
      if (away[n] > 1.5 + size) rubble.push({ ...spot, size, shade: rock.clone().multiplyScalar(1.1 + 0.7 * dice(tried, 5)) });
    }
  }
  if (rubble.length) plant(group, stones(), stone(), rubble);
  const leaves = foliage(0.03);
  for (const [spots, form] of [[pines, pine()], [oaks, oak()], [bushes, bush()]]) for (const close of [true, false]) {
    const some = spots.filter((spot) => Boolean(spot.close) === close);
    if (some.length) nearestFirst(plant(group, form, leaves, some)).castShadow = close; // the others are too far for their shadow to be seen
  }

  if (look.wood) { // Grass, thicker here than there
    const grass = [];
    for (let tried = 0; tried < 6000 && grass.length < 1900; tried++) {
      const [x0, , z0, x1, , z1] = floors[tried % floors.length];
      const n = at(lerp(x0 - 9, x1 + 9, dice(tried, seed + 0.4)), lerp(z0 - 9, z1 + 9, dice(tried, seed + 0.5)));
      const [px, pz] = [points[3 * n] + STEP * (dice(tried, 14) - 0.5), points[3 * n + 2] + STEP * (dice(tried, 15) - 0.5)];
      if (away[n] < 1 || noise(px * 0.3 + 11, pz * 0.3 + 40, 1e6) < 0.36) continue;
      grass.push({ x: px, y: high[n] - 0.06, z: pz, turn: 6.28 * dice(tried, 16), size: 0.35 + 0.5 * dice(tried, 17), shade: leaf(0.35) });
    }
    if (grass.length) plant(group, tuft(6), blades(0.2), grass).castShadow = false;
  }

  const height = (px, pz) => high[at(px, pz)];
  if (!look.cloud) return { group, height };
  const mist = lowMist(across, along, look.cloud);
  const lowest = Math.min(...floors.map((box) => box[1]));
  for (let n = 0; n < 3; n++) {
    const sheet = new Mesh(new PlaneGeometry(across, along).rotateX(-Math.PI / 2), mist);
    sheet.position.set(west + across / 2, lowest - look.sea + 0.9 * n, north + along / 2);
    sheet.renderOrder = 2 + n;
    if (!n && look.cloud === 1) sheet.material = Object.assign(mist.clone(), { transparent: false, depthWrite: true }); // nothing shows through the lowest one
    group.add(sheet);
  }
  return { group, height, mist };
}

function finished(work) {
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

// Three thin sheets of it, one above the other, that drift.
function lowMist(across, along, amount) {
  const [dusk, pale] = [color('--dusk'), color('--mist')];
  return new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { drift: { value: driftTexture() }, now: { value: 0 }, amount: { value: amount }, tone: { value: dusk.lerp(pale, 0.4).multiplyScalar(0.5) }, size: { value: new Vector3(across, along, 0) } },
    vertexShader: `varying vec2 spot; varying vec2 edge; varying vec3 seen;
      uniform vec3 size;
      void main() { edge = uv; vec4 world = modelMatrix * vec4(position, 1.0); spot = world.xz + 7.0 * world.y; vec4 at = viewMatrix * world; seen = at.xyz; gl_Position = projectionMatrix * at; }`,
    fragmentShader: `uniform sampler2D drift; uniform float now; uniform float amount; uniform vec3 tone; varying vec2 spot; varying vec2 edge; varying vec3 seen;
      void main() {
        float broad = texture2D(drift, spot * 0.021 + vec2(now * 0.004, 0.0)).r;
        float fine = texture2D(drift, spot * 0.067 + 0.3 * broad - vec2(0.0, now * 0.007)).r;
        float thick = smoothstep(0.3, 0.75, 0.65 * broad + 0.35 * fine + 0.25 * (amount - 0.5));
        thick = mix(thick, 1.0, 0.75 * step(1.0, amount));
        vec2 inside = smoothstep(0.0, 0.12, edge) * smoothstep(0.0, 0.12, 1.0 - edge);
        gl_FragColor = vec4(tone * (0.75 + 0.7 * fine), 0.88 * amount * thick * inside.x * inside.y * smoothstep(1.0, 6.0, length(seen)));
      }`,
  });
}
