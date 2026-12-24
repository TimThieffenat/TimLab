// Draws Rocket in 3D: a launch pad in a forest at dusk, the clouds, then the stars and the Earth below. The rules are in
// game.js: nothing here changes them.
//   const view = createRocketView(canvas);              null without 3D support
//   view.reset();                                       a new rocket on its pad
//   view.draw({ before, game, progress, elapsed });     before: { x, height } one step earlier
import {
  AdditiveBlending, BoxGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DynamicDrawUsage, Float32BufferAttribute, Fog, Group, InstancedMesh, MathUtils, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, createStage, glow, metal, neon, paint } from '../scene.js';
import { moon } from '../moon.js';
import { mountains } from '../sky.js';
import { blades, breeze, bush, feet, foliage, lawn, oak, pine, tuft } from '../trees.js';
import { EDGE, GAP, SPACE, TOP } from './game.js';
import { fireMaterial, shapes, skin } from './models.js';
import { buildEarth, cloudBank, deepStars, flightSky, smokeTexture } from './sky.js';

const SIZE = 16; // of the stage: only sets how far its lights and shadows reach
const LANE = 2.3; // width of a lane
const WIDE = (2 * EDGE + 1) * LANE; // what the picture shows: the lanes, and nothing beside them
const BELOW = 0.26; // the rocket flies this far up the picture
const PAD = 1.35; // from the ground to the middle of the rocket
const MOST = 24; // obstacles drawn at once
const CLOUDS = 26;
const BITS = 140; // pieces of smoke and of explosions
const STREAKS = 28;

const { lerp: mix, smoothstep, clamp } = MathUtils;

const box = (w, h, d) => new BoxGeometry(w, h, d);

