// Draws Racer in 3D. The rules are in game.js: nothing here changes them.
import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry,
} from 'three';
import { color, createStage } from '../scene.js';
import { ROAD, SIZE } from './game.js';

const MARKS = 500; // tyre marks kept on the road
const TILT = 0.42;
const CLOSE = 5.2; // tiles seen while driving

const paint = (value, options) => new MeshStandardMaterial({ color: value, roughness: 0.75, ...options });

// The middle of the road, as points with the direction of travel.
function middleLine(track) {
  const points = [];
  track.tiles.forEach(([tx, ty], i) => {
    const [ax, ay] = track.entries[i];
    const [bx, by] = track.exits[i];
    const bend = track.bend(i);
    const parts = bend ? 12 : 4;
    for (let k = i === 0 ? 0 : 1; k <= parts; k++) {
      const t = k / parts;
      if (!bend) {
        points.push({ x: tx + 0.5 + ax * (t - 0.5), z: ty + 0.5 + ay * (t - 0.5), dx: ax, dz: ay, bend, i, k });
        continue;
      }
      const sin = Math.sin((t * Math.PI) / 2);
      const cos = Math.cos((t * Math.PI) / 2);
      points.push({
        x: tx + 0.5 + (bx - ax) / 2 + (ax * sin - bx * cos) / 2,
        z: ty + 0.5 + (by - ay) / 2 + (ay * sin - by * cos) / 2,
        dx: ax * cos + bx * sin,
        dz: ay * cos + by * sin,
        bend, i, k,
      });
    }
  });
  return points;
}

// A flat band along the road, from `left` to `right` of its middle. pick returns its color, or null for a gap.
function band(points, left, right, height, pick) {
  const positions = [];
  const colors = [];
  for (let n = 1; n < points.length; n++) {
    const shade = pick(points[n]);
    if (!shade) continue;
    const corner = (p, side) => [p.x - p.dz * side, height, p.z + p.dx * side];
    const [a, b] = [points[n - 1], points[n]];
    positions.push(
      ...corner(a, left), ...corner(b, left), ...corner(b, right),
      ...corner(a, left), ...corner(b, right), ...corner(a, right),
    );
    for (let v = 0; v < 6; v++) colors.push(shade.r, shade.g, shade.b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: DoubleSide }));
  mesh.receiveShadow = true;
  return mesh;
}

