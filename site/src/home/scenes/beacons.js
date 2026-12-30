// LYNKX: a beacon looks for another one, hidden under the trees. From three stops it sends a wave: the hidden beacon answers,
// which tells how far away it is, so somewhere on a circle. The three circles cross where it is hidden (search.js).
import { CircleGeometry, CylinderGeometry, Fog, Group, LatheGeometry, SphereGeometry, TorusGeometry, Vector2 } from 'three';
import { color, drawnTexture, lettering, metal, neon, worn } from '../../demos/scene.js';
import { box, merged } from '../../demos/parts.js';
import { buildMountains, ground, wood } from './mountains.js';
import { add, ease, mix, paint } from './parts.js';
import { distance, Search, WAVE, WIDTH } from './search.js';
import { signals } from './signals.js';

const SCALE = 10; // tiles for one unit of the search
const TOP = (WIDTH * SCALE - SCALE) / 2;
const APART = 0.115; // two beacons do not fit in the same place

export const still = 6;
export const size = WIDTH * SCALE;
export const light = { bloom: 0.25, daylight: 0.7, shade: 0.35 }; // the mountains bring their own shade

const tiles = ([x, y]) => [x * SCALE, y * SCALE + TOP];
const lathe = (points, sides = 40) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), sides);
const around = (count, far, draw) => Array.from({ length: count }, (_, n) => draw().translate(far, 0, 0).rotateY((n / count) * 2 * Math.PI));

// Printed on the lid: its name, and marks all around like on a compass.
const print = () => drawnTexture(256, (ctx) => {
  const name = getComputedStyle(document.documentElement).getPropertyValue('--ink');
  Object.assign(ctx, { fillStyle: name, strokeStyle: name, lineWidth: 4, textAlign: 'center', textBaseline: 'middle', font: lettering(46) });
  ctx.fillText('LYNKX', 128, 134);
  for (let n = 0; n < 24; n++) {
    const [x, y] = [Math.cos((n / 24) * 2 * Math.PI), Math.sin((n / 24) * 2 * Math.PI)];
    const from = n % 6 ? 108 : 96;
    ctx.beginPath();
    ctx.moveTo(128 + x * from, 128 + y * from);
    ctx.lineTo(128 + x * 118, 128 + y * 118);
    ctx.stroke();
  }
});

// A rugged case that fits in a hand: rubber feet and bumpers, two halves held by screws, a seal between them, a short antenna, a
// loop to clip it on a bag, and a ring of light under the lid.
function buildBeacon({ shell, base, rubber, steel, name }) {
  const beacon = new Group();
  const lamp = neon(color('--sun'), 0);
  add(beacon, lathe([[0, 0.03], [0.3, 0.03], [0.325, 0.055], [0.325, 0.13], [0.31, 0.145], [0.31, 0.16]]), base);
  add(beacon, lathe([[0.31, 0.175], [0.325, 0.185], [0.32, 0.235], [0.285, 0.27], [0.225, 0.285], [0.222, 0.275]]), shell);
  add(beacon, lathe([[0.3, 0.15], [0.315, 0.158], [0.315, 0.178], [0.3, 0.186]]), rubber); // the seal
  add(beacon, lathe([[0.222, 0.27], [0.222, 0.3], [0.2, 0.31], [0.19, 0.3]]), lamp);
  add(beacon, lathe([[0.2, 0.29], [0.196, 0.318], [0.17, 0.332], [0, 0.338]]), shell); // the lid
  add(beacon, merged([
    ...around(4, 0.31, () => box(0.075, 0.2, 0.17, 0, 0.12, 0)), // bumpers
    ...around(3, 0.2, () => new CylinderGeometry(0.05, 0.06, 0.05, 12).translate(0, 0.02, 0)),
    new CylinderGeometry(0.035, 0.045, 0.1, 12).translate(0.17, 0.32, -0.17),
    new CylinderGeometry(0.012, 0.022, 0.34, 8).translate(0.17, 0.5, -0.17),
    new SphereGeometry(0.026, 10, 8).translate(0.17, 0.68, -0.17),
  ]), rubber);
  add(beacon, merged([
    ...around(8, 0.262, () => new CylinderGeometry(0.014, 0.014, 0.012, 6).translate(0, 0.285, 0)).map((screw) => screw.rotateY(0.39)),
    new TorusGeometry(0.075, 0.014, 8, 20).rotateX(1.2).translate(-0.27, 0.2, 0.27),
  ]), steel);
  const eye = add(beacon, new SphereGeometry(0.02, 10, 8), lamp, 0, 0.342, -0.075);
  const label = add(beacon, new CircleGeometry(0.166, 32).rotateX(-Math.PI / 2), name, 0, 0.341, 0);
  eye.castShadow = label.castShadow = false;
  return { beacon, lamp };
}

