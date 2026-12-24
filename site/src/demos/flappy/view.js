// Draws Flappy in 3D, seen from the side: a flock of small robot owls above a forest, at dusk. The rules are in
// game.js: nothing here changes them.
//   const view = createFlappyView(canvas, 101);        room for 101 birds, or null without 3D support
//   view.setFlock(shades);                             a new flight; one shade per bird, from 0 (steel) to 1 (green)
//   view.draw({ before, flock, progress, elapsed, leader, you });
//   view.birdAt(event, flock);                         the bird under the pointer, or -1
import {
  AdditiveBlending, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Euler, ExtrudeGeometry, Float32BufferAttribute, Fog, Group,
  InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, Object3D, Quaternion, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, createStage, glow, metal, neon, paint, worn } from '../scene.js';
import { moon } from '../moon.js';
import { mountains, stars, sunset } from '../sky.js';
import { blades, breeze, bush, feet, foliage, lawn, oak, pine, tuft } from '../trees.js';
import { GATE, HEIGHT, MAX_FALL } from './game.js';

const SIZE = 16; // of the stage: only sets how far its lights and shadows reach
const TALL = 11.2; // height of the world in sight
const REPEAT = 24; // after this distance, the scenery starts again
const RANGE = 60; // the same for the mountains
const GATES = 12; // at most, at the same time
const DEEP = 5; // depth of a gate: the whole flock goes through it
const COLUMN = 13; // long enough to leave the picture
const TRAIL = 40; // points of the line of light behind the bird that is followed
const FLAP_MS = 260;
const FRONT = 2; // where the visitor flies, before the flock

const mix = (a, b, share) => a + (b - a) * share;
// Spreads birds evenly, without a pattern: always the same place for the same bird.
const scatter = (n, turn) => (n * turn) % 1;

// Paints a piece: tone(x, y, z) is how light each point is. It multiplies the color of the bird.
function toned(geometry, tone) {
  const at = geometry.getAttribute('position');
  const tones = Array.from({ length: at.count }, (_, n) => tone(at.getX(n), at.getY(n), at.getZ(n)));
  return geometry.setAttribute('color', new Float32BufferAttribute(tones.flatMap((v) => [v, v, v]), 3));
}

const LEAN = 0.9; // how far its body leans forward to fly
const SCALE = 0.72; // Hoot stands about 1 tall
const SHOULDER = [0.13 * SCALE, 0.115 * SCALE, 0.215 * SCALE];
const [PLATE, DARK] = [0.55, 0.22]; // how light its feathers are, next to its shell

// A flat feather that hangs from its top.
function feather(wide, long, thick, bevelEnabled = true) {
  const shape = new Shape();
  shape.moveTo(-wide * 0.42, 0);
  shape.lineTo(wide * 0.42, 0);
  shape.bezierCurveTo(wide * 0.62, -long * 0.6, wide * 0.3, -long * 0.9, 0, -long);
  shape.bezierCurveTo(-wide * 0.3, -long * 0.9, -wide * 0.62, -long * 0.6, -wide * 0.42, 0);
  return new ExtrudeGeometry(shape, { depth: thick, bevelEnabled, bevelSize: thick * 0.5, bevelThickness: thick * 0.5, bevelSegments: 1, curveSegments: bevelEnabled ? 4 : 3 });
}

const join = (list) => mergeGeometries(list.map((geometry) => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  return flat.deleteAttribute('uv');
}));

