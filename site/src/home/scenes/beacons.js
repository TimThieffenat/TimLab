// LYNKX: a beacon walks in the mountains and measures its distance to a hidden one from three stops. The three circles
// cross where it is hidden (search.js).
import {
  BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Fog, Group, Mesh, MeshBasicMaterial, PointLight, SphereGeometry,
} from 'three';
import { color } from '../../demos/scene.js';
import { buildMountains, ground } from './mountains.js';
import { add, ease, paint } from './parts.js';
import { distance, Search, WAVE, WIDTH } from './search.js';

const SCALE = 10; // tiles for one unit of the search
const TOP = (WIDTH * SCALE - SCALE) / 2;
const SIDES = 240; // of a circle

export const still = 6;
export const size = WIDTH * SCALE;
export const light = { bloom: 0.45, daylight: 0.7, shade: 0.35 }; // the mountains bring their own shade

const place = (object, [x, y], above) => object.position.set(x * SCALE, ground(x * SCALE, y * SCALE + TOP) + above, y * SCALE + TOP);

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
        [-0.035, 0.035].forEach((aside, k) => {
          const px = x * SCALE + (radius * SCALE + aside) * Math.cos(angle);
          const pz = y * SCALE + TOP + (radius * SCALE + aside) * Math.sin(angle);
          positions.setXYZ(n * 2 + k, px, ground(px, pz) + 0.28, pz);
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

let mountains;
export function* prepare() {
  mountains = yield* buildMountains();
}

export function create({ scene, sun, look }) {
  scene.background = color('--ink');
  scene.fog = new Fog(color('--ink'), 24, 40); // the distance fades
  scene.add(mountains);
  // A low sun: every ridge has a bright side and a dark one.
  sun.position.set(size / 2 - 14, 8, size / 2 - 5);
  sun.intensity *= 1.8;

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
  const circles = Array.from({ length: 3 }, () => createCircle(scene, line('--apple', 0.95, 1.15)));
  const stops = circles.map(() => add(scene, new SphereGeometry(0.13, 16, 12), new MeshBasicMaterial({ color: color('--apple') })));
  const places = Array.from({ length: 2 }, () => createCircle(scene, line('--sun', 1, 1.5)));
  look(size / 2, size / 2 + 0.1, 16.3, 0.86);

  let search = new Search();
  return (_, elapsed) => {
    for (let left = elapsed; left > 0; left -= 0.05) search.step(Math.min(left, 0.05));
    if (search.over) search = new Search();
    const { position, state, clock, measures } = search;
    const found = state === 'found';

    place(seeker, position, 0.3);
    place(hidden, search.hidden, 0.27);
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
      place(stops[n], measure.from, 0.28);
    });
    // Where the circles cross, a small ring that beats.
    places.forEach(({ mesh, set }, n) => {
      const spot = search.places[n];
      mesh.visible = Boolean(spot) && !found;
      if (spot) set(spot, 0.045 + 0.008 * Math.sin(performance.now() / 150));
    });
  };
}