function box(width, height, depth, material, x, y, z) {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

// Points towards +x.
function buildCar() {
  const car = new Group();
  const body = paint(color('--sun'), { roughness: 0.35 });
  const dark = paint(color('--ink'), { roughness: 0.3 });
  const light = new MeshBasicMaterial({ color: 0xffffff });
  const red = new MeshBasicMaterial({ color: 0xff3b3b }); // brake lights are red whatever the style
  car.add(
    box(0.4, 0.06, 0.19, body, 0, 0.08, 0),
    box(0.13, 0.03, 0.17, body, 0.12, 0.12, 0),
    box(0.17, 0.07, 0.15, dark, -0.04, 0.14, 0),
    box(0.13, 0.02, 0.13, body, -0.05, 0.18, 0),
    box(0.04, 0.02, 0.22, dark, -0.19, 0.17, 0),
    box(0.02, 0.06, 0.02, dark, -0.18, 0.13, 0.06),
    box(0.02, 0.06, 0.02, dark, -0.18, 0.13, -0.06),
    box(0.02, 0.025, 0.045, light, 0.2, 0.085, 0.06),
    box(0.02, 0.025, 0.045, light, 0.2, 0.085, -0.06),
  );
  const brakes = [0.06, -0.06].map((z) => box(0.02, 0.025, 0.05, red, -0.2, 0.09, z));
  car.add(...brakes);
  const tyre = new CylinderGeometry(0.05, 0.05, 0.05, 16).rotateX(Math.PI / 2);
  const wheels = [[0.12, 0.1], [0.12, -0.1], [-0.12, 0.1], [-0.12, -0.1]].map(([x, z]) => {
    const wheel = new Mesh(tyre, dark);
    wheel.position.set(x, 0.05, z);
    wheel.castShadow = true;
    car.add(wheel);
    return wheel;
  });
  return { car, front: wheels.slice(0, 2), brakes, body };
}

// null without 3D support.
export function createRacerView(canvas) {
  const stage = createStage(SIZE, 2048);
  if (!stage) return null;
  const { scene, look, render } = stage;

  const ground = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), paint(color('--night').lerp(color('--sky'), 0.04), { roughness: 1 }));
  ground.position.set(SIZE / 2, 0, SIZE / 2);
  ground.receiveShadow = true;
  scene.add(ground);

  const { car, front, brakes, body } = buildCar();
  scene.add(car);
  const paintwork = body.color.clone();

  const marks = new InstancedMesh(
    new PlaneGeometry(0.16, 0.035).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0x05030f, transparent: true, opacity: 0.45, depthWrite: false }),
    MARKS,
  );
  marks.frustumCulled = false;
  scene.add(marks);
  const pose = new Object3D();
  let marked = 0;

  let scenery = new Group();
  function setTrack(track) {
    scenery.traverse((part) => {
      part.geometry?.dispose();
      part.material?.dispose();
      if (part.isInstancedMesh) part.dispose();
    });
    scene.remove(scenery);
    scenery = new Group();
    scene.add(scenery);

    const line = middleLine(track);
    const white = color('--mist');
    const asphalt = color('--ink').lerp(new Color(0x000000), 0.15);
    const kerb = [color('--sun'), color('--steel')];
    scenery.add(band(line, -ROAD, ROAD, 0.012, () => asphalt));
    for (const side of [-1, 1]) {
      scenery.add(
        band(line, side * (ROAD - 0.03), side * ROAD, 0.016, () => white),
        band(line, side * ROAD, side * (ROAD + 0.09), 0.02, (p) => (p.bend ? kerb[Math.floor((p.k - 1) / 2) % 2] : null)),
      );
    }
    scenery.add(band(line, -0.012, 0.012, 0.016, (p) => (p.k % 4 === 1 ? color('--sky') : null)));

    // The run ends when the car enters the last tile: a checkered line under an arch.
    const [fx, fy] = track.tiles.at(-1);
    const [dx, dy] = track.exits.at(-1);
    const finish = new Group();
    const squares = 8;
    const square = (2 * ROAD) / squares;
    for (let row = 0; row < 2; row++) {
      for (let n = 0; n < squares; n++) {
        const tile = new Mesh(new PlaneGeometry(square, square).rotateX(-Math.PI / 2), paint((row + n) % 2 ? white : color('--ink')));
        tile.position.set(row * square, 0.024, -ROAD + (n + 0.5) * square);
        tile.receiveShadow = true;
        finish.add(tile);
      }
    }
    const post = paint(white);
    finish.add(
      box(0.05, 0.55, 0.05, post, 0, 0.275, ROAD + 0.06),
      box(0.05, 0.55, 0.05, post, 0, 0.275, -ROAD - 0.06),
      box(0.05, 0.14, 2 * ROAD + 0.17, paint(color('--sun')), 0, 0.55, 0),
    );
    finish.position.set(fx + 0.5 - dx / 2, 0, fy + 0.5 - dy / 2);
    finish.rotation.y = -Math.atan2(dy, dx);
    scenery.add(finish);

    // Trees everywhere but on the track, and around the field so the camera never sees its edge.
    const spots = [];
    for (let x = -5; x < SIZE + 5; x++) {
      for (let y = -5; y < SIZE + 5; y++) {
        if (track.at(x + 0.5, y + 0.5) !== undefined) continue;
        const count = Math.floor(Math.random() * 4);
        for (let n = 0; n < count; n++) spots.push([x + 0.15 + Math.random() * 0.7, y + 0.15 + Math.random() * 0.7, 0.6 + Math.random() * 0.7]);
      }
    }
    const crowns = new InstancedMesh(new ConeGeometry(0.17, 0.42, 7), paint(0xffffff, { flatShading: true }), spots.length);
    const trunks = new InstancedMesh(new CylinderGeometry(0.025, 0.03, 0.12, 6), paint(color('--ink')), spots.length);
    const [from, to] = [0.15, 0.5].map((share) => color('--night').lerp(color('--green'), share));
    spots.forEach(([x, z, scale], n) => {
      pose.rotation.set(0, Math.random() * 6, 0);
      pose.scale.setScalar(scale);
      pose.position.set(x, 0.32 * scale, z);
      pose.updateMatrix();
      crowns.setMatrixAt(n, pose.matrix);
      crowns.setColorAt(n, from.clone().lerp(to, Math.random()));
      pose.position.y = 0.06 * scale;
      pose.updateMatrix();
      trunks.setMatrixAt(n, pose.matrix);
    });
    crowns.castShadow = crowns.receiveShadow = trunks.castShadow = true;
    scenery.add(crowns, trunks);
    clearMarks();
  }

  function clearMarks() {
    marked = 0;
    marks.count = 0;
  }

  // Leaves two tyre marks behind a car that slides. Call it once per step.
  function mark(game) {
    if (Math.abs(game.slide) < 0.007) return;
    const [hx, hy] = game.heading;
    for (const side of [-0.1, 0.1]) {
      pose.position.set(game.x - hx * 0.12 - hy * side, 0.026, game.y - hy * 0.12 + hx * side);
      pose.rotation.set(0, -Math.atan2(hy * game.speed + hx * game.slide, hx * game.speed - hy * game.slide), 0);
      pose.scale.setScalar(1);
      pose.updateMatrix();
      marks.setMatrixAt(marked++ % MARKS, pose.matrix);
    }
    marks.count = Math.min(marked, MARKS);
    marks.instanceMatrix.needsUpdate = true;
  }

  const eye = { x: SIZE / 2, z: SIZE / 2, width: SIZE + 0.6 };
  let steering = 0;

  // before and game are the last two steps, progress goes from 0 to 1 between them, elapsed is in ms.
  function draw({ before, game, progress, action, close, elapsed }) {
    const between = (a, b) => a + (b - a) * progress;
    const x = between(before.x, game.x);
    const z = between(before.y, game.y);
    const hx = between(before.heading[0], game.heading[0]);
    const hy = between(before.heading[1], game.heading[1]);
    const ease = (rate) => 1 - Math.exp(-elapsed / rate);

    steering += ([0, 0.5, -0.5][action % 3] - steering) * ease(60);
    car.position.set(x, 0.015, z);
    car.rotation.set(-steering * game.speed * 1.2, -Math.atan2(hy, hx), 0);
    for (const wheel of front) wheel.rotation.y = steering;
    for (const lamp of brakes) lamp.visible = action > 2;
    const crashed = game.done && !game.finished;
    body.color.copy(paintwork).multiplyScalar(crashed ? 0.35 : 1);

    // Close to the car and a little ahead of it while driving, over the whole track otherwise.
    const wanted = close
      ? { x: x + hx * 0.9, z: z + hy * 0.9, width: CLOSE }
      : { x: SIZE / 2, z: SIZE / 2, width: SIZE + 0.6 };
    for (const key in eye) eye[key] += (wanted[key] - eye[key]) * ease(close ? 260 : 500);
    look(eye.x, eye.z, eye.width, TILT);
    render(canvas);
  }

  return { setTrack, clearMarks, mark, draw };
}
