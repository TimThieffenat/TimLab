// Draws Flappy in 3D, seen from the side: a flock of small robot birds above a forest, at dusk. The rules are in
// game.js: nothing here changes them.
//   const view = createFlappyView(canvas, 101);        room for 101 birds, or null without 3D support
//   view.setFlock(shades);                             a new flight; one shade per bird, from 0 (steel) to 1 (green)
//   view.draw({ before, flock, progress, elapsed, leader, you });
//   view.birdAt(event, flock);                         the bird under the pointer, or -1
import {
  AdditiveBlending, BufferGeometry, CircleGeometry, ConeGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Euler, ExtrudeGeometry, Float32BufferAttribute, Fog, Group,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Object3D, Quaternion, Shape, ShapeGeometry, SphereGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, createStage, drawnTexture, glow, metal, neon, paint } from '../scene.js';
import { blades, breeze, bush, foliage, lawn, oak, pine, tuft } from '../trees.js';
import { GATE, HEIGHT, MAX_FALL } from './game.js';

const SIZE = 16; // of the stage: only sets how far its lights and shadows reach
const TALL = 11.2; // height of the world in sight
const REPEAT = 24; // after this distance, the scenery starts again
const GATES = 12; // at most, at the same time
const DEEP = 5; // depth of a gate: the whole flock goes through it
const COLUMN = 13; // long enough to leave the picture
const TRAIL = 40; // points of the line of light behind the bird that is followed
const FLAP_MS = 260;
const FRONT = 2; // where the visitor flies, before the flock

const mix = (a, b, share) => a + (b - a) * share;
// Spreads birds evenly, without a pattern: always the same place for the same bird.
const scatter = (n, turn) => (n * turn) % 1;

// Pieces of a bird that flies toward x. Each one is drawn once for the whole flock.
function pieces() {
  const body = new SphereGeometry(0.3, 28, 20).scale(1.12, 0.95, 0.95);
  const visor = new SphereGeometry(0.255, 24, 16).scale(0.95, 0.75, 0.95).translate(0.115, 0.045, 0);
  const tail = [-0.3, 0, 0.3].map((turn) => new RoundedBoxGeometry(0.26, 0.035, 0.11, 2, 0.015).translate(-0.13, 0, 0).rotateY(turn).rotateZ(-0.25).translate(-0.27, 0.05, 0));
  const eyes = [1, -1].map((side) => new SphereGeometry(0.05, 14, 10).scale(0.45, 1.25, 0.85).translate(0.342, 0.075, side * 0.095));
  const beak = new ConeGeometry(0.06, 0.17, 14).rotateZ(-Math.PI / 2).scale(1, 0.8, 1.1).translate(0.42, -0.045, 0);
  // A wing starts at the shoulder and goes out along z.
  const outline = new Shape();
  outline.moveTo(0.13, 0);
  outline.quadraticCurveTo(0.15, 0.3, -0.08, 0.5);
  outline.quadraticCurveTo(-0.24, 0.52, -0.21, 0.36);
  outline.quadraticCurveTo(-0.24, 0.16, -0.15, 0);
  const wing = new ExtrudeGeometry(outline, { depth: 0.02, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 10 }).rotateX(Math.PI / 2);
  return { body, wing, dark: mergeGeometries([visor.toNonIndexed(), ...tail]), eyes: mergeGeometries(eyes), beak };
}

// The forest below. Everything comes back every REPEAT, so it never ends.
function buildForest() {
  const group = new Group();
  const night = color('--night');
  const green = color('--green');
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
      const shade = green.clone().lerp(night, dark + Math.random() * 0.3);
      for (let copy = 0; copy < 5; copy++) {
        spot.position.x = x + (copy - 2.5) * REPEAT;
        spot.updateMatrix();
        mesh.setMatrixAt(n * 5 + copy, spot.matrix);
        mesh.setColorAt(n * 5 + copy, shade);
      }
    }
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  many(pine(), foliage(0.03), 16, -9, -36, 5.5, 0.35);
  many(pine(), foliage(0.03), 5, -5, -8, 3, 0.25);
  many(oak(), foliage(0.03), 7, -7, -30, 5, 0.3);
  many(bush(), foliage(0.05), 9, -3.2, -6, 2.6, 0.3);
  many(tuft(), blades(0.12), 260, 4, -5, 0.3, 0.05);
  return group;
}

// Far mountains. The curve comes back every REPEAT, like the forest.
function mountains(distance, height, value, waves) {
  const shape = new Shape();
  const wide = 5 * REPEAT;
  shape.moveTo(-wide / 2, -8);
  for (let x = -wide / 2; x <= wide / 2; x += 0.5) {
    shape.lineTo(x, height + waves.reduce((sum, [size, times, start]) => sum + size * (1 - 2 * Math.abs(Math.sin((x / REPEAT) * times * Math.PI + start))), 0));
  }
  shape.lineTo(wide / 2, -8);
  const mesh = new Mesh(new ShapeGeometry(shape), new MeshBasicMaterial({ color: value, fog: false }));
  mesh.position.z = -distance;
  return mesh;
}

