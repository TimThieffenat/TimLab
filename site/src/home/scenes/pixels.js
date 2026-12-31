// The top of the home page: a floor of metal cubes that goes past every edge of the screen. Cubes rise to draw
// the pictures of pictures.js one after another, and under the pointer.
import { BoxGeometry, Color, InstancedMesh, Object3D, Plane, Raycaster, Vector2, Vector3 } from 'three';
import pongAI from '../../data/pong/00150.json';
import snakeAI from '../../data/snake/00200.json';
import { color } from '../../demos/scene.js';
import { t } from '../../translate.js';
import { ease, mix, paint } from './parts.js';
import { COLUMNS, filter, groups, pong, ROWS, snake, timLab } from './pictures.js';

const PICTURES = [timLab, () => snake(snakeAI.model), groups, () => pong(pongAI.model), filter];
const CUBE = 0.5; // side of a cube, in tiles of the stage
const TILT = 0.62;
const FLOOR = 0.35; // height of a cube at rest
const HILL = { reach: 6, high: 3.6 }; // what rises under the pointer, in cubes

export const still = 3;
export const size = 28;
export const light = { daylight: 0.8 };

export function create({ scene, camera, look }) {
  scene.background = color('--ink');
  const canvas = document.querySelector('[data-scene="pixels"]');
  const caption = document.querySelector('[data-picture]');
  const shape = new BoxGeometry(0.88, 1, 0.88).translate(0, 0.5, 0);
  const material = paint(0xffffff, { roughness: 0.5, metalness: 0.35 });
  const rest = color('--ink').lerp(color('--night'), 0.3);
  const kinds = {
    '+': { high: 1, tone: color('--green').lerp(color('--night'), 0.35) },
    '*': { high: 1.9, tone: color('--green').lerp(color('--night'), 0.1) },
    '#': { high: 1.9, tone: color('--sun') },
    o: { high: 1.9, tone: color('--mist').multiplyScalar(0.75) },
  };
  const raised = kinds['+'].tone.clone().multiplyScalar(0.62); // the hill under the pointer: dark enough to read the text over it
  const ray = new Raycaster();
  const ground = new Plane(new Vector3(0, 1, 0), 0);

  // The cubes, and for each one its height and color, now and wanted.
  let cubes, columns, left, top, heights, goals, near, tones, wanted, aspect;

  // Covers what the camera sees, whatever the shape of the screen. The picture is beside the text, or under it.
  function arrange() {
    aspect = canvas.clientWidth / canvas.clientHeight || 2;
    const wide = aspect > 1;
    const width = wide ? Math.max(28, 13.5 * aspect) : 15.5;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    look(size / 2, size / 2, width, TILT);
    camera.updateMatrixWorld();
    const middle = [size / 2 + (wide ? 0.2 * width : 0), size / 2 + (wide ? 0.6 : (0.2 * width) / aspect)];
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => {
      ray.setFromCamera(new Vector2(x, y), camera);
      return ray.ray.intersectPlane(ground, new Vector3());
    });
    const range = (axis, center, half) => {
      const all = corners.map((corner) => (corner[axis] - center) / CUBE + half);
      return [Math.floor(Math.min(...all)) - 1, Math.ceil(Math.max(...all)) + 3];
    };
    let right, bottom;
    [left, right] = range('x', middle[0], COLUMNS / 2);
    [top, bottom] = range('z', middle[1], ROWS / 2);
    columns = right - left;
    if (cubes) scene.remove(cubes.dispose());
    cubes = new InstancedMesh(shape, material, columns * (bottom - top));
    cubes.castShadow = cubes.receiveShadow = true;
    cubes.frustumCulled = false;
    cubes.scale.setScalar(CUBE);
    cubes.position.set(middle[0] - (COLUMNS / 2) * CUBE, 0, middle[1] - (ROWS / 2) * CUBE);
    scene.add(cubes);
    [heights, goals] = [0, 0].map(() => new Float32Array(cubes.count).fill(FLOOR));
    near = new Float32Array(cubes.count); // how much each cube follows the pointer
    [tones, wanted] = [0, 0].map(() => Array.from({ length: cubes.count }, () => rest.clone()));
  }

  const pointer = new Vector3(-999, 0, -999); // in cubes
  addEventListener('pointermove', ({ clientX, clientY }) => {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((clientX - box.x) / box.width) * 2 - 1, 1 - ((clientY - box.y) / box.height) * 2), camera);
    if (clientY < box.bottom && ray.ray.intersectPlane(ground, pointer)) pointer.sub(cubes.position).divideScalar(CUBE);
    else pointer.setScalar(-999);
  });
  document.documentElement.addEventListener('pointerleave', () => pointer.setScalar(-999));

  const pose = new Object3D();
  const tone = new Color();
  let turn = 0;
  let picture = PICTURES[0]();
  let since = 0;
  return (seconds, elapsed) => {
    if (Math.abs(canvas.clientWidth / canvas.clientHeight - aspect) > 0.01 || !cubes) arrange();
    since += elapsed;
    if (since > picture.seconds) {
      picture = PICTURES[++turn % PICTURES.length]();
      since = 0;
    }
    if (caption && caption.textContent !== t(picture.name)) caption.textContent = t(picture.name);
    // The change crosses the picture from the top left: until it comes, a cube keeps what it had.
    const reached = (x, y) => since > (x + y) * 0.022;
    if (since > 1) picture.step(elapsed);
    for (let n = 0; n < cubes.count; n++) {
      if (!reached((n % columns) + left, Math.floor(n / columns) + top)) continue;
      goals[n] = FLOOR;
      wanted[n].copy(rest);
    }
    picture.draw((x, y, kind, share = 1) => {
      const n = (y - top) * columns + x - left;
      if (x < left || x >= left + columns || !wanted[n] || !reached(x, y)) return;
      goals[n] = mix(FLOOR, kinds[kind].high, share);
      wanted[n].copy(rest).lerp(kinds[kind].tone, Math.min(1, share * 1.4));
    });
    const follow = Math.min(1, elapsed * 14);
    for (let n = 0; n < cubes.count; n++) {
      const [x, y] = [(n % columns) + left, Math.floor(n / columns) + top];
      const goal = Math.max(0, 1 - Math.hypot(x + 0.5 - pointer.x, y + 0.5 - pointer.z) / HILL.reach);
      near[n] += (goal - near[n]) * Math.min(1, elapsed * (goal > near[n] ? 12 : 2)); // up at once, down slowly: the pointer leaves a trail
      const hill = near[n] * near[n] * (3 - 2 * near[n]);
      heights[n] += (goals[n] - heights[n]) * follow;
      tones[n].lerp(wanted[n], follow);
      const wave = 0.7 * Math.sin(Math.PI * ease(since - (x + y) * 0.022, 0, 0.6)) + 0.1 * Math.sin(x * 0.55 + y * 0.35 - seconds * 1.6);
      pose.position.set(x + 0.5, 0, y + 0.5);
      pose.scale.y = Math.max(0.1, heights[n] + wave + HILL.high * hill);
      pose.updateMatrix();
      cubes.setMatrixAt(n, pose.matrix);
      cubes.setColorAt(n, tone.copy(tones[n]).lerp(raised, hill));
    }
    cubes.instanceMatrix.needsUpdate = cubes.instanceColor.needsUpdate = true;
  };
}
