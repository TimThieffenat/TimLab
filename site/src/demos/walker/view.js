// Draws Walker in 3D, seen from the side: a robot on a running track, at dusk. The rules are in game.js: nothing here
// changes them.
import { t } from '../../translate.js';
import { calm } from '../../calm.js';
import { CapsuleGeometry, CircleGeometry, CylinderGeometry, DirectionalLight, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, RingGeometry, SphereGeometry, TorusGeometry, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BODY, buildBodies } from '../blocks/view.js';
import { discard, plant } from '../parts.js';
import { color, createStage, drawnTexture, fill, glow, haloTexture, haze, lamplight, lettering, metal, neon, paint, ray } from '../scene.js';
import { tar } from '../tar.js';
import { mountains } from '../sky.js';
import { armor } from '../soldier/armor.js';
import { buildLeg, buildSoldier } from '../soldier/body.js';
import { blades, breeze, bush, feet, foliage, lawn, leaf, oak, pine, sward, tuft } from '../trees.js';
import { createCamera } from './camera.js';

const FIELD = 6; // meters seen across a square view
const MARK = 5; // meters between two signs
const EYE = 0.95; // height the camera looks at
const LANES = 1.7; // half the width of the track
const REPEAT = 20; // meters after which the scenery starts again
const STEPS = 16; // footprints kept on the track
const PRINT = 2600; // ms before a footprint goes out
const SHINE = 1.6; // of the plates of the soldier
const AHEAD = -Math.PI / 2; // the soldier looks toward -z, and walkers go toward x

function solid(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

// The shell of the robot, under a thin coat of varnish.
const varnish = (value) => new MeshPhysicalMaterial({ color: value, metalness: 0.25, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.15 });

const flat = (width, depth) => new PlaneGeometry(width, depth).rotateX(-Math.PI / 2);

// Text on a flat rectangle that faces the camera.
function sign(text, size, value) {
  const map = drawnTexture(256, (ctx) => {
    ctx.fillStyle = `#${value.getHexString()}`;
    ctx.font = lettering(Math.min(104, 390 / text.length));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 134);
  });
  return new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
}

// A piece of armor from one joint to the next, laid along y so that it can be turned: wide at the top, thin at the end.
function limb(length, radius, end, material, dark) {
  const group = new Group();
  const outline = [[0, 0.02], [0.75, 0.05], [1, 0.22], [0.95, 0.42], [0, 1]].map(([share, down], n) =>
    new Vector2(n === 4 ? end : radius * share, -length * (n === 4 ? 0.88 : down)));
  outline.push(new Vector2(0, -length * 0.9));
  group.add(
    solid(new LatheGeometry(outline.reverse(), 28), material),
    solid(new CylinderGeometry(end * 0.7, end * 0.7, length, 12), dark, 0, -length / 2),
  );
  return group;
}

// A joint that the AI moves: a dark hub across the leg, with a ring of light on the side we see. Only the hips and the
// knees get one: ankles do not bend by themselves.
function hub(radius, width, dark, light) {
  const group = new Group();
  group.add(solid(new CylinderGeometry(radius, radius, width, 28).rotateX(Math.PI / 2), dark));
  const ring = new Mesh(new TorusGeometry(radius * 0.62, radius * 0.16, 10, 32), light);
  ring.position.z = width / 2;
  group.add(ring);
  return group;
}