export function createFlappyView(canvas, most) {
  const stage = createStage(SIZE, 2048, { bloom: 0.35, daylight: 0.85, vignette: 0.35 });
  if (!stage) return null;
  const { scene, camera, sun, look, render } = stage;
  const night = color('--night');
  const horizon = color('--green').lerp(color('--steel'), 0.5).lerp(night, 0.45);
  scene.background = drawnTexture(256, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, `#${color('--ink').getHexString()}`);
    sky.addColorStop(0.72, `#${horizon.getHexString()}`);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 256, 256);
  });
  scene.background.colorSpace = 'srgb';
  scene.fog = new Fog(horizon, 24, 72);
  sun.color.lerp(color('--mist'), 0.5);
  const front = new DirectionalLight(color('--mist'), 1.1); // or the side we see would stay dark
  front.position.set(SIZE / 2 - 3, 5, SIZE + 8);
  front.target.position.set(SIZE / 2, 0, SIZE / 2);
  scene.add(front, front.target);

  const world = new Group(); // moves back as the birds move forwards
  world.position.set(0, -HEIGHT / 2, SIZE / 2);
  const forest = buildForest();
  const ridges = [
    [mountains(46, 6.4, horizon.clone().lerp(night, 0.22), [[1.6, 2, 0.4], [0.7, 5, 1]]), 0.9],
    [mountains(41, 3.6, horizon.clone().lerp(night, 0.45), [[1.3, 3, 1.3], [0.4, 7, 0]]), 0.8],
  ];
  const moon = new Mesh(new CircleGeometry(1.5, 64), new MeshBasicMaterial({ color: color('--mist'), fog: false }));
  moon.position.set(SIZE / 2 + 9, 8, SIZE / 2 - 50);
  const shine = glow(color('--mist'), 11, 0.28);
  shine.material.fog = false;
  shine.position.copy(moon.position).z -= 0.5;
  world.add(forest, ...ridges.map(([mesh]) => mesh));
  scene.add(world, moon, shine);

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
  ]).translate(0, -COLUMN / 2 - 0.3, 0), metal(color('--steel').lerp(night, 0.55), { metalness: 0.5, roughness: 0.5 }), 2 * GATES);
  const ends = crowd(new RoundedBoxGeometry(2 * GATE, 0.42, DEEP, 4, 0.08).translate(0, -0.21, 0), metal(color('--steel'), { metalness: 0.45, roughness: 0.4 }), 2 * GATES);
  const lights = crowd(new RoundedBoxGeometry(2 * GATE + 0.03, 0.05, DEEP + 0.03, 2, 0.02).translate(0, -0.12, 0), neon(color('--sun'), 1.5), 2 * GATES, false);

  const shape = pieces();
  const skin = { metalness: 0.25, roughness: 0.38 };
  const bodies = crowd(shape.body, metal(0xffffff, skin), most);
  const wings = crowd(shape.wing, metal(0xffffff, skin), 2 * most);
  const darks = crowd(shape.dark, metal(color('--ink').multiplyScalar(0.5), { metalness: 0.9, roughness: 0.15 }), most, false);
  const beaks = crowd(shape.beak, paint(color('--mist'), { roughness: 0.5 }), most, false);
  const eyes = crowd(shape.eyes, neon(color('--sun'), 2.2), most, false);
  const [steel, green, white] = ['--steel', '--sun', '--apple'].map(color);
  for (let n = 0; n < most; n++) { // colors must exist before the first picture
    bodies.setColorAt(n, steel);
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
      const shade = n === you ? white : steel.clone().lerp(green, shades[n] ?? 0);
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
    matrix.compose(spot.set(x, y, z), turn.setFromEuler(whole.set(0, -0.4, tilt)), one);
    for (const part of [bodies, darks, beaks]) part.setMatrixAt(n, matrix);
    eyes.setMatrixAt(n, awake ? matrix : none);
    for (const side of [0, 1]) {
      wingMatrix.compose(shoulder.set(-0.02, 0.06, side ? -0.24 : 0.24), beat.setFromEuler(whole.set(side ? wing : -wing, 0, 0)), one);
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
    for (const [mesh, follow] of ridges) mesh.position.x = eye - ((eye * (1 - follow)) % REPEAT);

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
        for (const part of [bodies, darks, beaks, eyes]) part.setMatrixAt(n, none);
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
    for (const part of [columns, ends, lights, bodies, wings, darks, beaks, eyes]) part.instanceMatrix.needsUpdate = true;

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

  return { setFlock, draw, birdAt };
}
