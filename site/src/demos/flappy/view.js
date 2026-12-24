// Draws Flappy in 3D, seen from the side: a flock of small crested birds above a forest, at dusk. The rules are in
// game.js: nothing here changes them.
//   const view = createFlappyView(canvas, 101);        room for 101 birds, or null without 3D support
//   view.setFlock(shades);                             a new flight; one shade per bird, from 0 (steel) to 1 (green)
//   view.draw({ before, flock, progress, elapsed, leader, you });
//   view.birdAt(event, flock);                         the bird under the pointer, or -1
import {
  AdditiveBlending, BufferGeometry, CircleGeometry, ConeGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Euler, ExtrudeGeometry, Float32BufferAttribute, Fog, Group,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Object3D, Quaternion, Shape, SphereGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, createStage, drawnTexture, glow, metal, neon, paint, worn } from '../scene.js';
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

// A round body and a head, blended into one skin: how far a point is from it, negative inside.
function depth(x, y, z) {
  const body = (Math.hypot((x + 0.03) / 1.32, (y + 0.03) / 0.98, z / 0.96) - 0.235) * 0.98;
  const head = Math.hypot(x - 0.2, y - 0.13, z) - 0.185;
  const rump = Math.hypot((x + 0.3) / 1.9, y - 0.03, z / 1.1) - 0.09;
  const blend = (a, b, soft) => { const h = Math.max(0, soft - Math.abs(a - b)) / soft; return Math.min(a, b) - h * h * soft * 0.25; };
  return blend(blend(body, head, 0.09), rump, 0.16);
}

// Paints a piece: tone(x, y, z) is how light each point is. It multiplies the color of the bird.
function toned(geometry, tone) {
  const at = geometry.getAttribute('position');
  const tones = Array.from({ length: at.count }, (_, n) => tone(at.getX(n), at.getY(n), at.getZ(n)));
  return geometry.setAttribute('color', new Float32BufferAttribute(tones.flatMap((v) => [v, v, v]), 3));
}

const smooth = (from, to, v) => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };
const [PALE, BACK, CAP] = [1.7, 0.6, 0.1];

// One feather that starts at the origin and goes out along z.
function feather(long, wide, thick = 0.012) {
  const outline = new Shape();
  outline.moveTo(-wide * 0.3, 0);
  outline.quadraticCurveTo(-wide * 0.62, long * 0.7, -wide * 0.12, long);
  outline.quadraticCurveTo(wide * 0.5, long * 0.92, wide * 0.42, long * 0.4);
  outline.lineTo(wide * 0.3, 0);
  return new ExtrudeGeometry(outline, { depth: thick, bevelEnabled: false, curveSegments: 3 }).rotateX(Math.PI / 2);
}