// The body around its frame: x forward, y up, 0 being the middle of the hips.
function buildBody(body, hips) {
  const group = new Group();
  const shell = varnish(color('--mist').lerp(color('--steel'), 0.35));
  const dark = metal(color('--night').multiplyScalar(0.7), { roughness: 0.45 });
  const light = neon(color('--sun'), 2);
  const eyes = [];
  const wagging = [];
  const rings = [];
  // The head of the others is the cube of the block games, turned a little toward us. y is its underside.
  const addBolt = (x, y, side, turn = -0.95) => {
    const head = buildBodies().runner;
    head.free.visible = false; // no hands
    head.position.set(x, y, 0);
    head.scale.setScalar(side / BODY);
    head.rotation.y = turn;
    eyes.push(head.look);
    group.add(head);
  };

  if (body === 'person') {
    // The runner of Bullseye, without its carbine. The legs come later: they can be any of the four kinds.
    const soldier = buildSoldier({ legs: false, materials: armor(SHINE) });
    soldier.body.rotation.y = AHEAD;
    soldier.head.rotation.y = -0.45; // a little toward us
    eyes.push(soldier.look);
    group.add(soldier.body);
    return { group, eyes, wagging, rings, arms: soldier.arms.toReversed() }; // the nearest first, like the legs
  } else if (body === 'animal') {
    const trunk = solid(new CapsuleGeometry(0.21, 0.8, 10, 32).rotateZ(Math.PI / 2), shell, 0, 0.18);
    trunk.scale.set(1, 1, 0.92);
    const neck = solid(new CapsuleGeometry(0.085, 0.3, 6, 16), dark, 0.62, 0.38);
    neck.rotation.z = -0.8;
    const tail = new Group();
    tail.position.set(-0.6, 0.25, 0);
    tail.add(solid(new CapsuleGeometry(0.026, 0.3, 4, 12).translate(0, 0.17, 0), dark), solid(new SphereGeometry(0.042, 16, 12), light, 0, 0.36));
    tail.rotation.z = 0.8;
    wagging.push(tail);
    for (const x of [-0.3, 0.32]) group.add(solid(new TorusGeometry(0.205, 0.018, 10, 48).rotateY(Math.PI / 2), dark, x, 0.18));
    group.add(trunk, neck, tail);
    addBolt(0.8, 0.42, 0.36);
  } else if (body === 'worm') {
    // Rings from the tail to the neck, where they rise toward the head.
    const count = 19;
    for (let n = 0; n < count; n++) {
      const share = n / (count - 1);
      const x = -1.08 + 2.2 * share;
      const rise = Math.max(0, x - 0.8);
      const band = n > 11 && n < 15; // the smooth collar that earthworms have
      const radius = (band ? 0.165 : 0.15) * Math.min(1, 0.4 + 3.4 * share);
      const ring = solid(new SphereGeometry(radius, 32, 20), band ? metal(color('--steel'), { metalness: 0.25, roughness: 0.38 }) : shell, x, 0.1 + rise * 0.45);
      ring.scale.x = 0.62;
      const gap = solid(new CylinderGeometry(radius * 0.76, radius * 0.76, 0.13, 28).rotateZ(Math.PI / 2), dark, 0.06 / 0.62);
      ring.add(gap);
      rings.push(ring);
    }
    group.add(...rings);
    addBolt(1.24, 0.14, 0.38);
  } else {
    addBolt(0, 0.07, 0.64, -0.6); // the cube has no other body
  }
  for (const [x, y] of hips) group.add(solid(new CylinderGeometry(0.07, 0.07, 0.36, 28).rotateX(Math.PI / 2), dark, x, y));
  return { group, eyes, wagging, rings, arms: [] };
}