// The ground: the pad and its tower, a clearing, and the forest around.
function buildGround() {
  const ground = new Group();
  const [night, green, gray] = ['--night', '--green', '--steel'].map(color);
  const add = (geometry, material, x, y, z) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    ground.add(mesh);
  };
  const grass = lawn(90, 60, 4);
  grass.position.z = -20;
  ground.add(grass);
  const steel = metal(gray.clone().lerp(night, 0.4));
  const lamp = neon(color('--mist'), 2.2);
  add(new CylinderGeometry(2, 2.25, 0.3, 64), paint(gray.clone().lerp(night, 0.55)), 0, 0.05, 0);
  add(new CylinderGeometry(1.72, 1.72, 0.02, 64), paint(night.clone().lerp(gray, 0.2)), 0, 0.205, 0);
  add(new TorusGeometry(1.6, 0.03, 8, 80).rotateX(Math.PI / 2), neon(color('--sun'), 1.4), 0, 0.215, 0);
  const marks = [box(0.5, 0.012, 0.05), ...[-1, 1].map((side) => box(0.05, 0.012, 0.5).translate(side * 0.25, 0, 0))]; // an H where it stands
  add(mergeGeometries([...marks, ...Array.from({ length: 24 }, (_, n) => box(0.12, 0.012, 0.035).translate(1.38, 0, 0).rotateY((n * Math.PI) / 12))]), paint(color('--mist').multiplyScalar(0.6)), 0, 0.218, 0);
  add(mergeGeometries(Array.from({ length: 12 }, (_, n) => box(0.09, 0.05, 0.05).translate(1.88, 0, 0).rotateY((n * Math.PI) / 6))), lamp, 0, 0.215, 0);
  // The tower: four posts, floors, crossed bars, a ladder, and an arm that holds the hose.
  const [bars, HIGH] = [[], 3.9];
  const beam = (from, to, wide) => { // in the tower, whose middle is 0
    const bar = new Object3D();
    const [a, b] = [new Vector3(...from), new Vector3(...to)];
    bar.position.copy(a).add(b).multiplyScalar(0.5);
    bar.lookAt(b.clone().add(new Vector3(1e-4, 0, 1e-4)));
    bar.updateMatrix();
    bars.push(box(wide, wide, a.distanceTo(b)).applyMatrix4(bar.matrix));
  };
  const corners = [[-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [-0.3, 0.3]];
  corners.forEach(([x, z], n) => {
    const [c, d] = corners[(n + 1) % 4];
    beam([x, 0, z], [x, HIGH, z], 0.075);
    for (let y = 0; y < HIGH - 0.1; y += 0.65) {
      beam([x, y + 0.65, z], [c, y + 0.65, d], 0.05);
      beam(n % 2 ? [x, y, z] : [c, y, d], n % 2 ? [c, y + 0.65, d] : [x, y + 0.65, z], 0.03);
    }
  });
  for (let y = 0.15; y < HIGH; y += 0.16) beam([-0.1, y, 0.34], [0.1, y, 0.34], 0.018);
  for (const x of [-0.1, 0.1]) beam([x, 0, 0.34], [x, HIGH, 0.34], 0.022);
  for (const [y, long] of [[2.2, 1.15], [1.2, 1.05]]) { // arms
    for (const z of [-0.1, 0.1]) beam([0.3, y, z], [0.3 + long, y, z], 0.045);
    for (let x = 0.4; x < long + 0.25; x += 0.17) beam([x, y, -0.1], [x + 0.08, y, 0.1], 0.022);
  }
  bars.push(new CylinderGeometry(0.012, 0.02, 0.9, 8).translate(0, HIGH + 0.45, 0), box(0.8, 0.05, 0.8).translate(0, HIGH, 0));
  add(mergeGeometries(bars.map((bar) => bar.toNonIndexed())), steel, -1.75, 0.1, -0.75);
  add(new SphereGeometry(0.06, 12, 8), neon(color('--ember'), 2), -1.75, HIGH + 1, -0.75);
  // Tanks, and lamps on posts that light the rocket.
  const tank = new CapsuleGeometry(0.42, 0.9, 10, 28);
  for (const x of [3, 4.05]) {
    add(tank, metal(color('--mist').multiplyScalar(0.6), { roughness: 0.5 }), x, 0.98, -2.3);
    add(new TorusGeometry(0.425, 0.02, 6, 36).rotateX(Math.PI / 2), steel, x, 1.2, -2.3);
    add(new CylinderGeometry(0.3, 0.36, 0.3, 20), steel, x, 0.1, -2.3);
  }
  add(new CylinderGeometry(0.03, 0.03, 1.9, 8).rotateZ(Math.PI / 2), steel, 2.1, 0.32, -1.9);
  for (const x of [-3.4, 3.1]) {
    add(new CylinderGeometry(0.025, 0.04, 1.7, 10), steel, x, 0.85, 0.9);
    add(box(0.34, 0.16, 0.08).rotateX(0.2).rotateY(x < 0 ? 0.9 : -0.9), steel, x, 1.75, 0.9);
    add(box(0.28, 0.1, 0.02).translate(0, 0, 0.05).rotateX(0.2).rotateY(x < 0 ? 2.2 : -2.2), lamp, x, 1.75, 0.9);
    const light = glow(color('--mist'), 1.5, 0.35);
    light.position.set(x, 1.75, 0.9);
    ground.add(light);
  }

  const trees = [];
  const spot = new Object3D();
  for (const [shape, count, near, far, size] of [[pine(), 46, -7, -34, 4.6], [oak(), 14, -6, -26, 4], [bush(), 18, -3.4, -6, 2], [tuft(), 1100, 6, -10, 0.26]]) {
    const woods = new InstancedMesh(shape, size < 1 ? blades(0.12) : foliage(size > 2.5 ? 0.03 : 0.05), count);
    for (let n = 0; n < count; n++) {
      const z = mix(near, far, Math.random());
      const x = (((n + Math.random()) / count) * 2 - 1) * (12 - z * 0.6);
      spot.position.set(x, 0, z);
      spot.scale.setScalar(size < 1 && Math.hypot(x, z) < 2.4 ? 0 : size * (0.75 + Math.random() * 0.5)); // no grass on the pad
      spot.rotation.y = Math.random() * 7;
      spot.updateMatrix();
      woods.setMatrixAt(n, spot.matrix);
      woods.setColorAt(n, green.clone().lerp(night, 0.35 + Math.random() * 0.3));
      if (size > 2.5) trees.push([x, z, spot.scale.x]);
    }
    woods.receiveShadow = true;
    ground.add(woods);
  }
  ground.add(feet(trees));
  return ground;
}

