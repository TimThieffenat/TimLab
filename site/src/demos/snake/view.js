// Draws Snake in 3D. The rules are in game.js: nothing here changes them.
import {
  BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, SphereGeometry,
} from 'three';
import { color, createStage } from '../scene.js';
import { SIZE } from './game.js';

const RADIUS = 0.36;
const SPACING = 0.16; // between two beads of the body, close enough to look like a tube
const BEADS = Math.ceil((SIZE * SIZE) / SPACING);
const TILT = 0.2;

const paint = (value, options) => new MeshStandardMaterial({ color: value, roughness: 0.6, ...options });

// A point of the path that rounds the corners between cells. s is in cells, 0 being the middle of the first one.
function along(path, s) {
  const i = Math.min(Math.round(s), path.length - 1);
  const [x, y] = path[i];
  const t = s - i + 0.5;
  const middle = ([a, b]) => [(x + a) / 2, (y + b) / 2];
  const before = i > 0 ? middle(path[i - 1]) : [x, y];
  const after = i < path.length - 1 ? middle(path[i + 1]) : [x, y];
  const mix = (n, own) => (1 - t) ** 2 * before[n] + 2 * t * (1 - t) * own + t * t * after[n];
  return [mix(0, x) + 0.5, mix(1, y) + 0.5];
}

// null without 3D support.
export function createSnakeView(canvas, snakeColor) {
  const stage = createStage(SIZE, 1024);
  if (!stage) return null;
  const { scene, look, render } = stage;
  scene.background = color('--ink');

  // A raised board with a checkered floor.
  const night = color('--night');
  const tiles = new InstancedMesh(new BoxGeometry(1, 0.2, 1), paint(0xffffff, { roughness: 0.95 }), SIZE * SIZE);
  const pose = new Object3D();
  const shades = [night, night.clone().lerp(color('--sky'), 0.05)];
  for (let n = 0; n < SIZE * SIZE; n++) {
    const [x, y] = [n % SIZE, Math.floor(n / SIZE)];
    pose.position.set(x + 0.5, -0.1, y + 0.5);
    pose.updateMatrix();
    tiles.setMatrixAt(n, pose.matrix);
    tiles.setColorAt(n, shades[(x + y) % 2]);
  }
  tiles.receiveShadow = true;
  scene.add(tiles);
  const rim = paint(night.clone().lerp(color('--sky'), 0.35));
  for (const [width, depth, x, z] of [
    [SIZE + 0.5, 0.25, SIZE / 2, -0.125], [SIZE + 0.5, 0.25, SIZE / 2, SIZE + 0.125],
    [0.25, SIZE, -0.125, SIZE / 2], [0.25, SIZE, SIZE + 0.125, SIZE / 2],
  ]) {
    const wall = new Mesh(new BoxGeometry(width, 0.55, depth), rim);
    wall.position.set(x, 0.075, z);
    wall.castShadow = wall.receiveShadow = true;
    scene.add(wall);
  }

  const apple = new Group();
  const fruit = new Mesh(new SphereGeometry(0.33, 24, 16), paint(color('--apple'), { roughness: 0.3 }));
  const stem = new Mesh(new CylinderGeometry(0.025, 0.03, 0.2, 6), paint(color('--ink')));
  const leaf = new Mesh(new SphereGeometry(0.11, 12, 8), paint(0x57c785));
  fruit.scale.y = 0.92;
  stem.position.y = 0.36;
  leaf.position.set(0.11, 0.38, -0.03);
  leaf.scale.set(1, 0.35, 0.55);
  apple.add(fruit, stem, leaf);
  apple.traverse((part) => (part.castShadow = true));
  scene.add(apple);

  const skin = paint(0xffffff, { roughness: 0.4 });
  const body = new InstancedMesh(new SphereGeometry(RADIUS, 16, 12), skin, BEADS);
  body.castShadow = body.receiveShadow = true;
  body.frustumCulled = false;
  scene.add(body);
  const light = new Color(snakeColor);
  const deep = light.clone().lerp(color('--night'), 0.35);
  const shade = new Color();

  const head = new Group(); // points towards +x
  const skull = new Mesh(new SphereGeometry(0.42, 24, 16), paint(light, { roughness: 0.4 }));
  skull.scale.set(1.12, 0.85, 1);
  skull.castShadow = true;
  head.add(skull);
  for (const side of [-1, 1]) {
    const eye = new Mesh(new SphereGeometry(0.135, 16, 12), paint(0xffffff, { roughness: 0.2 }));
    const pupil = new Mesh(new SphereGeometry(0.075, 12, 8), paint(color('--ink'), { roughness: 0.2 }));
    eye.position.set(0.16, 0.26, side * 0.21);
    pupil.position.set(0.22, 0.34, side * 0.22);
    head.add(eye, pupil);
  }
  scene.add(head);
  look(SIZE / 2, SIZE / 2 + 0.05, SIZE + 1.05, TILT);

  // tail is the cell the snake has just left, or null if it grew. food is the apple before the last step.
  // progress goes from 0 to 1 between the last two steps.
  return function draw({ game, tail, food, progress }) {
    // Drawn half a cell late, so that the head knows which way to turn before it reaches a corner.
    const path = tail ? [...game.body, tail] : game.body;
    const start = 1.5 - progress;
    const length = game.body.length - 1.5 - (tail ? 0 : 1 - progress);
    const count = Math.max(2, Math.floor(length / SPACING) + 1);
    const alive = !game.done || game.food === null;
    for (let n = 0; n < count; n++) {
      const share = n / (count - 1);
      const [x, z] = along(path, start + share * length);
      const left = (1 - share) * length; // cells to the tip of the tail
      const scale = 0.35 + 0.65 * Math.min(1, left / 1.6);
      pose.position.set(x, RADIUS * scale, z);
      pose.scale.setScalar(scale);
      pose.updateMatrix();
      body.setMatrixAt(n, pose.matrix);
      shade.copy(light).lerp(deep, share);
      if (!alive) shade.multiplyScalar(0.45);
      body.setColorAt(n, shade);
    }
    body.count = count;
    body.instanceMatrix.needsUpdate = true;
    body.instanceColor.needsUpdate = true;

    const [hx, hz] = along(path, start);
    const [nx, nz] = along(path, start + 0.1);
    head.position.set(hx, 0.4, hz);
    head.rotation.y = -Math.atan2(hz - nz, hx - nx);
    skull.material.color.copy(light).multiplyScalar(alive ? 1 : 0.45);

    // The apple leaves when the mouth gets there, not when the rules say so.
    const shown = tail ? game.food : progress < 0.8 ? food : game.food;
    apple.visible = Boolean(shown);
    if (shown) apple.position.set(shown[0] + 0.5, 0.34, shown[1] + 0.5);
    render(canvas);
  };
}