// The track, the grass, the trees and the lamps. Everything comes back every REPEAT meters, so it never ends.
function buildScenery() {
  const group = new Group();
  const night = color('--night');
  const place = (mesh, x, y, z) => {
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const wide = 3 * REPEAT;
  const grass = place(lawn(wide, 76, 3, REPEAT), 0, -0.05, -16); // up to behind the camera: a tall picture sees the ground close to it
  sward(grass, 16 - 9, 16 - LANES - 0.5);
  sward(grass, 16 - 26, 16 - 9, { tall: 0.28 });
  sward(grass, 16 + LANES + 0.35, 16 + LANES + 1.8, { tall: 0.1 });
  place(new Mesh(flat(wide, 2 * LANES), tar(paint(night.clone().lerp(color('--steel'), 0.24), { roughness: 0.95, envMapIntensity: 0.4 }), { stones: 0.5, patches: 10, joints: 0 })), 0, 0, 0);
  // Lines: one on each side, two between the lanes, and a short one every meter.
  const white = paint(color('--mist').multiplyScalar(0.75), { roughness: 0.9, envMapIntensity: 0.5 });
  for (const [z, width] of [[-LANES, 0.06], [-0.6, 0.03], [0.6, 0.03], [LANES, 0.06]]) place(new Mesh(flat(wide, width), white), 0, 0.004, z);
  const curb = place(new Mesh(new RoundedBoxGeometry(wide, 0.07, 0.09, 2, 0.02), metal(color('--steel').multiplyScalar(0.6))), 0, 0.01, -LANES - 0.1);
  curb.castShadow = true;
  place(new Mesh(new RoundedBoxGeometry(wide, 0.02, 0.025, 2, 0.008), neon(color('--sun'), 1.5)), 0, 0.055, -LANES - 0.1);

  const many = (...what) => plant(group, ...what);
  // The same places in each stretch of REPEAT meters.
  const everywhere = (spots) => [-1, 0, 1].flatMap((n) => spots.map((spot) => ({ ...spot, x: spot.x + n * REPEAT })));
  const scatter = (count, near, far, make) => Array.from({ length: count }, (_, n) => {
    const z = near + (far - near) * Math.random();
    return { x: ((n + Math.random()) / count) * REPEAT, z, turn: Math.random() * 7, ...make(z) };
  });
  const pines = everywhere([
    ...scatter(3, -8, -11, () => ({ size: 3.4 + Math.random() * 1.4, shade: leaf(0.4) })),
    ...scatter(18, -13, -36, () => ({ size: 4.5 + Math.random() * 3, shade: leaf(0.45) })),
  ]);
  const oaks = everywhere([
    ...scatter(2, -7, -10, () => ({ size: 3.6 + Math.random() * 1.2, shade: leaf(0.35) })),
    ...scatter(8, -12, -32, () => ({ size: 4.5 + Math.random() * 2.5, shade: leaf(0.4) })),
  ]);
  const bushes = everywhere(scatter(10, -3.2, -6, () => ({ y: -0.05, size: 1.8 + Math.random() * 2, shade: leaf(0.4) })));
  many(pine(), foliage(0.03), pines);
  many(oak(), foliage(0.03), oaks);
  // Bushes and tufts along the track.
  many(bush(), foliage(0.05), bushes);
  group.add(feet([...pines, ...oaks, ...bushes].map(({ x, z, size }) => [x, z, size])));
  many(tuft(), blades(0.12), everywhere([
    ...scatter(420, -LANES - 0.25, -3.4, () => ({ y: -0.05, size: 0.1 + Math.random() * 0.13, shade: leaf(0.05) })),
    ...scatter(320, -3.4, -9, () => ({ y: -0.05, size: 0.14 + Math.random() * 0.16, shade: leaf(0.2) })),
    ...scatter(260, LANES + 0.12, 2.7, () => ({ y: -0.05, size: 0.09 + Math.random() * 0.1, shade: leaf(0.1) })),
  ]));
  // Lamps, between two signs.
  const posts = everywhere([2.5, 12.5].map((x) => ({ x, z: -2.35 })));
  many(new CylinderGeometry(0.022, 0.035, 2.5, 12).translate(0, 1.25, 0), metal(color('--night')), posts, { shadow: true });
  many(new RoundedBoxGeometry(0.1, 0.05, 0.62, 3, 0.02).translate(0, 2.5, 0.24), metal(color('--night')), posts, { shadow: true });
  many(new RoundedBoxGeometry(0.07, 0.02, 0.4, 2, 0.008).translate(0, 2.47, 0.3), neon(lamplight(), 3), posts);
  const pool = ray({ map: haloTexture(), color: lamplight(), opacity: 0.3 });
  many(flat(4.6, 3.2), pool, posts.map((post) => ({ ...post, y: 0.008, z: -1.1 })));
  // The mist shines under them.
  const cone = drawnTexture(128, (ctx) => {
    for (let row = 0; row < 128; row++) {
      const half = 5 + row * 0.45;
      const ray = ctx.createLinearGradient(64 - half, 0, 64 + half, 0);
      for (let share = 0; share <= 1; share += 0.125) ray.addColorStop(share, `rgb(255 255 255 / ${0.5 * Math.sin(share * Math.PI) ** 2 * (1 - row / 128)})`);
      ctx.fillStyle = ray;
      ctx.fillRect(64 - half, row, 2 * half, 1);
    }
  });
  many(new PlaneGeometry(3.4, 2.5).translate(0, 1.23, 0.3), ray({ map: cone, color: lamplight(), opacity: 0.3 }), posts);
  for (const { x } of posts) {
    const halo = glow(lamplight(), 1.3, 0.35);
    halo.position.set(x, 2.45, -2);
    group.add(halo);
  }
  return group;
}

// null without 3D support.
export function createWalkerView(canvas) {
  const stage = createStage(FIELD, 2048, { bloom: 0.35, daylight: 0.5, vignette: 0.3, air: { sun: [-0.7, 0.12, -1], haze: 0.5, flat: true, meters: 70, power: 0.75 } });
  if (!stage) return null;
  const { scene, sun, sky, look, render } = stage;
  const night = color('--night');
  // What is left of the sun behind the trees draws the edge of whatever stands on the track.
  const rim = new DirectionalLight(color('--ember'), 1.1);
  rim.position.set(FIELD / 2 - 4, 5, -6);
  rim.target.position.set(FIELD / 2, 0, FIELD / 2);
  scene.add(rim, rim.target);
  fill(scene, 0.45, [FIELD, 4, 14], [FIELD / 2, 0, FIELD / 2]);

  const world = new Group(); // moves back as the walker moves forward
  world.position.set(0, -EYE, FIELD / 2);
  const scenery = buildScenery();
  world.add(scenery);
  scene.add(
    world,
    // Far away, they hardly move: they stay around the camera.
    mountains({ period: 60, copies: 2, near: 42, far: 60, height: 12, seed: 2 }).translateX(FIELD / 2).translateY(-EYE),
  );

  const posts = new Map(); // meter: its sign, kept while it is around
  function remove(meter) {
    discard(posts.get(meter));
    posts.delete(meter);
  }

  // The end of the race: squares across the track, and a wide lit sign.
  function finish(group) {
    const squares = drawnTexture(256, (ctx) => {
      for (let n = 0; n < 128; n++) {
        ctx.fillStyle = (n + (n >> 3)) % 2 ? '#111' : '#eee';
        ctx.fillRect((n % 8) * 32, (n >> 3) * 16, 32, 16);
      }
    });
    const strip = new Mesh(flat(0.8, 2 * LANES - 0.1), paint(0x7d8783, { map: squares, roughness: 0.9 }));
    strip.position.set(0, 0.008, LANES + 0.55);
    strip.receiveShadow = true;
    const text = sign(t('FINISH'), 1.9, color('--ink'));
    text.position.set(0, 2.38, 0.06);
    const beams = [-1.05, 1.05].map((x) => solid(new RoundedBoxGeometry(0.09, 2.75, 0.09, 3, 0.03), neon(color('--sun'), 2), x, 1.37));
    const halos = beams.map(({ position }) => {
      const halo = glow(color('--sun'), 2.4, 0.4);
      halo.position.copy(position);
      return halo;
    });
    group.add(strip, text, ...beams, ...halos, solid(new RoundedBoxGeometry(2.1, 0.6, 0.06, 3, 0.02), neon(color('--mist'), 0.9), 0, 2.36));
  }

  function post(meter) {
    const group = new Group();
    group.position.set(meter, 0, -LANES - 0.55);
    world.add(group);
    posts.set(meter, group);
    if (meter && meter === walker.race) return finish(group);
    const text = sign(`${meter} m`, 0.8, color('--mist'));
    text.position.set(0, 2.02, 0.05);
    const steel = metal(color('--night'));
    const strip = new Mesh(flat(0.045, 2 * LANES - 0.1), neon(color('--sun'), 0.8));
    strip.position.set(0, 0.006, LANES + 0.55);
    group.add(
      ...[-0.3, 0.3].map((x) => solid(new CylinderGeometry(0.022, 0.022, 1.9, 12), steel, x, 0.95)),
      solid(new RoundedBoxGeometry(0.86, 0.42, 0.04, 3, 0.02), neon(color('--sun'), 1.3), 0, 2.02, -0.01),
      solid(new RoundedBoxGeometry(0.82, 0.38, 0.06, 3, 0.02), metal(color('--ink')), 0, 2.02),
      text, strip,
    );
  }

  // Each foot that lands leaves a mark of light on the track, and a ring that spreads.
  const prints = Array.from({ length: STEPS }, () => {
    const material = () => ray({ color: color('--sun') });
    const mark = new Mesh(new CircleGeometry(0.5, 24).rotateX(-Math.PI / 2), material());
    const ring = new Mesh(new RingGeometry(0.42, 0.5, 40).rotateX(-Math.PI / 2), material());
    world.add(mark, ring);
    return { mark, ring, age: Infinity };
  });
  let next = 0;
  function land(x, z, length) {
    const print = prints[next++ % STEPS];
    print.age = 0;
    print.mark.position.set(x, 0.01, z);
    print.mark.scale.set(length, 1, 0.13);
    print.ring.position.set(x, 0.012, z);
  }

  let walker = null; // the drawing of the one that walks
  function setWalker(game, body) {
    if (walker) discard(walker.group);
    follow = createCamera();
    for (const print of prints) print.age = Infinity;
    for (const meter of [...posts.keys()]) remove(meter);
    const group = new Group();
    const hips = Array.from({ length: game.first - 3 }, (_, n) => 3 + n);
    // Positions of the hips in the frame of the body, measured on the walker standing straight.
    const [cx, cy] = [(game.x[0] + game.x[1]) / 2, (game.y[0] + game.y[1]) / 2];
    const { group: trunk, eyes, wagging, rings, arms } = buildBody(body, hips.map((n) => [game.x[n] - cx, 0]));
    group.add(trunk);
    const { thigh, shin, foot } = game.leg;
    const spider = game.legs === 'spider'; // thin legs that end in a point
    const dark = metal(night.clone().multiplyScalar(0.7), { roughness: 0.45 });
    const cloth = armor(SHINE);
    const legs = Array.from({ length: game.count }, (_, n) => {
      const near = n % 2 === 0;
      if (body === 'person') {
        const parts = buildLeg(cloth, game.leg, 1, spider).map((part) => {
          part.rotation.y = AHEAD;
          return new Group().add(part);
        });
        group.add(...parts);
        return { parts, z: near ? 0.095 : -0.095, down: true };
      }
      const skin = varnish(near ? color('--mist') : color('--steel').lerp(night, 0.35));
      const light = near ? neon(color('--sun'), 2) : neon(color('--green'), 1);
      const parts = spider
        ? [limb(thigh, 0.052, 0.036, skin, dark), limb(shin, 0.048, 0.014, skin, dark), new Group()]
        : [limb(thigh, 0.082, 0.05, skin, dark), limb(shin, 0.066, 0.036, skin, dark), new Group()];
      parts[0].add(hub(0.074, 0.17, dark, light));
      parts[1].add(hub(spider ? 0.056 : 0.066, 0.15, dark, light));
      if (spider) parts[2].add(solid(new CapsuleGeometry(0.016, foot, 4, 12).rotateZ(Math.PI / 2), dark, foot / 2, 0.016));
      else {
        const toe = solid(new SphereGeometry(0.062, 24, 16), skin, foot * 0.92, 0.045);
        toe.scale.set(1.1, 0.75, 1.05);
        parts[2].add(
          solid(new SphereGeometry(0.04, 20, 16), skin, 0, 0.07),
          solid(new RoundedBoxGeometry(foot + 0.12, 0.035, 0.14, 3, 0.015), dark, foot / 2, 0.018),
          solid(new RoundedBoxGeometry(foot * 0.85, 0.07, 0.12, 4, 0.03), skin, foot * 0.42, 0.055),
          toe,
        );
      }
      group.add(...parts);
      return { parts, z: (near ? 1 : -1) * (body === 'ball' ? 0.2 : 0.14), down: true };
    });
    world.add(group);
    walker = { group, trunk, eyes, wagging, rings, legs, arms, print: foot + (spider ? 0.04 : 0.14), span: body === 'worm' ? 1.25 : 1, race: game.race, rise: cy - game.y[3] };
  }

  let follow;
  let clock = 0; // ms
  // before holds the points one step earlier, as { x, y }; progress goes from 0 to 1 between the two.
  function draw({ before, game, progress, elapsed }) {
    clock += elapsed;
    breeze.value = calm ? 0 : clock / 1000;
    const x = (i) => before.x[i] + (game.x[i] - before.x[i]) * progress;
    const y = (i) => before.y[i] + (game.y[i] - before.y[i]) * progress;
    const angle = (a, b) => Math.atan2(y(b) - y(a), x(b) - x(a));
    const lean = angle(0, 1);
    walker.trunk.position.set(
      (x(0) + x(1)) / 2 + Math.sin(lean) * walker.rise, (y(0) + y(1)) / 2 - Math.cos(lean) * walker.rise, 0,
    );
    walker.trunk.rotation.z = lean;
    walker.legs.forEach((leg, n) => {
      const { parts, z } = leg;
      const knee = game.first + 3 * n;
      const [hip, heel, toe] = [game.hip(n), knee + 1, knee + 2];
      parts[0].position.set(x(hip), y(hip), z);
      parts[0].rotation.z = angle(hip, knee) + Math.PI / 2;
      parts[1].position.set(x(knee), y(knee), z);
      parts[1].rotation.z = angle(knee, heel) + Math.PI / 2;
      parts[2].position.set(x(heel), y(heel), z);
      parts[2].rotation.z = angle(heel, toe);
      const down = game.down[heel] || game.down[toe];
      if (down && !leg.down) land((game.x[heel] + game.x[toe]) / 2, z, walker.print);
      leg.down = down;
    });
    // Arms are only for show: they swing with the opposite leg and weigh nothing.
    walker.arms.forEach(({ side, upper, lower }, n) => {
      const swing = walker.legs[1 - n].parts[0].rotation.z - lean;
      upper.rotation.set(swing * 0.8, 0, side * 0.1);
      lower.rotation.x = 0.75 + Math.max(0, swing) * 0.6;
    });
    // It blinks now and then, and shuts its eyes when it falls.
    const open = game.fallen ? 0.15 : clock % 3400 < 130 ? 0.1 : 1;
    for (const part of walker.eyes) part.scale.y = open;
    for (const part of walker.wagging) part.rotation.x = game.fallen ? 0 : 0.5 * Math.sin(clock / 130);

    // A wave runs along the worm, too small to leave the hips.
    if (!calm && !game.fallen) walker.rings.forEach((ring, n) => {
      ring.position.z = 0.03 * Math.sin(clock / 170 + n * 0.75);
      ring.scale.x = 0.62 + 0.07 * Math.sin(clock / 170 + n * 0.75);
    });

    for (const print of prints) {
      print.age += elapsed;
      const left = Math.max(0, 1 - print.age / PRINT);
      const spread = Math.min(1, print.age / 450);
      print.mark.visible = left > 0;
      print.mark.material.opacity = 0.55 * left ** 1.5;
      print.ring.visible = spread < 1;
      print.ring.scale.setScalar(0.25 + 0.75 * spread);
      print.ring.material.opacity = 0.7 * (1 - spread) ** 1.5;
    }

    const eye = follow((x(0) + x(1)) / 2, elapsed);
    world.position.x = FIELD / 2 - eye;
    scenery.position.x = Math.round(eye / REPEAT) * REPEAT;
    const around = Math.round(eye / MARK) * MARK;
    for (const meter of [...posts.keys()]) if (Math.abs(meter - around) > 3 * MARK) remove(meter);
    for (const near of [around - MARK, around, around + MARK, around + 2 * MARK]) if (near >= 0 && !posts.has(near)) post(near);
    look(FIELD / 2, FIELD / 2, Math.max(3.4, FIELD * Math.min(1.4, canvas.clientWidth / canvas.clientHeight) * 0.56) * walker.span, 1.47);
    render(canvas);
  }

  return { setWalker, draw, world, body: () => walker };
}
