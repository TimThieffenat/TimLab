// Draws Highway in 3D: a highway through the forest in the first hour of the night, seen from behind Zoom. The rules are
// in game.js: nothing here changes them.
//   const view = createHighwayView(canvas);        null without 3D support
//   view.keep(game);                                before each step, to move smoothly from one to the next
//   view.draw({ game, action, progress, elapsed });
// Zoom never leaves the middle of the scene: the road comes to it. North, -z, is ahead.
import {
  AdditiveBlending, BoxGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DynamicDrawUsage, ExtrudeGeometry, Fog, Group, InstancedMesh,
  MathUtils, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, RepeatWrapping, Shape, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { moon } from '../moon.js';
import { buildCar } from '../racer/view.js';
import { color, createSparks, createStage, drawnTexture, glow, haloTexture, metal, neon, paint } from '../scene.js';
import { mountains, stars, sunset } from '../sky.js';
import { blades, breeze, bush, feet, foliage, lawn, oak, pine, tuft } from '../trees.js';
import { TOP_SPEED, TRUCK_LONG, TRUCK_TALL, VEHICLES } from './game.js';

const PERIOD = 32; // the scenery comes back after that many tiles: twenty times the picture of the grass
const COPIES = 5;
const BACK = 1; // of them, behind the camera
const HALF = 2.3; // of the road, up to its rails
const MEDIAN = 1.5; // between the two roads
const OTHER = -(2 * HALF + MEDIAN); // middle of the road that comes back
const ONCOMING = 10;
const GANTRY = 96; // tiles between two signs over the road
const SCALE = 2.8; // Zoom is the car of Racer, larger

const { lerp: mix, clamp } = MathUtils;
const box = (w, h, d, x = 0, y = 0, z = 0) => new BoxGeometry(w, h, d).translate(x, y, z);
const merged = (list) => mergeGeometries(list.map((shape) => (shape.index ? shape.toNonIndexed() : shape)));

// A solid with the given side view, as [ahead, up] points, that points north.
function profile(points, width, bevel) {
  const depth = width - 2 * bevel;
  const shape = new Shape(points.map(([x, y]) => new Vector2(x, y)));
  return new ExtrudeGeometry(shape, { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 }).translate(0, 0, -depth / 2).rotateY(Math.PI / 2);
}

const wheels = (places, radius, wide) => places.flatMap(([z, x]) => [-x, x].map((side) => new CylinderGeometry(radius, radius, wide, 16).rotateZ(Math.PI / 2).translate(side, radius, z)));

// The other vehicles, by material. All point north, on the ground, around their middle.
const CAR = () => ({
  body: merged([
    profile([[-0.55, 0.12], [-0.56, 0.27], [-0.4, 0.29], [0.2, 0.28], [0.52, 0.22], [0.56, 0.12]], 0.58, 0.03),
    profile([[-0.34, 0.385], [-0.27, 0.395], [0.02, 0.395], [0.07, 0.385]], 0.42, 0.02),
  ]),
  dark: merged([
    profile([[-0.47, 0.28], [-0.32, 0.385], [0.06, 0.385], [0.26, 0.28]], 0.47, 0.02), // windows
    box(0.5, 0.06, 0.03, 0, 0.13, 0.575), box(0.56, 0.05, 1.04, 0, 0.1, 0),
    ...wheels([[-0.35, 0.25], [0.34, 0.25]], 0.1, 0.09),
  ]),
  lamps: merged([-0.21, 0.21].map((x) => box(0.13, 0.035, 0.02, x, 0.225, 0.592))),
  pale: merged([box(0.15, 0.04, 0.012, 0, 0.175, 0.598), ...[-0.2, 0.2].map((x) => box(0.12, 0.035, 0.03, x, 0.19, -0.575))]),
});
const TRUCK = () => {
  const [back, front] = [TRUCK_LONG / 2, -TRUCK_LONG / 2];
  return {
    body: merged([box(0.8, TRUCK_TALL - 0.24, 2.7, 0, TRUCK_TALL / 2 + 0.1, back - 1.36)]),
    dark: merged([
      profile([[0, 0.14], [0, 0.9], [0.1, 0.98], [0.5, 0.92], [0.62, 0.55], [0.66, 0.14]], 0.74, 0.03).translate(0, 0, front + 0.68),
      box(0.62, 0.09, TRUCK_LONG - 0.5, 0, 0.2, 0.1),
      ...[-0.385, 0, 0.385].map((x) => box(0.02, TRUCK_TALL - 0.3, 0.02, x, TRUCK_TALL / 2 + 0.1, back)), // the doors
      ...[-0.14, 0.14].map((x) => box(0.018, TRUCK_TALL - 0.36, 0.03, x, TRUCK_TALL / 2 + 0.1, back)),
      box(0.76, 0.05, 0.04, 0, 0.15, back - 0.02),
      ...wheels([[back - 0.35, 0.33], [back - 0.65, 0.33], [front + 1.05, 0.33], [front + 0.35, 0.33]], 0.13, 0.12),
    ]),
    lamps: merged([...[-0.3, 0.3].map((x) => box(0.16, 0.045, 0.02, x, 0.2, back + 0.01)), ...[-0.34, 0, 0.34].map((x) => box(0.07, 0.02, 0.02, x, TRUCK_TALL - 0.04, back + 0.01))]),
    pale: merged([box(0.17, 0.045, 0.012, 0, 0.15, back + 0.008), ...[-0.26, 0.26].map((x) => box(0.14, 0.05, 0.03, x, 0.25, front))]),
  };
};

// Dark asphalt with lighter tracks where the wheels go, once per lane.
function asphalt() {
  const texture = drawnTexture(512, (ctx) => {
    ctx.fillStyle = '#6a6a6a';
    ctx.fillRect(0, 0, 512, 512);
    for (let n = 0; n < 14000; n++) {
      const light = 60 + 110 * Math.random();
      ctx.fillStyle = `rgb(${light} ${light} ${light} / 0.5)`;
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 1.6, 1.6);
    }
    for (const x of [130, 382]) {
      const track = ctx.createLinearGradient(x - 70, 0, x + 70, 0);
      for (const [at, strength] of [[0, 0], [0.5, 0.28], [1, 0]]) track.addColorStop(at, `rgb(20 20 20 / ${strength})`);
      ctx.fillStyle = track;
      ctx.fillRect(x - 70, 0, 140, 512);
    }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

// What stands along the road and comes back every PERIOD tiles.
function buildRoadside() {
  const world = new Group();
  const [ink, night, green, steel, mist] = ['--ink', '--night', '--green', '--steel', '--mist'].map(color);
  const length = PERIOD * COPIES;
  const middle = PERIOD * BACK - length / 2;

  const grass = lawn(length, 120, 5, PERIOD);
  grass.rotation.y = Math.PI / 2;
  grass.position.set(0, -0.06, middle);
  grass.receiveShadow = true;
  world.add(grass);

  const map = asphalt();
  map.repeat.set(2 * HALF, length / 4);
  const tar = paint(steel.clone().lerp(ink, 0.45), { map, roughness: 0.82 });
  const curb = paint(night.clone().lerp(steel, 0.25), { roughness: 0.9 });
  for (const x of [0, OTHER]) {
    const road = new Mesh(new PlaneGeometry(2 * HALF, length).rotateX(-Math.PI / 2), tar);
    road.position.set(x, 0, middle);
    road.receiveShadow = true;
    const bank = new Mesh(new BoxGeometry(2 * HALF + 0.5, 0.05, length), curb);
    bank.position.set(x, -0.03, middle);
    bank.receiveShadow = true;
    world.add(road, bank);
    for (const side of [-2.03, 2.03]) { // the lines that never stop
      const line = new Mesh(new PlaneGeometry(0.05, length).rotateX(-Math.PI / 2), paint(mist.clone().multiplyScalar(0.75)));
      line.position.set(x + side, 0.006, middle);
      world.add(line);
    }
  }

  const spot = new Object3D();
  // `places` gives [x, z, size, turn] for one period, z from 0 to PERIOD.
  const repeat = (geometry, material, places, { shadow = false, tint } = {}) => {
    const mesh = new InstancedMesh(geometry, material, places.length * COPIES);
    let n = 0;
    for (let copy = 0; copy < COPIES; copy++) {
      for (const [x, z, size = 1, turn = 0] of places) {
        spot.position.set(x, 0, (BACK - copy) * PERIOD - z);
        spot.scale.setScalar(size);
        spot.rotation.set(0, turn, 0);
        spot.updateMatrix();
        mesh.setMatrixAt(n, spot.matrix);
        if (tint) mesh.setColorAt(n, tint(n % places.length));
        n++;
      }
    }
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    world.add(mesh);
    return mesh;
  };
  const every = (gap, place) => Array.from({ length: PERIOD / gap }, (_, n) => place(n * gap, n));

  const white = paint(mist.clone().multiplyScalar(0.8));
  repeat(new PlaneGeometry(0.055, 1.5).rotateX(-Math.PI / 2).translate(0, 0.006, 0), white, every(4, (z) => [z]).flatMap(([z]) => [0, OTHER].flatMap((road) => [-1, 0, 1].map((x) => [road + x, z]))));
  // Rails, their posts, and a small light on every other post.
  const rail = metal(steel.clone().lerp(night, 0.25), { roughness: 0.42 });
  const sides = [-HALF, HALF, OTHER - HALF, OTHER + HALF];
  repeat(merged([box(0.05, 0.12, PERIOD, 0, 0.27, -PERIOD / 2), box(0.075, 0.03, PERIOD, 0, 0.3, -PERIOD / 2), box(0.075, 0.03, PERIOD, 0, 0.24, -PERIOD / 2)]), rail, sides.map((x) => [x, 0]));
  repeat(box(0.05, 0.3, 0.07, 0, 0.15, 0), rail, every(2, (z) => z).flatMap((z) => sides.map((x) => [x + 0.04 * Math.sign(x), z])));
  repeat(box(0.03, 0.05, 0.03, 0, 0.36, 0), neon(color('--sun'), 1.6), every(4, (z) => z).flatMap((z) => [[-HALF, z], [HALF, z]]));

  // Lamps on the median, one arm for each road, and their light on the tar.
  const lampSpots = every(16, (z) => [OTHER / 2, z + 8]);
  const arm = 1.9;
  repeat(merged([
    new CylinderGeometry(0.035, 0.06, 3.4, 10).translate(0, 1.7, 0),
    box(2 * arm, 0.045, 0.06, 0, 3.4, 0), box(0.5, 0.05, 0.13, arm, 3.38, 0), box(0.5, 0.05, 0.13, -arm, 3.38, 0),
  ]), metal(steel.clone().lerp(night, 0.55)), lampSpots, { shadow: true });
  repeat(merged([-arm, arm].map((x) => box(0.42, 0.02, 0.1, x, 3.35, 0))), neon(mist.clone().lerp(color('--ember'), 0.2), 3), lampSpots);
  const light = (opacity) => new MeshBasicMaterial({ map: haloTexture(), color: mist.clone().lerp(color('--ember'), 0.35), opacity, transparent: true, blending: AdditiveBlending, depthWrite: false });
  repeat(merged([-arm, arm].map((x) => new PlaneGeometry(1.7, 1.7).translate(x, 3.33, 0.05))), light(0.4), lampSpots);
  repeat(merged([-arm, arm].map((x) => new PlaneGeometry(5.2, 9).rotateX(-Math.PI / 2).translate(x * 1.35, 0.012, 0))), light(0.2), lampSpots);

  // The forest on both sides, thinner on the median.
  const woods = [];
  const far = () => (Math.random() < 0.6 ? HALF + 2.4 + 12 * Math.random() ** 1.4 : OTHER - HALF - 2 - 14 * Math.random() ** 1.4);
  for (const [shape, count, size] of [[pine(), 34, 4], [oak(), 12, 3.4], [bush(), 20, 1.5]]) {
    const places = Array.from({ length: count }, (_, n) => [far(), ((n + Math.random()) / count) * PERIOD, size * (0.7 + 0.6 * Math.random()), Math.random() * 7]);
    const shades = places.map(() => green.clone().lerp(night, 0.35 + Math.random() * 0.3));
    repeat(shape, foliage(size > 2 ? 0.03 : 0.05), places, { shadow: size > 2, tint: (n) => shades[n] });
    for (let copy = 0; copy < COPIES; copy++) woods.push(...places.map(([x, z, high]) => [x, (BACK - copy) * PERIOD - z, 0.35 * high]));
  }
  const tufts = Array.from({ length: 420 }, (_, n) => {
    const x = n % 4 ? Math.sign(Math.random() - 0.4) * (0.3 + 4 * Math.random() ** 1.6) : 0;
    return [n % 4 ? (x > 0 ? HALF + x : OTHER - HALF + x) : OTHER / 2 + (Math.random() - 0.5) * (MEDIAN - 0.5), Math.random() * PERIOD, 0.2 + 0.16 * Math.random(), Math.random() * 7];
  });
  repeat(tuft(), blades(0.12), tufts, { tint: () => green.clone().lerp(night, 0.45) });
  return { world, woods };
}

// A sign over the road, as on a real highway.
function buildGantry() {
  const gantry = new Group();
  const steel = metal(color('--steel').lerp(color('--night'), 0.5));
  const wide = HALF + 0.35;
  const frame = new Mesh(merged([
    box(0.12, 3, 0.12, -wide, 1.5), box(0.12, 3, 0.12, wide, 1.5), box(2 * wide + 0.12, 0.09, 0.09, 0, 3), box(2 * wide + 0.12, 0.09, 0.09, 0, 2.45),
    ...Array.from({ length: 12 }, (_, n) => box(0.04, 0.68, 0.04).rotateZ(n % 2 ? 0.68 : -0.68).translate((n - 5.5) * 0.43, 2.72, 0)),
  ]), steel);
  frame.castShadow = true;
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [1024, 256];
  const picture = new CanvasTexture(canvas);
  const board = new Mesh(new BoxGeometry(3.4, 0.85, 0.06), paint(color('--pine').lerp(color('--green'), 0.35), { roughness: 0.5 }));
  const words = new Mesh(new PlaneGeometry(3.4, 0.85).translate(0, 0, 0.035), new MeshBasicMaterial({ map: picture, transparent: true }));
  board.position.set(0, 2.72, 0.1);
  board.castShadow = true;
  board.add(words);
  gantry.add(frame, board);
  // The distance already driven, written while the sign is far away.
  let written;
  const css = getComputedStyle(document.documentElement);
  function write(text) {
    if (written === text) return;
    written = text;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 1024, 256);
    ctx.strokeStyle = ctx.fillStyle = css.getPropertyValue('--mist');
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, 996, 228);
    ctx.font = `800 128px ${css.getPropertyValue('--display')}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('TimLab', 60, 134);
    ctx.textAlign = 'right';
    ctx.fillText(text, 964, 134);
    ctx.textAlign = 'left';
    picture.needsUpdate = true;
  }
  return { gantry, write };
}

export function createHighwayView(canvas) {
  const stage = createStage(8, 2048, { bloom: 0.45, daylight: 0.7, vignette: 0.35, dusk: 1 });
  if (!stage) return null;
  const { scene, camera, sun, sky, render } = stage;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  scene.fog = new Fog(color('--dusk').lerp(color('--ink'), 0.72), 22, 100);
  sky.intensity *= 0.7;
  camera.far = 200;
  // The shadows cover the road around Zoom and what comes next.
  const reach = 17;
  sun.position.set(-7, 12, -14);
  sun.target.position.set(0, 0, -11);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.radius = 2048 / (2 * reach);
  const front = new DirectionalLight(color('--mist').lerp(color('--dusk'), 0.35), 0.8); // or the side we see would stay dark
  front.position.set(2, 5, 12);
  scene.add(front, front.target);

  const { world, woods } = buildRoadside();
  world.add(feet(woods));
  const { gantry, write } = buildGantry();
  const pale = moon(2.6);
  pale.position.set(15, 15, -62);
  scene.add(
    world, gantry, pale,
    sunset({ high: 0.2, side: -0.2 }),
    mountains({ period: 60, copies: 4, near: 74, far: 96, height: 13, seed: 6 }),
    stars(260, 130, 34, 95).translateY(6),
  );

  // Zoom, on a base that stays on the road: its shadow tells where it will land.
  const base = new Group();
  const body = new Group();
  const { car, brakes, jets } = buildCar(color('--sun'));
  car.scale.setScalar(SCALE);
  car.rotation.y = Math.PI / 2; // it was made to point east
  const flats = new Group(); // its shadow and its light on the road
  flats.scale.copy(car.scale);
  flats.rotation.copy(car.rotation);
  flats.add(...car.children.filter(({ geometry }) => geometry?.type === 'PlaneGeometry'));
  body.add(car);
  const tail = neon(new Color(0xff3b3b), 1); // brighter when it brakes
  body.add(new Mesh(merged([-0.19, 0.19].map((x) => box(0.13, 0.03, 0.03, x, 0.263, 0.6))), tail));
  // The flames of its twelve small thrusters, like those announced for the Tesla Roadster. buildCar() tells where they sit.
  const fire = new MeshBasicMaterial({ color: color('--mist').lerp(color('--sun'), 0.35).multiplyScalar(2.4), transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false });
  const DOWN = new Vector3(0, -1, 0);
  const WAYS = { under: [0, -1, 0], back: [0, 0, 1], front: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0] };
  const flames = Object.entries(jets).flatMap(([name, places]) => places.map(([x, y, z]) => {
    const flame = new Mesh(new ConeGeometry(name === 'under' ? 0.07 : 0.042, 1, 12, 1, true).rotateX(Math.PI).translate(0, -0.5, 0), fire);
    flame.position.set(z, y, -x).multiplyScalar(SCALE); // the car was made to point east
    flame.quaternion.setFromUnitVectors(DOWN, new Vector3(...WAYS[name]));
    body.add(flame);
    return { name, flame };
  }));
  const blaze = glow(color('--sun'), 2.2, 0);
  blaze.position.y = -0.1;
  body.add(blaze);
  base.add(flats, body);
  scene.add(base);
  const sparks = createSparks(scene, 60);

  // The others.
  const [night, steel, mist, dusk, ember, pine_] = ['--night', '--steel', '--mist', '--dusk', '--ember', '--pine'].map(color);
  const coats = [steel, mist.clone().multiplyScalar(0.8), night.clone().lerp(steel, 0.3), dusk.clone().lerp(steel, 0.35), ember.clone().lerp(night, 0.25), pine_.clone().lerp(steel, 0.35), night.clone().lerp(dusk, 0.35)];
  const red = neon(new Color(0xff3b3b), 2.6); // the lamps of a car are red whatever the style
  const glass = metal(color('--ink'), { metalness: 0.6, roughness: 0.2 });
  const materials = () => ({ body: paint(0xffffff, { metalness: 0.4, roughness: 0.38 }), dark: glass, lamps: red, pale: neon(mist, 0.9) });
  const spot = new Object3D();
  function fleet(shapes, count) {
    const looks = materials();
    const parts = Object.entries(shapes).map(([name, geometry]) => {
      const mesh = new InstancedMesh(geometry, looks[name], count);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.castShadow = name === 'body' || name === 'dark';
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      if (name === 'body') for (let n = 0; n < count; n++) mesh.setColorAt(n, coats[n % coats.length]);
      scene.add(mesh);
      return mesh;
    });
    return (n, x, z, turn = 0) => {
      spot.position.set(x, 0, z);
      spot.rotation.set(0, turn, 0);
      spot.updateMatrix();
      for (const mesh of parts) {
        mesh.setMatrixAt(n, spot.matrix);
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
  }
  const [cars, trucks] = [fleet(CAR(), VEHICLES + ONCOMING), fleet(TRUCK(), VEHICLES)];
  const AWAY = 500; // where the ones that are not used wait
  // The light of the cars that come the other way.
  const beams = Array.from({ length: ONCOMING }, () => glow(mist, 1.1, 0.5));
  scene.add(...beams);
  const others = beams.map((_, n) => ({ at: ((n + 0.7 * Math.random()) / ONCOMING) * 150, x: OTHER + (Math.floor(Math.random() * 4) - 1.5) }));

  let last; // where all were one step ago
  let wreck = 0; // ms since the crash
  let drive = 0; // of the cars that come the other way
  const eye = { x: 0, y: 0, tilt: 0, wide: 0 };
  function keep(game) {
    last = { car: { ...game.car }, traffic: game.traffic.map(({ x, s }) => ({ x, s })) };
  }

  // fresh: a new run, so that nothing slides from where the last one ended.
  function reset(game) {
    keep(game);
    wreck = 0;
    Object.assign(eye, { x: game.car.x, y: 0 });
  }

  function draw({ game, action, progress, elapsed }) {
    const ease = (ms) => 1 - Math.exp(-elapsed / ms);
    const now = game.car;
    const between = (a, b) => a + (b - a) * progress;
    const [x, y, s, aside] = ['x', 'y', 's', 'aside'].map((key) => between(last.car[key], now[key]));
    const fast = now.ahead / TOP_SPEED;

    world.position.z = s % PERIOD;
    const sign = Math.ceil((s - 8) / GANTRY) * GANTRY; // the next one, or the one that has just passed over
    gantry.position.z = s - sign;
    gantry.visible = sign > 0;
    write(`${((sign * 3.5) / 1000).toFixed(1)} km`);

    game.traffic.forEach((t, n) => {
      const was = Math.abs(last.traffic[n].s - t.s) < 3 ? last.traffic[n] : t; // or it is a new one in the same row
      const [tx, z] = [between(was.x, t.x), s - between(was.s, t.s)];
      const heavy = t.tall === TRUCK_TALL;
      const turn = t.x === t.to ? 0 : -0.07 * Math.sign(t.to - t.x);
      cars(n, tx, t.used && !heavy ? z : AWAY, turn);
      trucks(n, tx, t.used && heavy ? z : AWAY, turn);
    });
    drive += game.crashed ? 0 : (elapsed / 1000) * 9;
    others.forEach((other, n) => {
      const z = 14 - ((((other.at - s - drive) % 150) + 150) % 150);
      cars(VEHICLES + n, other.x, z, Math.PI);
      beams[n].position.set(other.x, 0.25, z + 0.65);
    });

    // Zoom leans into its turns, raises its nose in a jump, and rolls over in a crash.
    base.position.x = x;
    const push = action[3] > 0 && now.fuel > 0 && y > 0.01 && !game.crashed;
    body.rotation.set(clamp(now.up * 0.09, -0.22, 0.22) * (y > 0.01 ? 1 : 0), -aside * 0.07, -aside * (y > 0.01 ? 0.09 : 0.03));
    body.position.y = y;
    flats.children.forEach((flat, n) => { flat.material.opacity = [0.75, 0.3, 0.4][n] / (1 + (n ? 1.5 : 0.6) * y); });
    for (const lamp of brakes) lamp.visible = action[1] < 0 && !game.crashed;
    tail.emissiveIntensity = action[1] < 0 ? 4 : 1.1;
    if (game.crashed) {
      if (!wreck) sparks.burst({ x, z: -0.6 }, color('--ember').lerp(color('--mist'), 0.5).multiplyScalar(3), [0, -1], 0.6, 900);
      wreck += elapsed;
      const age = Math.min(wreck / 1000, 0.9);
      if (!calm) {
        body.position.y = y + Math.max(0, 3.2 * age * (1 - age / 0.9));
        body.rotation.x += (age / 0.9) * -2 * Math.PI;
        body.rotation.y += 0.5 * age;
      }
    }
    sparks.update(elapsed);
    const flying = y > 0.01;
    const [steer, gas] = game.crashed || !elapsed ? [0, 0] : action;
    const strong = (value, from) => Math.max(0, (value - from) / (1 - from));
    const power = {
      under: push ? 0.5 : flying && now.up > 1.5 ? 0.25 : 0,
      back: push ? 0.75 : flying ? 0 : 0.3 * strong(gas, 0.2),
      front: flying ? 0 : 0.45 * strong(-gas, 0.2),
      left: (flying ? 0.55 : 0.35) * strong(steer, 0.4), // it blows to the left to go right
      right: (flying ? 0.55 : 0.35) * strong(-steer, 0.4),
    };
    for (const { name, flame } of flames) {
      flame.scale.y += (power[name] * (0.85 + 0.3 * Math.random()) - flame.scale.y) * ease(40);
      flame.visible = flame.scale.y > 0.02;
    }
    blaze.material.opacity += ((push ? 0.6 : 0) - blaze.material.opacity) * ease(80);

    breeze.value = calm ? 0 : performance.now() / 1000;
    eye.x += (x - eye.x) * ease(140);
    eye.y += (y - eye.y) * ease(160);
    eye.wide += ((calm ? 0.5 : fast) - eye.wide) * ease(500);
    const tall = canvas.clientHeight > canvas.clientWidth ? 1 : 0; // on a phone, from further away
    const shake = calm || game.crashed ? 0 : 0.006 * fast * fast;
    camera.fov = 50 + 16 * eye.wide + 8 * tall;
    camera.updateProjectionMatrix();
    camera.up.set(calm ? 0 : -aside * 0.008, 1, 0);
    camera.position.set(eye.x * 0.8 + shake * (Math.random() - 0.5), 1.75 + 0.8 * eye.y + 0.5 * tall + shake * (Math.random() - 0.5), 3.5 + 1.1 * tall);
    camera.lookAt(eye.x * 0.88, 0.55 + 0.6 * eye.y, -5);
    render(canvas);
  }

  return { keep, reset, draw, camera };
}
