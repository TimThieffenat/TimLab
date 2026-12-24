// Draws Hoot in its forest at dusk. Each tree is a real one from forest.json: a branch for each answer, a bunch of leaves
// for each end. What the answers exclude falls to the ground, and light climbs to what is left. With XGBoost, the small
// trees of the animal that is ahead take their place.
import { CylinderGeometry, DirectionalLight, Fog, Group, InstancedMesh, Mesh, Object3D, Vector3 } from 'three';
import { color, createStage, overlays, paint } from '../scene.js';
import { mountains, stars, sunset } from '../sky.js';
import { blades, breeze, feet, foliage, lawn, pine, tuft } from '../trees.js';
import { createForest } from './forest3d.js';
import { createOwl } from './owl.js';

const FIELD = 16; // width of the picture
const EYE = 3.9; // height the camera looks at

// Where the trees stand, by how many there are: [x, z, height].
const spread = [0.3, -0.4, 0.15, -0.2, 0.35, -0.3, 0.1, 0.4, -0.35, 0.2, -0.15, 0.3, -0.25, 0.4, -0.1, 0.2];
const PLACES = {
  1: [[9.8, 8, 8]],
  4: [[6.4, 5, 6], [8.3, 9.6, 5], [10.6, 4.6, 6.2], [12.7, 9.2, 5]],
  16: spread.map((off, n) => {
    const row = Math.floor(n / 5.5); // 6 behind, 5, then 5 in front
    const [first, count] = [[0, 6], [6, 5], [11, 5]][row];
    const x = [3.4, 5, 5.7][row] + (n - first) * ([11.4, 8.8, 7.4][row] / (count - 1));
    return [x + off, [-1, 5, 9.8][row] + off, 4.6 - 0.7 * row + 0.5 * off];
  }),
};

const GROVE = [9, 8, 7, 6].flatMap((count, row) => Array.from({ length: count }, (_, n) => {
  const off = spread[(n * 5 + row * 3) % spread.length];
  return [[3.2, 5.2, 6, 6.6][row] + (n * [11.6, 9.2, 7.4, 6][row]) / (count - 1) + off, [-1.5, 3, 6.8, 10][row] + off, [3.9, 3.4, 3, 2.7][row] + 0.5 * off];
}));

