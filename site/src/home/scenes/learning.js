// NeuroTrain: a tiny network learns to tell two groups of points apart. The ground is what it thinks:
// high and green where it expects one group, low and dark where it expects the other (learner.js).
import { BoxGeometry, Color, InstancedMesh, Object3D, SphereGeometry } from 'three';
import { color } from '../../demos/scene.js';
import { mix, paint } from './parts.js';
import { examples, Learner, SHAPES } from './learner.js';

const CELLS = [32, 20];
const TOP = (CELLS[0] - CELLS[1]) / 2;
const VIEW = 1.2; // the points stay well inside
const HIGH = 3.4;
const COUNT = 120; // points
const RUN = 10; // seconds on each shape, until the visitor chooses one
const PACE = 100; // batches a second
const LOOK = 1.4; // seconds on each point sent through the network

// What the scene shows right now, for the page around it. changed() is called for each new point.
// choose() is how the visitor takes over: another shape, or a new network.
export const live = {
  learner: null, point: null, shape: 'Crescents', hidden: [8, 8], right: 0, count: COUNT,
  changed() {},
  choose() {},
};

export const still = 7;
export const size = CELLS[0];
export const light = { bloom: 0.2, daylight: 0.75 };

// From the plane of the points to tiles and back: x goes from -1.6 to 1.6 times VIEW.
const toTile = ([x, y]) => [((x / VIEW) * CELLS[1]) / 2 + CELLS[0] / 2, ((y / VIEW) * CELLS[1]) / 2 + CELLS[1] / 2];
const toPoint = (cx, cy) => [((cx + 0.5 - CELLS[0] / 2) / CELLS[1]) * 2 * VIEW, ((cy + 0.5 - CELLS[1] / 2) / CELLS[1]) * 2 * VIEW];

export function create({ scene, look }) {
  scene.background = color('--ink');
  let points = examples(live.shape, COUNT);
  const places = points.map(({ at }) => [...at]); // where the points are drawn: they glide to their next shape
  const count = CELLS[0] * CELLS[1];
  const blocks = new InstancedMesh(new BoxGeometry(0.94, 1, 0.94), paint(0xffffff, { roughness: 0.8 }), count);
  const balls = new InstancedMesh(new SphereGeometry(0.34, 16, 12), paint(0xffffff, { roughness: 0.3 }), points.length);
  for (const mesh of [blocks, balls]) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  points.forEach(({ group }, n) => balls.setColorAt(n, color(group ? '--sun' : '--sky')));
  const [low, high] = [color('--night'), color('--green')];
  const shade = new Color();
  const pose = new Object3D();
  const heights = new Float32Array(count).fill(HIGH / 2);
  look(size / 2 + 0.07, size / 2 + 0.4, 39.5, 0.5);

  let learner = new Learner(live.hidden);
  let age = 0;
  let looked = LOOK;
  let guided = true;

  function show(shape) {
    live.shape = shape;
    points = examples(shape, COUNT);
    age = 0;
    looked = LOOK;
  }

  function update(_, elapsed, batches = Math.round(PACE * elapsed)) {
    age += elapsed;
    if (guided && age > RUN) {
      const shapes = Object.keys(SHAPES);
      show(shapes[(shapes.indexOf(live.shape) + 1) % shapes.length]);
    }
    for (let n = 0; n < batches; n++) learner.train(points);
    looked += elapsed;
    if (looked >= LOOK) {
      looked = 0;
      Object.assign(live, { learner, point: points[Math.floor(Math.random() * COUNT)], right: learner.score(points) });
      live.changed();
    }
    const follow = Math.min(1, elapsed * 8);
    for (let n = 0; n < count; n++) {
      const [cx, cy] = [n % CELLS[0], Math.floor(n / CELLS[0])];
      const sure = learner.guess(toPoint(cx, cy));
      heights[n] += (0.3 + sure * HIGH - heights[n]) * follow;
      pose.position.set(cx + 0.5, heights[n] / 2 - 1, cy + 0.5 + TOP);
      pose.scale.set(1, heights[n], 1);
      pose.updateMatrix();
      blocks.setMatrixAt(n, pose.matrix);
      blocks.setColorAt(n, shade.copy(low).lerp(high, heights[n] / HIGH));
    }
    points.forEach((point, n) => {
      places[n] = places[n].map((value, axis) => mix(value, point.at[axis], follow));
      const [x, y] = toTile(places[n]);
      const height = heights[Math.floor(y) * CELLS[0] + Math.floor(x)];
      pose.position.set(x, height - 1 + (point === live.point ? 0.8 : 0.3), y + TOP);
      pose.scale.setScalar(point === live.point ? 2.4 : 1);
      pose.updateMatrix();
      balls.setMatrixAt(n, pose.matrix);
    });
    for (const mesh of [blocks, balls]) mesh.instanceMatrix.needsUpdate = true;
    blocks.instanceColor.needsUpdate = true;
  }

  // The network keeps what it knows when only the shape changes.
  live.choose = ({ shape = live.shape, hidden }) => {
    guided = false;
    if (hidden) learner = new Learner((live.hidden = hidden));
    if (hidden || shape !== live.shape) show(shape);
    // Without animations, straight to the result.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) update(0, 1, 1500);
  };
  return update;
}