// Pieces of Hoot, the robot owl of demos/hoot/owl.js, in flight toward x: the same shapes, but far fewer triangles, as each
// one is drawn once for the whole flock. gaze is how far the head turns to its right, in radians.
export function pieces(gaze = 0) {
  // Made like Hoot, looking along z, then turned.
  const ahead = (list) => join(list).rotateY(Math.PI / 2).scale(SCALE, SCALE, SCALE);
  const outline = [[0, 0.1], [0.13, 0.105], [0.215, 0.17], [0.262, 0.28], [0.27, 0.38], [0.25, 0.5], [0.205, 0.6], [0.13, 0.655], [0, 0.66]];
  const widthAt = (y) => {
    const n = outline.findIndex(([, high]) => high > y);
    const [[a, low], [b, high]] = [outline[n - 1], outline[n]];
    return mix(a, b, (y - low) / (high - low));
  };
  const lean = (geometry) => geometry.translate(0, -0.38, 0).rotateX(LEAN);
  const turned = (geometry) => geometry.rotateY(-gaze).translate(0, 0.29, 0.29);
  const both = (make) => [1, -1].flatMap(make);
  const even = (geometry, tone) => toned(geometry, () => tone);

  // The breast: rows of small feathers, one over the other, and a lit one in the middle, like a heart.
  const breast = [];
  let heart;
  for (let row = 0; row < 5; row++) {
    const y = 0.27 + row * 0.066;
    const count = [5, 6, 7, 6, 5][row];
    for (let n = 0; n < count; n++) {
      const aside = (n - (count - 1) / 2) * 0.285;
      const wide = widthAt(y);
      const out = wide + 0.016;
      const one = lean(feather(0.086, 0.11, 0.014, false).rotateX(Math.atan((wide - widthAt(y - 0.1)) / 0.1) - 0.09).rotateY(aside).translate(Math.sin(aside) * out, y, Math.cos(aside) * out));
      if (row === 2 && n === (count - 1) / 2) heart = one;
      else breast.push(even(one, (row + n) % 2 ? PLATE : 1));
    }
  }
  const tail = [-0.28, 0.28, 0].map((aside) => even(lean(feather(0.13, aside ? 0.3 : 0.34, 0.014).rotateX(0.12).rotateZ(aside * 0.9).translate(aside * 0.16, 0.2, -0.1)), aside ? PLATE : DARK));

  // The head: tufts, a brow that comes down to the beak, and a dish around each eye.
  const eye = (side, geometry) => turned(geometry.rotateY(side * 0.24).translate(side * 0.108, 0.012, 0.163));
  const disc = (radius, back, long) => new CylinderGeometry(radius, back, long, 20).rotateX(Math.PI / 2);
  const face = both((side) => [
    even(eye(side, disc(0.128, 0.1, 0.035)), PLATE),
    even(turned(feather(0.065, 0.29, 0.016).translate(0, 0, -0.012).rotateX(0.45).rotateZ(side * (Math.PI / 2 + 0.36)).translate(side * 0.004, 0.083, 0.225)), PLATE),
    even(turned(new ConeGeometry(0.056, 0.2, 5).scale(1, 1, 0.5).rotateX(-0.12).rotateZ(-side * 0.42).translate(side * 0.185, 0.2, 0.005)), 1),
  ]);
  const body = ahead([
    even(lean(new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 24)), 1),
    even(turned(new SphereGeometry(0.225, 20, 14).scale(1.12, 0.85, 0.92)), 1),
    ...breast, ...tail, ...face,
  ]);

  // A wing starts at the shoulder and goes out along z: long feathers fanned out under a round plate.
  const wing = join([
    ...[[0.2, 0.6, -0.1, DARK], [0.2, 0.55, -0.42, DARK], [0.2, 0.47, -0.76, PLATE], [0.19, 0.38, -1.1, PLATE], [0.19, 0.38, -0.2, 1], [0.18, 0.3, -0.7, 1]].map(([wide, long, turn, tone], n) => even(
      feather(wide, long, 0.014).rotateX(-Math.PI / 2).rotateY(turn).translate(-0.02 * (n % 4), n < 4 ? -0.006 * n : 0.026, 0), tone,
    )),
    even(new SphereGeometry(0.082, 14, 10).scale(1.35, 0.7, 1), 1),
  ]).scale(SCALE, SCALE, SCALE);

  const dark = ahead([
    lean(new CylinderGeometry(0.15, 0.17, 0.09, 20).translate(0, 0.665, 0)),
    ...both((side) => [
      eye(side, disc(0.094, 0.094, 0.05)),
      // Its feet are folded under the tail.
      ...[-0.4, 0, 0.4].map((aside) => lean(new ConeGeometry(0.022, 0.13, 6).rotateX(Math.PI - 0.5).rotateY(aside).translate(side * 0.105 + aside * 0.05, 0.1, 0.05))),
    ]),
    turned(new ConeGeometry(0.04, 0.14, 4).rotateY(Math.PI / 4).rotateX(Math.PI - 0.32).translate(0, -0.045, 0.25)),
  ]);
  const eyes = ahead([
    heart,
    ...both((side) => [eye(side, new TorusGeometry(0.069, 0.016, 5, 20).translate(0, 0, 0.032)), eye(side, new SphereGeometry(0.02, 8, 6).translate(side * -0.01, 0, 0.032))]),
  ]);
  return { body, wing, dark, eyes };
}