function many(geometry, material, spots) {
  const mesh = new InstancedMesh(geometry, material, spots.length);
  const spot = new Object3D();
  spots.forEach(([x, y, z, size, shade], n) => {
    spot.position.set(x, y, z);
    spot.scale.setScalar(size);
    spot.rotation.y = n * 2.4;
    spot.updateMatrix();
    mesh.setMatrixAt(n, spot.matrix);
    mesh.setColorAt(n, shade);
  });
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

// treesOf(animal): its trees in XGBoost, for setCount('boost'). null without 3D support. label(tree) is what is written above a tree: { text, good }, or nothing.
export function createHootView(canvas, trees, label, treesOf) {
  const stage = createStage(FIELD, 2048, { bloom: 0.4, daylight: 0.8, vignette: 0.3, dusk: 1 });
  if (!stage) return null;
  const { scene, sun, look, render } = stage;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [night, green, bright, mist, dusk] = ['--night', '--green', '--sun', '--mist', '--dusk'].map(color);
  const world = new Group();
  world.position.y = -EYE;
  scene.add(world);
  scene.fog = new Fog(dusk.clone().lerp(color('--ink'), 0.72), 40, 120);
  sun.intensity *= 1.5;
  const front = new DirectionalLight(mist.clone().lerp(dusk, 0.35), 0.8); // or the side we see would stay dark
  front.position.set(FIELD, 6, 26);
  front.target.position.set(FIELD / 2, 0, FIELD / 2);
  scene.add(front, front.target);

  world.add(lawn(70, 64, 3).translateX(FIELD / 2).translateZ(4));
  const shade = (dark) => green.clone().lerp(night, dark + Math.random() * 0.3);
  const woods = Array.from({ length: 46 }, (_, n) => [-14 + 44 * ((n + Math.random()) / 46), 0, -7 - 14 * Math.random(), 4 + 3.5 * Math.random(), shade(0.5)]);
  world.add(
    many(pine(), foliage(0.03), woods),
    feet(woods.map(([x, , z, size]) => [x, z, size])),
    many(tuft(), blades(0.12), Array.from({ length: 700 }, () => [-2 + 20 * Math.random(), 0, -4 + 19 * Math.random(), 0.12 + 0.2 * Math.random(), shade(0.15)])),
    mountains({ period: 60, copies: 2, near: 38, far: 56, height: 8.5, seed: 5 }).translateX(FIELD / 2),
    stars(260, 90, 26, 58).translateX(FIELD / 2).translateY(8),
  );
  scene.add(sunset({ high: 0.13, side: 0.12 }));

  const owl = createOwl();
  owl.group.scale.setScalar(2.9);
  owl.group.position.set(2.7, 0.62, 10.8);
  owl.group.rotation.y = 0.2;
  const stump = new Mesh(new CylinderGeometry(0.98, 1.2, 0.62, 11, 1), paint(night.clone().lerp(color('--steel'), 0.22), { flatShading: true, roughness: 0.95 }));
  stump.position.set(2.7, 0.31, 10.8);
  stump.castShadow = stump.receiveShadow = true;
  world.add(owl.group, stump);

  const forest = createForest(world, trees);
  const { grown } = forest;
  let grove = null;
  let count = 0;
  function setCount(next) {
    const first = !count;
    count = next;
    grown.forEach((tree, n) => {
      const wanted = PLACES[count]?.[n];
      if (wanted && (first || !tree.group.visible || calm)) tree.place = [wanted[0], wanted[1], first || calm ? wanted[2] : 0]; // a new tree grows from the ground
      tree.wanted = wanted ?? [tree.place[0], tree.place[1], 0];
    });
    if (count !== 'boost') grove = grove?.clear();
  }

  function show(reading, asked) {
    if (count !== 'boost') return forest.show(reading, asked);
    if (grove?.favorite !== reading.favorite) {
      grove?.clear();
      grove = { favorite: reading.favorite, ...createForest(world, treesOf(reading.favorite)) };
      grove.grown.forEach((tree, n) => {
        tree.wanted = GROVE[n];
        tree.place = calm ? GROVE[n] : [GROVE[n][0], GROVE[n][1], 0.4 * GROVE[n][2]];
      });
    }
    grove.show(reading, asked);
  }

  const letters = getComputedStyle(document.documentElement).getPropertyValue('--display');
  overlays.set(canvas, [(ctx, camera) => {
    const dot = canvas.width / canvas.clientWidth;
    const small = count === 16;
    if (count === 'boost') return;
    if (small && canvas.clientWidth < 520) return; // sixteen names would hide the trees of a phone
    const line = (small ? 13 : 19) * dot;
    ctx.font = `700 ${line}px ${letters}`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4 * dot;
    const names = grown.slice(0, count).flatMap((tree, n) => {
      const [x, z, high] = tree.place;
      spot.set(x + tree.top.x * high, high * 1.03 - EYE, z + tree.top.z * high).project(camera);
      const name = label(n);
      return name ? { ...name, left: (spot.x + 1) * canvas.width / 2, top: (1 - spot.y) * canvas.height / 2 - 4 * dot, half: ctx.measureText(name.text).width / 2 } : [];
    });
    // The lowest first. One that would cover another moves above it.
    names.sort((a, b) => b.top - a.top).forEach((name, n) => {
      for (const other of names.slice(0, n)) {
        if (Math.abs(name.left - other.left) < name.half + other.half + 4 * dot && Math.abs(name.top - other.top) < line) name.top = other.top - line;
      }
      ctx.strokeStyle = `#${night.getHexString()}`;
      ctx.strokeText(name.text, name.left, name.top);
      ctx.fillStyle = `#${(name.good ? bright : mist).getHexString()}`;
      ctx.fillText(name.text, name.left, name.top);
    });
  }]);

  const spot = new Vector3();
  let clock = 0;
  return {
    setCount, show, spin: owl.spin,
    draw(elapsed, mood, gaze) {
      clock += calm ? 0 : elapsed;
      breeze.value = clock / 1000;
      const ease = calm ? 1 : 1 - Math.exp(-elapsed / 220);
      for (const tree of [...grown, ...(grove?.grown ?? [])]) {
        tree.place = tree.place.map((value, axis) => value + (tree.wanted[axis] - value) * ease);
        const [x, z, high] = tree.place;
        const visible = high > 0.02;
        if (visible && !tree.group.visible) tree.fresh = true;
        tree.group.visible = visible;
        tree.group.position.set(x, 0, z);
        tree.group.scale.setScalar(high);
        if (visible) forest.move(tree, elapsed);
      }
      owl.update({ elapsed: calm ? 0 : elapsed, mood, look: gaze });
      look(FIELD / 2, FIELD / 2, FIELD, 1.4);
      render(canvas);
    },
  };
}
