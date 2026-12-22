// LYNKX: a beacon walks in the mountains and measures its distance to a hidden one from three stops. The three circles
// cross where it is hidden (search.js).
import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh,
  Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, PointLight, SphereGeometry,
} from 'three';
import { color } from '../../demos/scene.js';
import { add, ease, paint } from './parts.js';
import { distance, Search, WAVE, WIDTH } from './search.js';

const SCALE = 10; // tiles for one unit of the search
const TOP = (WIDTH * SCALE - SCALE) / 2;
const SIDES = 240; // of a circle

export const still = 6;
export const size = WIDTH * SCALE;
export const light = { bloom: 0.45, daylight: 0.7 };

// Height of the ground, in tiles.
const PEAKS = [[0.42, 0.2, 0.17, 2.3], [0.62, 0.42, 0.13, 1.3], [1.32, 0.86, 0.2, 1.7], [1.5, 0.25, 0.12, 1.1], [0.1, 0.35, 0.15, 1.2], [0.85, 0.02, 0.14, 1.5]];
const ground = (x, y) =>
  PEAKS.reduce((sum, [px, py, wide, high]) => sum + high * Math.exp(-(((x - px) ** 2 + (y - py) ** 2) / wide ** 2)), 0) +
  0.12 * Math.sin(x * 19) * Math.cos(y * 17);
const scatter = (n) => Math.abs(Math.sin(n * 127.1 + 3.7) * 43758.5) % 1; // the same forest every time
const place = (object, [x, y], above) => object.position.set(x * SCALE, ground(x, y) + above, y * SCALE + TOP);

function buildGround() {
  const flat = new PlaneGeometry(WIDTH * SCALE, SCALE, 80, 50).rotateX(-Math.PI / 2).toNonIndexed();
  const points = flat.attributes.position;
  const low = color('--night');
  const high = color('--sky');
  const shade = new Color();
  const colors = [];
  for (let n = 0; n < points.count; n++) {
    const [x, y] = [points.getX(n) / SCALE + WIDTH / 2, points.getZ(n) / SCALE + 0.5];
    points.setY(n, ground(x, y));
  }
  for (let n = 0; n < points.count; n += 3) {
    const height = (points.getY(n) + points.getY(n + 1) + points.getY(n + 2)) / 3;
    shade.copy(low).lerp(high, 0.06 + 0.75 * ease(height, 1.05, 1.9)); // snow on top
    for (let k = 0; k < 3; k++) colors.push(shade.r, shade.g, shade.b);
  }
  flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
  flat.computeVertexNormals();
  return flat;
}