// What the searching beacon leaves at each stop: a short stake with a ring on top.
function buildStake({ rubber, shell }) {
  const stake = new Group();
  add(stake, new CylinderGeometry(0.016, 0.008, 0.42, 8), shell, 0, 0.19, 0);
  add(stake, new CylinderGeometry(0.036, 0.036, 0.05, 12), rubber, 0, 0.33, 0);
  add(stake, new SphereGeometry(0.032, 12, 8), shell, 0, 0.42, 0);
  return stake;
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
  look(size / 2, size / 2 + 0.1, 16.3, 0.86);

  const [mist, steel, ink] = ['--mist', '--steel', '--ink'].map(color);
  const rubber = paint(ink.clone().lerp(steel, 0.12), { roughness: 0.85 });
  const screws = metal(steel);
  const name = paint(0xffffff, { map: print(), transparent: true, opacity: 0.8, depthWrite: false });
  const parts = { name, rubber, steel: screws, shell: worn(paint(mist.clone().multiplyScalar(0.72), { roughness: 0.5 }), 0.5), base: worn(paint(steel.clone().multiplyScalar(0.4), { roughness: 0.6 }), 0.5) };
  const seeker = buildBeacon(parts);
  const hidden = buildBeacon({ ...parts, shell: worn(paint(mist.clone().lerp(steel, 0.75), { roughness: 0.6 }), 0.4) }); // out there for longer
  const stakes = Array.from({ length: 3 }, () => buildStake(parts));
  scene.add(seeker.beacon, hidden.beacon, ...stakes);

  // Well inside the woods, with trees between it and the camera, which looks from the south.
  const hides = (place) => {
    const [x, z] = tiles(place);
    return [[0, 0], [0, 0.5], [0, -0.5], [0.4, 0.2], [-0.4, 0.2]].every(([dx, dz]) => wood(x + dx, z + dz) > 0.04);
  };
  const { circles, waves, steps, lamps, clearings, hour } = signals;
  const [wave, first, second, answer] = waves.value;
  // On the ground, and leaning with it.
  function put(object, x, z, above) {
    object.position.set(x, ground(x, z) + above, z);
    object.rotation.set(0.6 * Math.atan(ground(x, z + 0.3) - ground(x, z - 0.3)), 0, -0.6 * Math.atan(ground(x + 0.3, z) - ground(x - 0.3, z)));
  }

  let search = new Search(hides);
  let time = 0;
  return (_, elapsed) => {
    time += elapsed;
    hour.value = time;
    for (let left = elapsed; left > 0; left -= 0.05) search.step(Math.min(left, 0.05));
    if (search.over) search = new Search(hides);
    const { position, state, clock, measures, stops } = search;
    const found = state === 'found';
    const leaving = found ? 1 - ease(clock, 2.5, 3) : 1;
    const shown = (measures.length || state !== 'listen' ? 1 : ease(clock, 0, 0.4)) * leaving;

    // It stops next to the hidden one, not on it.
    const [hx, hz] = tiles(search.hidden);
    let [x, z] = tiles(position);
    const [bx, bz] = tiles(stops[2]);
    const [far, back] = [Math.hypot(x - hx, z - hz), Math.hypot(bx - hx, bz - hz)];
    if (far < APART * SCALE) [x, z] = [hx + ((bx - hx) / back) * APART * SCALE, hz + ((bz - hz) / back) * APART * SCALE];
    put(seeker.beacon, x, z, 0.1 + 0.02 * Math.sin(time * 2.2));
    // The find is what counts: both beacons grow a little.
    const opened = found ? ease(clock, 0.1, 0.9) * leaving : 0;
    seeker.beacon.scale.setScalar(Math.max(0.001, shown * (1 + 0.2 * opened)));
    hidden.beacon.scale.setScalar(0.85 + 0.55 * opened);

    // The wave grows until it reaches the hidden beacon: that is the measure. The hidden one answers.
    const reached = Math.min(1, clock / WAVE);
    const listening = state === 'listen';
    const reply = listening ? ease(clock, WAVE, WAVE + 0.08) * (1 - ease(clock, WAVE + 0.15, WAVE + 0.6)) : 0;
    const beat = found ? 0.75 + 0.25 * Math.sin(clock * 7) : 0;
    const sending = listening ? 1 - ease(clock, 0, 0.8) : 0;
    wave.set(x, z, distance(position, search.hidden) * SCALE * reached, listening ? 0.9 * ease(clock, 0, 0.1) * (1 - ease(clock, WAVE, WAVE + 0.35)) : 0);
    answer.set(hx, hz, 0.2 + 1.3 * ease(clock, WAVE, WAVE + 0.6), reply);
    circles.value.forEach((circle, n) => {
      const measure = measures[n];
      stakes[n].visible = Boolean(measure);
      if (!measure) return void circle.setW(0);
      const [sx, sz] = tiles(measure.from);
      const fresh = n === measures.length - 1 && listening ? 1 - ease(clock, WAVE, WAVE + 0.6) : 0;
      circle.set(sx, sz, measure.radius * SCALE, mix(0.6, 1, fresh) * (found ? 1 - ease(clock, 0.1, 0.9) : 1));
      put(stakes[n], sx + 0.42, sz, 0);
      stakes[n].scale.setScalar(Math.max(0.001, 1.3 * leaving));
    });
    steps.value.forEach((step, n) => {
      const from = measures[n]?.from;
      if (!from || found) return void step.set(0, 0, 0, 0);
      const [sx, sz] = tiles(from);
      step.set(sx, sz, ...(measures[n + 1] || (listening && n === measures.length - 2) ? tiles(stops[n + 1]) : [x, z]));
    });
    // Where the circles cross, a small ring that beats.
    [first, second].forEach((ring, n) => {
      const spot = search.places[n];
      if (!spot || found) return void ring.setW(0);
      ring.set(...tiles(spot), 0.5 + 0.06 * Math.sin(time * 6), 0.8);
    });

    // Trees make way for the one that walks, then around the one it has found.
    put(hidden.beacon, hx, hz, mix(-0.12, 0.05, opened));
    clearings.value[0].set(x, z, 0.75, shown);
    clearings.value[1].set(hx, hz, 1.5, opened);
    seeker.lamp.emissiveIntensity = 0.7 + 1.3 * Math.max(sending, beat);
    hidden.lamp.emissiveIntensity = 2 * Math.max(reply, beat * leaving);
    lamps.value[0].set(x, z, 1.3, (0.45 + 0.7 * Math.max(sending, 0.5 * beat)) * shown);
    lamps.value[1].set(hx, hz, 1.5 + 1.2 * opened, Math.max(2.5 * reply, 1.4 * beat * leaving));
  };
}