// Pieces of a bird that flies toward x. Each one is drawn once for the whole flock.
export function pieces() {
  const skin = new SphereGeometry(1, 26, 18);
  const at = skin.getAttribute('position');
  const ray = new Vector3();
  for (let n = 0; n < at.count; n++) { // each point slides out from the middle until it meets the skin
    ray.fromBufferAttribute(at, n).normalize();
    let [inside, outside] = [0, 1];
    for (let tries = 0; tries < 18; tries++) {
      const half = (inside + outside) / 2;
      if (depth(0.06 + ray.x * half, 0.03 + ray.y * half, ray.z * half) < 0) inside = half;
      else outside = half;
    }
    at.setXYZ(n, 0.06 + ray.x * inside, 0.03 + ray.y * inside, ray.z * inside);
  }
  skin.computeVertexNormals();
  // A pale chest, a dark cap down to the eyes, and a back in between.
  toned(skin, (x, y, z) => {
    const back = mix(PALE, BACK, smooth(-0.06, 0.03, y - 0.1 * smooth(0.1, 0.3, x) + 0.12 * smooth(0, -0.35, x)));
    return mix(back, CAP, smooth(0.172, 0.19, y + 0.12 * (x - 0.2)) * smooth(-0.02, 0.06, x));
  });
  // A forked tail, and a small crest.
  const tail = [[-0.2, 0.34], [-0.07, 0.27], [0.07, 0.27], [0.2, 0.34]].map(([turn, long], n) => toned(
    feather(long, 0.1).rotateY(-Math.PI / 2 + turn).rotateZ(-0.12).translate(-0.36, 0.05 - 0.004 * (n % 2), 0),
    (x) => mix(BACK, CAP, smooth(-0.5, -0.66, x)),
  ));
  const crest = [[0.5, 0.19], [0.28, 0.21], [0.05, 0.18]].map(([rise, long], n) => toned(
    feather(long, 0.09, 0.02).translate(0, 0.01, 0).rotateY(-Math.PI / 2).rotateX(Math.PI / 2).rotateZ(-rise).translate(0.2 - 0.05 * n, 0.285 - 0.012 * n, 0), () => CAP,
  ));
  const body = mergeGeometries([skin.toNonIndexed(), ...tail, ...crest]);

  // A wing starts at the shoulder and goes out along z: long feathers fanned out, under two rows of short ones.
  const row = (count, long, wide, lift, spread, out, tone) => Array.from({ length: count }, (_, n) => {
    const share = n / (count - 1);
    return toned(
      feather(mix(long * 0.62, long, smooth(0, 1, share)), wide).rotateY(mix(-1.5, -spread, share)).translate(mix(0.02, 0.1, share), lift + 0.003 * n, mix(0.02, out, share)),
      tone,
    );
  });
  const wing = mergeGeometries([
    ...row(8, 0.46, 0.13, 0, 0.3, 0.3, (x, y, z) => mix(BACK, CAP, smooth(0.34, 0.56, Math.hypot(x - 0.06, z * 0.8)))),
    ...row(6, 0.27, 0.13, 0.022, 0.35, 0.28, () => 1.25),
    ...row(5, 0.14, 0.12, 0.042, 0.45, 0.24, () => BACK),
  ]);

  const sides = (geometry, x, y, z) => [1, -1].map((side) => geometry.clone().rotateY(side * 0.5).translate(x, y, side * z));
  const eyes = mergeGeometries([
    ...sides(new SphereGeometry(0.054, 12, 8).scale(1, 1, 0.5), 0.27, 0.15, 0.142),
  ]);
  const dark = mergeGeometries([
    ...sides(new SphereGeometry(0.045, 12, 8).scale(1, 1, 0.5), 0.28, 0.15, 0.158),
  ]);
  const sparkle = mergeGeometries(sides(new SphereGeometry(0.014, 6, 4), 0.295, 0.168, 0.176));
  // Two halves, the upper one longer.
  const beak = mergeGeometries([
    new ConeGeometry(0.052, 0.19, 8).rotateZ(-Math.PI / 2 - 0.12).scale(1, 0.75, 1).translate(0.44, 0.118, 0),
    new ConeGeometry(0.042, 0.13, 8).rotateZ(-Math.PI / 2 + 0.1).scale(1, 0.6, 1).translate(0.41, 0.086, 0),
  ]);
  return { body, wing, dark, eyes, sparkle, beak };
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
  many(tuft(), blades(0.12), 260, 4, -5, 0.3, 0.05);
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
  const face = drawnTexture(256, (ctx) => { // its dark seas, and an edge that turns away from us
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 256, 256);
    ctx.filter = 'blur(7px)';
    ctx.fillStyle = 'rgb(70 66 100 / 0.3)';
    for (const [x, y, wide, high] of [[92, 84, 34, 28], [146, 74, 26, 20], [172, 104, 24, 26], [70, 130, 26, 38], [104, 142, 20, 16], [186, 142, 15, 19], [120, 196, 22, 11]]) {
      ctx.beginPath();
      ctx.ellipse(x, y, wide, high, 0.4, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.filter = 'none';
    const edge = ctx.createRadialGradient(128, 128, 70, 128, 128, 128);
    edge.addColorStop(0, 'rgb(90 80 140 / 0)');
    edge.addColorStop(1, 'rgb(90 80 140 / 0.4)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 256, 256);
  });
  const moon = new Mesh(new CircleGeometry(1.5, 64), new MeshBasicMaterial({ color: color('--mist'), map: face, fog: false }));
  moon.position.set(SIZE / 2 + 9, 8, SIZE / 2 - 50);
  const shine = glow(color('--mist'), 13, 0.3);
  shine.material.fog = false;
  shine.position.copy(moon.position).z -= 0.5;
  world.add(forest, ...ridges.map(([mesh]) => mesh));
  scene.add(sunset({ high: 0.14, side: -0.25 }), world, moon, shine, stars(220, 80, 14, 60).translateX(SIZE / 2).translateY(2));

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
  ]).translate(0, -COLUMN / 2 - 0.3, 0), worn(metal(color('--steel').lerp(night, 0.55), { metalness: 0.5, roughness: 0.5 }), 3), 2 * GATES);
  const ends = crowd(new RoundedBoxGeometry(2 * GATE, 0.42, DEEP, 4, 0.08).translate(0, -0.21, 0), worn(metal(color('--steel'), { metalness: 0.45, roughness: 0.4 }), 2.5), 2 * GATES);
  const lights = crowd(new RoundedBoxGeometry(2 * GATE + 0.03, 0.05, DEEP + 0.03, 2, 0.02).translate(0, -0.12, 0), neon(color('--sun'), 1.5), 2 * GATES, false);

  const shape = pieces();
  const skin = { metalness: 0.1, roughness: 0.55, vertexColors: true };
  const bodies = crowd(shape.body, metal(0xffffff, skin), most);
  const wings = crowd(shape.wing, metal(0xffffff, skin), 2 * most);
  const darks = crowd(shape.dark, paint(color('--ink').multiplyScalar(0.4), { roughness: 0.15 }), most, false);
  const beaks = crowd(shape.beak, paint(color('--mist'), { roughness: 0.5 }), most, false);
  const eyes = crowd(shape.eyes, paint(color('--mist'), { emissive: color('--mist'), emissiveIntensity: 0.35, roughness: 0.3 }), most, false);
  const sparkles = crowd(shape.sparkle, neon(color('--apple'), 1), most, false);
  const [steel, green, white] = ['--steel', '--sun', '--apple'].map(color);
  const yourCoat = white.clone().multiplyScalar(0.62); // its chest is lighter than that, and must not glare
  const mint = green.clone().lerp(white, 0.2); // pale, or the birds get lost in the forest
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
    matrix.compose(spot.set(x, y, z), turn.setFromEuler(whole.set(0, -0.4, tilt)), one);
    for (const part of [bodies, darks, beaks]) part.setMatrixAt(n, matrix);
    for (const part of [eyes, sparkles]) part.setMatrixAt(n, awake ? matrix : none); // only a dark line stays when they are shut
    for (const side of [0, 1]) {
      wingMatrix.compose(shoulder.set(0, 0.08, side ? -0.17 : 0.17), beat.setFromEuler(whole.set(side ? wing : -wing, 0, 0)), one);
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
        for (const part of [bodies, darks, beaks, eyes, sparkles]) part.setMatrixAt(n, none);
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
    for (const part of [columns, ends, lights, bodies, wings, darks, beaks, eyes, sparkles]) part.instanceMatrix.needsUpdate = true;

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