// A thin circle that follows the ground.
function createCircle(parent, material) {
  const geometry = new BufferGeometry();
  const positions = new Float32BufferAttribute(new Float32Array((SIDES + 1) * 6), 3);
  geometry.setAttribute('position', positions);
  geometry.setIndex(Array.from({ length: SIDES }, (_, n) => [0, 1, 2, 1, 3, 2].map((k) => n * 2 + k)).flat());
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  parent.add(mesh);
  return {
    mesh,
    set([x, y], radius) {
      for (let n = 0; n <= SIDES; n++) {
        const angle = (n / SIDES) * 2 * Math.PI;
        const [mx, my] = [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
        const out = mx < 0 || mx > WIDTH || my < 0 || my > 1;
        [-0.006, 0.006].forEach((aside, k) => {
          // Out of the map, the line has no width.
          const r = radius + (out ? 0 : aside);
          const px = Math.min(WIDTH, Math.max(0, x + r * Math.cos(angle)));
          const py = Math.min(1, Math.max(0, y + r * Math.sin(angle)));
          positions.setXYZ(n * 2 + k, px * SCALE, ground(px, py) + 0.07, py * SCALE + TOP);
        });
      }
      positions.needsUpdate = true;
    },
  };
}

function buildBeacon(material) {
  const beacon = new Group();
  add(beacon, new CylinderGeometry(0.3, 0.36, 0.24, 32), paint(color('--mist'), { roughness: 0.35 }));
  add(beacon, new SphereGeometry(0.2, 24, 16), material, 0, 0.16, 0);
  add(beacon, new CylinderGeometry(0.025, 0.025, 0.6, 8), paint(color('--steel')), 0.2, 0.36, 0);
  return beacon;
}

export function create({ scene, look }) {
  scene.background = color('--ink');
  const land = add(scene, buildGround(), paint(0xffffff, { vertexColors: true, roughness: 0.95, flatShading: true }), size / 2, 0, size / 2);
  land.castShadow = true;
  add(scene, new BoxGeometry(size, 0.6, SCALE), paint(color('--night')), size / 2, -0.45, size / 2);

  const trees = new InstancedMesh(new ConeGeometry(0.16, 0.5, 6), paint(color('--green').lerp(color('--night'), 0.35), { flatShading: true }), 70);
  const pose = new Object3D();
  for (let n = 0, tried = 0; n < trees.count; tried++) {
    const spot = [scatter(tried) * (WIDTH - 0.06) + 0.03, scatter(tried + 0.5) * 0.94 + 0.03];
    if (ground(...spot) > 0.75 && tried < 5000) continue; // no trees up there
    place(pose, spot, 0.22);
    pose.scale.setScalar(0.7 + ((tried * 0.31) % 0.6));
    pose.updateMatrix();
    trees.setMatrixAt(n++, pose.matrix);
  }
  trees.castShadow = true;
  scene.add(trees);

  const green = () => paint(color('--sun'), { emissive: color('--sun'), emissiveIntensity: 2 });
  const seeker = buildBeacon(green());
  const hiddenLight = paint(color('--steel'), { emissive: color('--sun'), emissiveIntensity: 0 });
  const hidden = buildBeacon(hiddenLight);
  scene.add(seeker, hidden);
  // Each beacon lights the ground around it.
  const [seekerLamp, hiddenLamp] = [seeker, hidden].map((beacon) => {
    const lamp = new PointLight(color('--sun'), 0, 5);
    lamp.position.y = 1.1;
    beacon.add(lamp);
    return lamp;
  });

  const line = (name, opacity, power = 1) =>
    new MeshBasicMaterial({ color: color(name).multiplyScalar(power), transparent: true, opacity, side: DoubleSide, depthWrite: false });
  const wave = createCircle(scene, line('--sun', 1, 1.5));
  const circles = Array.from({ length: 3 }, () => createCircle(scene, line('--apple', 0.75)));
  const stops = circles.map(() => add(scene, new SphereGeometry(0.13, 16, 12), new MeshBasicMaterial({ color: color('--apple') })));
  const places = Array.from({ length: 2 }, () => createCircle(scene, line('--sun', 1, 1.5)));
  look(size / 2, size / 2 + 0.1, 16.3, 0.6);

  let search = new Search();
  return (_, elapsed) => {
    for (let left = elapsed; left > 0; left -= 0.05) search.step(Math.min(left, 0.05));
    if (search.over) search = new Search();
    const { position, state, clock, measures } = search;
    const found = state === 'found';

    place(seeker, position, 0.15);
    place(hidden, search.hidden, 0.12);
    // Two beacons do not fit in the same place: the hidden one rises once found.
    hidden.position.y += found ? 0.9 * ease(clock, 0, 0.6) : 0;
    hiddenLight.color.copy(color('--steel')).lerp(color('--sun'), found ? ease(clock, 0, 0.6) : 0);
    hiddenLight.emissiveIntensity = found ? 2 + Math.sin(clock * 9) : 0;
    hiddenLamp.intensity = 5 * hiddenLight.emissiveIntensity;
    seekerLamp.intensity = state === 'listen' ? 6 + 10 * (1 - ease(clock, 0, 0.7)) : 6;

    // The wave grows until it reaches the hidden beacon: that is the measure.
    wave.mesh.visible = (state === 'listen' && clock < WAVE) || found;
    if (state === 'listen') wave.set(position, distance(position, search.hidden) * Math.min(1, clock / WAVE));
    if (found) wave.set(position, ((clock * 0.35) % 0.35) + 0.01);
    circles.forEach(({ mesh, set }, n) => {
      const measure = measures[n];
      mesh.visible = stops[n].visible = Boolean(measure);
      if (!measure) return;
      set(measure.from, measure.radius);
      place(stops[n], measure.from, 0.12);
    });
    // Where the circles cross, a small ring that beats.
    places.forEach(({ mesh, set }, n) => {
      const spot = search.places[n];
      mesh.visible = Boolean(spot) && !found;
      if (spot) set(spot, 0.045 + 0.008 * Math.sin(performance.now() / 150));
    });
  };
}
