// What the scenes of the NeuroTrain page share: points on a ground made of blocks, and links between things.
// Points go from -1 to 1 from top to bottom, and further sideways when the ground is wider than high.
import { BoxGeometry, Color, InstancedMesh, Mesh, Object3D, PlaneGeometry, ShadowMaterial, SphereGeometry } from 'three';
import { color } from '../../demos/scene.js';
import { add, ease, paint } from './parts.js';

export const [low, high] = [color('--night'), color('--green')];
export const groups = [color('--sky'), color('--sun')]; // the color of the points of each group
export const waiting = color('--steel').lerp(color('--ink'), 0.35); // points without a group

const pose = new Object3D();
const shade = new Color();

// Puts the scene on the page itself, without a frame: the page shows through and only receives the shadows.
// A tray, [x, z, width, depth], gives a dark base to what would be hard to see on the light page.
export function stand(scene, tray) {
  scene.background = null;
  const floor = new Mesh(new PlaneGeometry(90, 90), new ShadowMaterial({ opacity: 0.3 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = tray ? -0.5 : 0;
  floor.receiveShadow = true;
  scene.add(floor);
  if (!tray) return;
  const [x, z, width, depth] = tray;
  add(scene, new BoxGeometry(width, 0.5, depth), paint(color('--ink')), x, -0.26, z);
}

// Many copies of a shape. put(n, x, y, z, scale, color) places one, done() shows the changes.
export function copies(scene, geometry, count, options) {
  const mesh = new InstancedMesh(geometry, paint(0xffffff, options), count);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    put(n, x, y, z, scale, tint) {
      pose.position.set(x, y, z);
      if (Array.isArray(scale)) pose.scale.set(...scale);
      else pose.scale.setScalar(scale);
      pose.updateMatrix();
      mesh.setMatrixAt(n, pose.matrix);
      mesh.setColorAt(n, tint);
    },
    done() {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
  };
}

export const balls = (scene, count, radius) => copies(scene, new SphereGeometry(radius, 16, 12), count, { roughness: 0.3 });

// A ground centered on (x, z). draw(value) raises each block by value(n), from 0 to 1, and tints it from dark to green.
export function createGround(scene, { x, z, cols, rows, tile = 1, rise = 3 }) {
  const blocks = copies(scene, new BoxGeometry(0.94, 1, 0.94), cols * rows, { roughness: 0.8 });
  // Keeps the page from showing between the blocks.
  add(scene, new BoxGeometry((cols - 0.1) * tile, 0.2, (rows - 0.1) * tile), paint(color('--ink')), x, 0.12, z);
  const unit = (rows * tile) / 2;
  const heights = new Float32Array(cols * rows);
  const spots = Array.from({ length: cols * rows }, (_, n) => [
    ((n % cols) + 0.5 - cols / 2) * tile / unit,
    (Math.floor(n / cols) + 0.5 - rows / 2) * tile / unit,
  ]);
  const place = ([px, py]) => [x + px * unit, z + py * unit];
  const limit = (n, count) => Math.min(count - 1, Math.max(0, Math.floor(n)));
  return {
    spots, // the point at the middle of each block
    unit,
    place,
    // Height of the ground under a point.
    top: ([px, py]) => heights[limit((py * unit) / tile + rows / 2, rows) * cols + limit((px * unit) / tile + cols / 2, cols)],
    draw(value, tint = (n) => shade.copy(low).lerp(high, value(n))) {
      spots.forEach((spot, n) => {
        const [cx, cz] = place(spot);
        heights[n] = 0.3 + Math.max(0, value(n)) * rise * tile;
        blocks.put(n, cx, heights[n] / 2, cz, [tile, heights[n], tile], tint(n));
      });
      blocks.done();
    },
  };
}

// A bar from a to b, each [x, y, z]. grow(share) draws only its beginning.
export function link(scene, a, b, material, thick = 0.14) {
  const mesh = add(scene, new BoxGeometry(1, thick, thick), material);
  const way = b.map((v, i) => v - a[i]);
  const length = Math.hypot(...way);
  mesh.rotation.y = -Math.atan2(way[2], way[0]);
  mesh.grow = (share) => {
    mesh.visible = share > 0.01;
    mesh.scale.x = Math.max(0.01, length * share);
    mesh.position.set(...a.map((v, i) => v + (way[i] * share) / 2));
  };
  return mesh;
}

// Rises to 1 around `at`, then goes back to 0.
export const pulse = (t, at, length = 0.6) => ease(t, at, at + length * 0.3) * (1 - ease(t, at + length * 0.3, at + length));
// 1 during a loop, back to 0 at its very end, so that it starts again without a jump.
export const closing = (t, loop) => 1 - ease(t, loop - 0.8, loop - 0.1);