export function createRocketView(canvas) {
  const stage = createStage(SIZE, 2048, { bloom: 0.4, daylight: 0.75, vignette: 0.3, dusk: 1 });
  if (!stage) return null;
  const { scene, camera, shafts, look, render } = stage;
  camera.far = 260; // the Earth is large
  camera.updateProjectionMatrix();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  scene.fog = new Fog(color('--dusk').lerp(color('--ink'), 0.72), 34, 150);
  const front = new DirectionalLight(color('--mist').lerp(color('--dusk'), 0.3), 1.1); // or the side we see would stay dark
  front.position.set(SIZE / 2 - 5, 5, SIZE + 8);
  front.target.position.set(SIZE / 2, 0, SIZE / 2);
  scene.add(front, front.target);

  const dome = flightSky();
  const rays = shafts.clone();
  const far = deepStars(900, 76, 50, 60).translateX(SIZE / 2).translateY(-14);
  const pale = moon(1.35);
  // The mountains stand on a dark slope, seen once the forest is far below.
  const ridge = new Group().add(mountains({ period: 60, copies: 3, near: 40, far: 58, height: 8, seed: 5 }));
  const slope = new Mesh(new PlaneGeometry(240, 40).translate(0, -20, 0), new MeshBasicMaterial({ vertexColors: true, fog: false }));
  // It melts into the night below.
  slope.geometry.setAttribute('color', new Float32BufferAttribute([0, 0, 1, 1].flatMap((deep) => color('--night').lerp(color('--green'), 0.15).multiplyScalar(0.4).lerp(color('--ink').lerp(color('--dusk'), 0.1), deep).toArray()), 3));
  slope.position.set(0, -0.2, -40);
  ridge.add(slope);
  for (let n = 0; n < 11; n++) { // and clouds lie at its foot
    const puff = cloudBank(n, 1);
    puff.position.set((n - 5) * 7 + 3 * Math.random(), 0.2 - 2 * Math.random(), -37 + n % 3);
    puff.scale.set(20, 14, 1);
    ridge.add(puff);
  }
  const earth = buildEarth();
  const world = new Group(); // goes down as the rocket goes up. Its middle is lane 0, its bottom the ground
  const ground = buildGround();
  scene.add(dome, far, pale, earth, world, ridge);
  world.add(ground);

  // Heaps of cloud that the rocket passes, a few of them in front of it.
  const clouds = Array.from({ length: CLOUDS }, (_, n) => {
    const close = n % 5 === 4;
    const puff = cloudBank(n, close ? 0.35 : 1);
    const size = close ? 9 : 6 + Math.random() * 7;
    puff.position.set((Math.random() - 0.5) * 24, 15 + ((n + Math.random()) / CLOUDS) * (SPACE - 40), close ? 3 : -4 - Math.random() * 12);
    puff.scale.set(Math.random() < 0.5 ? -size : size, size, 1);
    world.add(puff);
    return puff;
  });

  const shape = shapes();
  const crowd = (geometry, material, count) => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    world.add(mesh);
    return mesh;
  };
  const kinds = Object.fromEntries(['parachute', 'plane', 'satellite'].map((kind) => [kind, crowd(shape[kind], skin(), MOST)]));
  const lamps = crowd(new SphereGeometry(0.07, 10, 8), neon(color('--ember'), 2.4), 2 * MOST);
  lamps.castShadow = false;

  const rocket = new Group();
  const body = new Mesh(shape.rocket, skin());
  body.castShadow = true;
  const burning = fireMaterial();
  const fire = new Mesh(new ConeGeometry(0.2, 1, 24, 12, true).rotateX(Math.PI).translate(0, -0.5, 0), burning);
  const flames = new Group().add(fire);
  flames.position.y = -1.06;
  const shine = glow(color('--ember'), 3.4, 0.5);
  shine.position.y = -1.5;
  rocket.add(body, flames, shine);
  const flash = glow(color('--ember').lerp(color('--mist'), 0.5).multiplyScalar(2.5), 1, 1); // of the explosion
  flash.renderOrder = 1; // over the smoke
  world.add(rocket, flash);

  // Smoke and pieces: small puffs that fly, grow and fade.
  const cloud = crowd(new PlaneGeometry(2.6, 2.6), new MeshBasicMaterial({ map: smokeTexture(), transparent: true, opacity: 0.8, depthWrite: false, fog: false }), BITS);
  cloud.castShadow = false;
  const bits = Array.from({ length: BITS }, () => ({ age: 1, life: 1, spot: [0, 0, 0], way: [0, 0, 0], size: 0, tint: new Color(1, 1, 1) }));
  for (let n = 0; n < BITS; n++) cloud.setColorAt(n, bits[n].tint); // colors must exist before the first picture
  let oldest = 0;
  const throwBit = (spot, way, size, life, tint) => Object.assign(bits[oldest++ % BITS], { age: 0, life, spot, way, size, tint });
  const [ash, ember, mist] = [color('--steel').lerp(color('--dusk'), 0.35), color('--ember'), color('--mist')];

  // Dust that the rocket flies through: the faster it goes, the longer the lines.
  const line = new PlaneGeometry(0.05, 1, 1, 2);
  line.setAttribute('color', new Float32BufferAttribute([0, 0, 1, 1, 0, 0].flatMap((lit) => color('--mist').multiplyScalar(0.16 * lit).toArray()), 3)); // black adds nothing: its ends fade
  const streaks = crowd(line, new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }), STREAKS);
  streaks.castShadow = false;
  const dust = Array.from({ length: STREAKS }, () => [(Math.random() - 0.5) * 1.2 * WIDE, Math.random() * 30, -3 + Math.random() * 4, 0.4 + Math.random()]);

  const pose = new Object3D();
  const none = new Object3D();
  none.scale.setScalar(0);
  none.updateMatrix();
  let clock = 0;
  let due = 0; // of the next smoke
  let burst = 0; // milliseconds since the explosion
  let tilt = 0;

  function reset() {
    for (const bit of bits) bit.age = bit.life = 1;
    burst = 0;
    tilt = 0;
  }

  function drawObstacles(game, height) {
    const count = { parachute: 0, plane: 0, satellite: 0 };
    let lit = 0;
    const seen = Object.assign(Object.create(game), { height });
    for (const obstacle of game.obstacles) {
      const [lane, y] = game.where.call(seen, obstacle);
      if (y < height - 9 || y > height + 22 || Math.abs(lane) > 7) continue;
      const { kind, row, drift } = obstacle;
      const n = count[kind]++;
      if (n >= MOST) continue;
      const beat = clock / 1000 + row * 1.7 + obstacle.lane;
      pose.position.set(lane * LANE, y + PAD, 0);
      pose.rotation.set(0, 0, 0);
      pose.scale.setScalar(1);
      if (kind === 'parachute') pose.rotation.set(0.12, beat * 0.3, 0.12 * Math.sin(beat * 1.4));
      if (kind === 'plane') pose.rotation.set(0.32, drift < 0 ? Math.PI + 0.3 : -0.3, 0.04 * Math.sin(beat)); // drift is how it moves with the rows that are left
      if (kind === 'satellite') pose.rotation.set(0.35, 0.5 * Math.sin(beat * 0.5), beat * 0.25);
      pose.updateMatrix();
      kinds[kind].setMatrixAt(n, pose.matrix);
      if (kind !== 'parachute' && beat % 1 < 0.5 && lit < 2 * MOST) { // a light that blinks
        const lamp = kind === 'plane' ? [-1.08, 0.66, 0] : [0, -0.46, 0];
        pose.position.set(...lamp).applyMatrix4(pose.matrix);
        pose.rotation.set(0, 0, 0);
        pose.updateMatrix();
        lamps.setMatrixAt(lit++, pose.matrix);
      }
    }
    for (const [kind, mesh] of Object.entries(kinds)) {
      mesh.count = Math.min(MOST, count[kind]);
      mesh.instanceMatrix.needsUpdate = true;
    }
    lamps.count = lit;
    lamps.instanceMatrix.needsUpdate = true;
  }

  function drawBits(elapsed) {
    const passed = elapsed / 1000;
    bits.forEach((bit, n) => {
      bit.age = Math.min(bit.life, bit.age + passed);
      const share = bit.age / bit.life;
      if (share >= 1) return cloud.setMatrixAt(n, none.matrix);
      bit.spot = bit.spot.map((v, axis) => v + bit.way[axis] * passed);
      if (bit.spot[1] < 0.25) bit.way[1] = Math.abs(bit.way[1]) * 0.2; // it spreads on the ground
      pose.position.set(...bit.spot);
      pose.rotation.set(0, 0, n * 2.4 + share);
      pose.scale.setScalar(bit.size * Math.sin(Math.PI * Math.sqrt(share)));
      pose.updateMatrix();
      cloud.setMatrixAt(n, pose.matrix);
      cloud.setColorAt(n, bit.tint);
    });
    cloud.instanceMatrix.needsUpdate = cloud.instanceColor.needsUpdate = true;
  }

  function drawStreaks(height, long) {
    streaks.visible = !calm && long > 0.2;
    if (!streaks.visible) return;
    pose.rotation.set(0, 0, 0);
    dust.forEach(([x, y, z, size], n) => {
      pose.position.set(x, height - 10 + MathUtils.euclideanModulo(y - height, 30), z);
      pose.scale.set(1, long * size, 1);
      pose.updateMatrix();
      streaks.setMatrixAt(n, pose.matrix);
    });
    streaks.instanceMatrix.needsUpdate = true;
  }

  function draw({ before, game, progress, elapsed }) {
    clock += elapsed;
    breeze.value = calm ? 0 : clock / 1000;
    const share = game.done ? 1 : progress;
    const height = mix(before.height, game.height, share);
    const x = mix(before.x, game.x, share) * LANE;
    const out = smoothstep(height, 12 * GAP, SPACE); // of the air: 0 to 1
    const flying = game.launched && !game.hit;
    const random = () => Math.random() - 0.5;

    // Shakes a little under the thrust, and leans to where it goes.
    const shake = flying && !calm ? 0.025 * (1 - smoothstep(game.steps, 0, 90)) : 0;
    const lean = Math.sign(game.lane - game.x) * -0.28 * Math.min(1, Math.abs(game.lane - game.x) * 3);
    tilt += (lean - tilt) * Math.min(1, elapsed / 110);
    rocket.position.set(x + shake * random(), height + PAD + shake * random(), 0);
    rocket.rotation.set(0, clock / 2600, 0);
    rocket.rotation.z = tilt;
    rocket.visible = !game.hit;
    flames.visible = shine.visible = flying;
    flames.scale.set(1 + 0.5 * out, (1.75 + 0.25 * Math.random()) * (1 + 0.35 * out), 1 + 0.5 * out); // it spreads where no air holds it
    burning.uniforms.now.value = clock / 1000;

    if (flying && (due -= elapsed) < 0 && height < SPACE) { // no smoke without air
      due = 24;
      const low = height < 3;
      const wide = low ? 5 : 0.5;
      throwBit([x + 0.2 * random(), height + PAD - 1.9, 0.2 * random()], [wide * random(), low ? 0.2 : -1.6, wide * random()], low ? 0.55 : 0.3, low ? 1.7 : 0.8, ash.clone().lerp(mist, Math.random() * 0.4));
    }
    if (game.hit && !burst) {
      for (let n = 0; n < 60; n++) {
        const [turn, push] = [Math.random() * 2 * Math.PI, 1 + Math.random() * 5];
        throwBit([x, height + PAD, 0], [Math.cos(turn) * push, Math.sin(turn) * push, 3 * random()], 0.12 + 0.5 * Math.random(), 0.6 + Math.random() * 1.2, (n % 3 ? ash : ember).clone().lerp(mist, Math.random() * 0.5));
      }
    }
    if (game.hit) burst += elapsed;
    const fade = Math.exp(-burst / 140);
    flash.visible = burst > 0 && fade > 0.02;
    flash.position.set(x, height + PAD, 0.6);
    flash.scale.setScalar(4 + 6 * (1 - fade));
    flash.material.opacity = fade;
    drawBits(elapsed);
    drawObstacles(game, height);
    drawStreaks(height, flying && height > 4 ? (game.height - before.height - 0.06) * 26 : 0); // from what it climbs in one step

    // The picture stops where the lanes do, whatever its shape.
    const aspect = canvas.clientWidth / canvas.clientHeight || 1;
    const tall = WIDE / aspect;
    // On the pad, the ground is at the bottom.
    world.position.set(SIZE / 2, -tall * (0.5 - BELOW) - height - PAD, SIZE / 2);
    ground.visible = height < 60;
    ridge.position.set(SIZE / 2, world.position.y + height * 0.72 - 1, 8);
    ridge.visible = height < SPACE;
    // Up there, the sky turns black and the stars come out.
    dome.fly(height, out);
    shafts.copy(rays).multiplyScalar(1 - 0.97 * out); // no air, no rays
    Object.assign(far.material.uniforms, { shine: { value: 0.22 + 0.78 * out }, air: { value: 1 - out }, now: { value: calm ? 0 : clock / 1000 }, dots: { value: canvas.height / 700 } });
    pale.position.set(SIZE / 2 + 6.4, 7.6 - 1.4 * out, -26);
    for (const puff of clouds) puff.visible = Math.abs(puff.position.y - height) < 24;
    earth.position.set(SIZE / 2 + 6, mix(-100, -72, smoothstep(height, SPACE - 4 * GAP, mix(SPACE, TOP, 0.6))), -30);
    earth.visible = out > 0.5;
    earth.turn(calm ? 0 : clock / 1000);

    look(SIZE / 2, SIZE / 2, WIDE, 1.5);
    render(canvas);
  }

  return { reset, draw };
}