const COATS = {
  shell: (shade) => metal(shade, { metalness: 0.45, roughness: 0.38, vertexColors: true }),
  dark: () => paint(color('--ink').multiplyScalar(0.4), { roughness: 0.25 }),
  eyes: () => new MeshBasicMaterial({ color: color('--sun').multiplyScalar(1.6) }),
};

// One bird for another scene, facing +x, about 1 long. flap(angle) lifts both wings, in radians.
export function buildBird(shade) {
  const { wing, ...rest } = pieces();
  const bird = new Group();
  const coat = COATS.shell(shade);
  for (const [name, shape] of Object.entries(rest)) bird.add(new Mesh(shape, name === 'body' ? coat : COATS[name]()));
  const wings = [1, -1].map((side) => {
    const mesh = new Mesh(wing, coat);
    mesh.position.set(SHOULDER[0], SHOULDER[1], side * SHOULDER[2]);
    mesh.scale.z = side;
    return mesh;
  });
  bird.add(...wings);
  bird.traverse((mesh) => { mesh.castShadow = mesh.receiveShadow = true; });
  return { bird, flap: (angle) => wings.forEach((mesh, n) => { mesh.rotation.x = n ? angle : -angle; }) };
}

// The forest below. Everything comes back every REPEAT, so it never ends.
function buildForest() {
  const group = new Group();
  const night = color('--night');
  const green = color('--green');
  const gray = color('--sky');
  const trees = [];
  const ground = lawn(5 * REPEAT, 44, 4, REPEAT);
  ground.position.z = -16;
  group.add(ground);
  const many = (geometry, material, count, near, far, size, dark) => {
    const mesh = new InstancedMesh(geometry, material, count * 5);
    const spot = new Object3D();
    for (let n = 0; n < count; n++) {
      const x = ((n + Math.random()) / count) * REPEAT;
      spot.position.z = mix(near, far, Math.random());
      spot.scale.setScalar(size * (0.75 + Math.random() * 0.5));
      spot.rotation.y = Math.random() * 7;
      const shade = green.clone().lerp(night, dark + Math.random() * 0.3).lerp(gray, Math.random() * 0.12);
      for (let copy = 0; copy < 5; copy++) {
        spot.position.x = x + (copy - 2.5) * REPEAT;
        spot.updateMatrix();
        mesh.setMatrixAt(n * 5 + copy, spot.matrix);
        mesh.setColorAt(n * 5 + copy, shade);
        if (size > 1) trees.push([spot.position.x, spot.position.z, spot.scale.x]);
      }
    }
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  many(pine(), foliage(0.03), 16, -9, -36, 5.5, 0.5);
  many(pine(), foliage(0.03), 5, -5, -8, 3, 0.4);
  many(oak(), foliage(0.03), 7, -7, -30, 5, 0.45);
  many(bush(), foliage(0.05), 9, -3.2, -6, 2.6, 0.3);
  many(tuft(), blades(0.12), 700, 4, -13, 0.34, 0.05);
  group.add(feet(trees));
  return group;
}

export function createFlappyView(canvas, most) {
  const stage = createStage(SIZE, 2048, { bloom: 0.35, daylight: 0.6, vignette: 0.35, dusk: 1 });
  if (!stage) return null;
  const { scene, camera, sun, sky, look, render } = stage;
  const night = color('--night');
  const horizon = color('--dusk').lerp(color('--ink'), 0.72);
  scene.fog = new Fog(horizon, 30, 170);
  sky.intensity *= 0.6;
  const front = new DirectionalLight(color('--mist').lerp(color('--dusk'), 0.55), 0.4); // or the side we see would stay dark
  front.position.set(SIZE / 2 - 3, 5, SIZE + 8);
  front.target.position.set(SIZE / 2, 0, SIZE / 2);
  scene.add(front, front.target);

  const world = new Group(); // moves back as the birds move forward
  world.position.set(0, -HEIGHT / 2, SIZE / 2);
  const forest = buildForest();
  // Far mountains follow the birds, and hardly seem to move.
  const ridges = [
    [mountains({ period: RANGE, copies: 3, near: 36, far: 48, height: 6, seed: 3 }), 0.8],
    [mountains({ period: RANGE, copies: 3, near: 42, far: 62, height: 14, seed: 4 }), 0.9],
  ];
  const pale = moon(2.3);
  pale.position.set(SIZE / 2 + 9, 8.8, SIZE / 2 - 50);
  world.add(forest, ...ridges.map(([mesh]) => mesh));
  scene.add(sunset({ high: 0.14, side: -0.25 }), world, pale, stars(220, 80, 14, 60).translateX(SIZE / 2).translateY(2));

  const crowd = (geometry, material, count, shadow = true) => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    world.add(mesh);
    return mesh;
  };

  // Gates: a column from the ground, one from the sky, each with a wider end and a line of light around the opening.
  const post = (x, z) => new RoundedBoxGeometry(0.2, COLUMN, 0.2, 2, 0.05).translate(x, 0, z);
  const side = GATE - 0.2;
  const columns = crowd(mergeGeometries([
    new RoundedBoxGeometry(2 * side, COLUMN, DEEP - 0.4, 2, 0.05),
    ...[-side, 0, side].flatMap((x) => [post(x, DEEP / 2 - 0.2), post(x, 0.2 - DEEP / 2)]),
  ]).translate(0, -COLUMN / 2 - 0.3, 0), worn(metal(color('--steel').lerp(night, 0.55), { metalness: 0.5, roughness: 0.5 }), 3, 0.004), 2 * GATES);
  const ends = crowd(new RoundedBoxGeometry(2 * GATE, 0.42, DEEP, 4, 0.08).translate(0, -0.21, 0), worn(metal(color('--steel'), { metalness: 0.45, roughness: 0.4 }), 2.5, 0.004), 2 * GATES);
  const lights = crowd(new RoundedBoxGeometry(2 * GATE + 0.03, 0.05, DEEP + 0.03, 2, 0.02).translate(0, -0.12, 0), neon(color('--sun'), 1.5), 2 * GATES, false);

  const shape = pieces(0.5); // looking at us as they fly
  const bodies = crowd(shape.body, COATS.shell(0xffffff), most);
  const wings = crowd(shape.wing, COATS.shell(0xffffff), 2 * most);
  const darks = crowd(shape.dark, COATS.dark(), most, false);
  const eyes = crowd(shape.eyes, COATS.eyes(), most, false);
  const [green, white] = ['--sun', '--apple'].map(color);
  const steel = color('--mist').lerp(color('--steel'), 0.45);
  const [open, out] = [1, 0.14].map((v) => new Color(v, v, v)); // its eyes go out when it falls
  const yourCoat = white.clone().multiplyScalar(0.62); // its chest is lighter than that, and must not glare
  const mint = green.clone().lerp(white, 0.2); // pale, or the birds get lost in the forest
  for (let n = 0; n < most; n++) { // colors must exist before the first picture
    bodies.setColorAt(n, steel);
    eyes.setColorAt(n, open);
    wings.setColorAt(2 * n, steel);
    wings.setColorAt(2 * n + 1, steel);
  }

  // The bird that is followed has a light around it, and leaves a line of light behind.
  const halo = glow(green, 2.6, 0.55);
  const yours = glow(white, 2.6, 0.5);
  const ribbon = new BufferGeometry();
  ribbon.setAttribute('position', new Float32BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(DynamicDrawUsage));
  ribbon.setAttribute('color', new Float32BufferAttribute(Array.from({ length: TRAIL * 2 }, (_, n) => (1 - Math.floor(n / 2) / (TRAIL - 1)) ** 2).flatMap((v) => [v, v, v]), 3));
  ribbon.setIndex(Array.from({ length: TRAIL - 1 }, (_, n) => [0, 1, 2, 2, 1, 3].map((corner) => 2 * n + corner)).flat());
  const trail = new Mesh(ribbon, new MeshBasicMaterial({ color: green, vertexColors: true, transparent: true, opacity: 0.7, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
  trail.frustumCulled = false;
  world.add(halo, yours, trail);

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shades = [];
  let falls = []; // of the birds that hit something: { x, y, speed, turn }
  let flapped = []; // ms since the last flap of each bird
  let path = [];
  let followed = -1;
  let painted = -2;
  let clock = 0;

  function setFlock(newShades) {
    shades = newShades;
    falls = [];
    flapped = Array(most).fill(FLAP_MS);
    path = [];
    painted = -2;
  }

  function paintBirds(you) {
    if (painted === you) return;
    painted = you;
    for (let n = 0; n < most; n++) {
      const shade = n === you ? yourCoat : steel.clone().lerp(mint, shades[n] ?? 0);
      bodies.setColorAt(n, shade);
      wings.setColorAt(2 * n, shade);
      wings.setColorAt(2 * n + 1, shade);
    }
    bodies.instanceColor.needsUpdate = wings.instanceColor.needsUpdate = true;
  }

  const place = (n, you) => (n === you ? [0, FRONT] : [(scatter(n, 0.618) - 0.5) * 1.1, 1.5 - 3.6 * scatter(n, 0.7549)]);

  const [spot, turn, whole, matrix, wingMatrix, one, none] = [new Vector3(), new Quaternion(), new Euler(0, 0, 0, 'ZYX'), new Matrix4(), new Matrix4(), new Vector3(1, 1, 1), new Matrix4().makeScale(0, 0, 0)];
  const shoulder = new Vector3();
  const beat = new Quaternion();

  function drawBird(n, x, y, z, tilt, wing, awake) {
    matrix.compose(spot.set(x, y, z), turn.setFromEuler(whole.set(0, -0.6, tilt)), one);
    for (const part of [bodies, darks]) part.setMatrixAt(n, matrix);
    eyes.setMatrixAt(n, matrix);
    eyes.setColorAt(n, awake ? open : out);
    for (const side of [0, 1]) {
      wingMatrix.compose(shoulder.set(SHOULDER[0], SHOULDER[1], side ? -SHOULDER[2] : SHOULDER[2]), beat.setFromEuler(whole.set(side ? wing : -wing, 0, 0)), one);
      if (side) wingMatrix.scale(shoulder.set(1, 1, -1));
      wings.setMatrixAt(2 * n + side, wingMatrix.premultiply(matrix));
    }
  }

  // before holds { x, y, speed } one step earlier; progress goes from 0 to 1 between the two. leader and you: birds, or -1.
  function draw({ before, flock, progress, elapsed, leader = -1, you = -1 }) {
    clock += elapsed;
    breeze.value = calm ? 0 : clock / 1000;
    paintBirds(you);
    const now = mix(before.x, flock.x, progress);
    const aspect = canvas.clientWidth / canvas.clientHeight || 1;
    const wide = TALL * aspect;
    const eye = now + wide * 0.2;
    world.position.x = SIZE / 2 - eye;
    forest.position.x = Math.round(eye / REPEAT) * REPEAT;
    for (const [mesh, follow] of ridges) mesh.position.x = eye - ((eye * (1 - follow)) % RANGE);

    const slots = 2 * GATES;
    for (let n = 0; n < slots; n++) {
      const gate = flock.gates[n >> 1];
      if (gate) {
        const upper = n % 2;
        const middle = gate[1] - (1 - progress) * gate[2];
        matrix.makeRotationX(upper ? Math.PI : 0).setPosition(gate[0], middle + (upper ? 1 : -1) * (gate[3] / 2), 0);
      }
      for (const part of [columns, ends, lights]) part.setMatrixAt(n, gate ? matrix : none);
    }

    for (let n = 0; n < most; n++) {
      if (n >= flock.y.length) {
        for (const part of [bodies, darks, eyes]) part.setMatrixAt(n, none);
        wings.setMatrixAt(2 * n, none);
        wings.setMatrixAt(2 * n + 1, none);
        continue;
      }
      const [aside, z] = place(n, you);
      if (flock.alive[n]) {
        if (flock.speed[n] > before.speed[n] && flapped[n] > 90) flapped[n] = 0;
        flapped[n] += elapsed;
        const share = Math.min(1, flapped[n] / FLAP_MS);
        // Down in one beat, then back up slowly to glide.
        const wing = share < 0.35 ? mix(0.75, -0.75, share / 0.35) : mix(-0.75, 0.35, (share - 0.35) / 0.65);
        const speed = mix(before.speed[n], flock.speed[n], progress);
        drawBird(n, now + aside, mix(before.y[n], flock.y[n], progress), z, speed > 0 ? speed * 2 : (speed / MAX_FALL) * 0.8, wing, true);
        continue;
      }
      const fall = (falls[n] ??= { x: now + aside, y: flock.y[n], speed: 0.0015, turn: 0 });
      if (fall.y > 0.24) {
        fall.speed -= 0.00002 * elapsed;
        fall.y = Math.max(0.24, fall.y + fall.speed * elapsed);
        fall.turn -= 0.006 * elapsed * (0.5 + scatter(n, 0.31));
      }
      drawBird(n, fall.x, fall.y, z, fall.turn, 0.9, false);
    }
    for (const part of [columns, ends, lights, bodies, wings, darks, eyes]) part.instanceMatrix.needsUpdate = true;
    eyes.instanceColor.needsUpdate = true;

    if (leader !== followed) path = [];
    followed = leader;
    const lit = leader >= 0 && flock.alive[leader];
    halo.visible = trail.visible = lit;
    if (lit) {
      const [aside, z] = place(leader, you);
      const y = mix(before.y[leader], flock.y[leader], progress);
      halo.position.set(now + aside, y, z);
      path.unshift([now + aside - 0.3, y]);
      // One point about every 0.12 of the way, whatever the number of pictures per second.
      if (path.length > 2 && path[1][0] - path[2][0] < 0.12) path.splice(1, 1);
      path.length = Math.min(path.length, TRAIL);
      const points = ribbon.getAttribute('position');
      for (let n = 0; n < TRAIL; n++) {
        const [px, py] = path[Math.min(n, path.length - 1)];
        const half = 0.07 * (1 - n / TRAIL);
        points.setXYZ(2 * n, px, py + half, z);
        points.setXYZ(2 * n + 1, px, py - half, z);
      }
      points.needsUpdate = true;
    }
    yours.visible = you >= 0 && flock.alive[you];
    if (yours.visible) yours.position.set(now, mix(before.y[you], flock.y[you], progress), FRONT);

    look(SIZE / 2, SIZE / 2, wide, 1.44);
    render(canvas);
  }

  function birdAt(event, flock) {
    const box = canvas.getBoundingClientRect();
    const aim = new Vector3(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2, 0.5).unproject(camera).sub(camera.position);
    aim.multiplyScalar((SIZE / 2 - camera.position.z) / aim.z).add(camera.position).sub(world.position);
    let [best, nearest] = [-1, 1];
    flock.y.forEach((y, n) => {
      const gap = Math.hypot(flock.x + place(n)[0] - aim.x, y - aim.y);
      if (flock.alive[n] && gap < nearest) [best, nearest] = [n, gap];
    });
    return best;
  }

  return { setFlock, draw, birdAt, world, halo };
}
