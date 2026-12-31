// The tools that the drawings share to build their objects: shapes, pieces, and crowds of the same piece.
import { BoxGeometry, DynamicDrawUsage, InstancedMesh, Mesh, Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { haloTexture } from './scene.js';

// From one point, or one color, to another: share goes from 0 to 1.
export const blend = (a, b, share) => a.map((value, n) => value + (b[n] - value) * share);

// From 0, when value is before the first limit, to 1, after the second one, without a sharp turn.
export function smooth(from, to, value) {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
}

export const box = (wide, high, deep, x = 0, y = 0, z = 0) => new BoxGeometry(wide, high, deep).translate(x, y, z);

// Many shapes as a single one: the fewer there are, the quicker they are drawn.
export const merged = (shapes) => mergeGeometries(shapes.map((shape) => (shape.index ? shape.toNonIndexed() : shape)));

export function solid(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function add(parent, ...piece) {
  const mesh = solid(...piece);
  parent.add(mesh);
  return mesh;
}

function copies(parent, geometry, material, count, shadow) {
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

// The same thing in many places, for good. A spot is { x, y, z, size, turn, shade }.
export function plant(parent, geometry, material, spots, { shadow = false } = {}) {
  const mesh = copies(parent, geometry, material, spots.length, shadow);
  const pose = new Object3D();
  spots.forEach(({ x, y = 0, z, size = 1, turn = 0, shade }, n) => {
    pose.position.set(x, y, z);
    pose.scale.setScalar(size);
    pose.rotation.y = turn;
    pose.updateMatrix();
    mesh.setMatrixAt(n, pose.matrix);
    if (shade) mesh.setColorAt(n, shade);
  });
  return mesh;
}

// For woods: the nearest trees are drawn first, and the graphics card skips what they hide. The picture stays the same.
export function nearestFirst(mesh) {
  const [places, shades] = [mesh.instanceMatrix, mesh.instanceColor];
  const [poses, tints] = [places.array.slice(), shades.array.slice()];
  const order = Array.from({ length: mesh.count }, (_, n) => n);
  const away = new Float32Array(mesh.count);
  let [x, z] = [Infinity, Infinity];
  mesh.onBeforeRender = (renderer, scene, { matrixWorld: { elements } }) => {
    if (Math.abs(elements[12] - x) + Math.abs(elements[14] - z) < 2) return; // the order hardly changes in two meters
    [x, z] = [elements[12], elements[14]];
    for (let n = 0; n < away.length; n++) away[n] = (poses[16 * n + 12] - x) ** 2 + (poses[16 * n + 14] - z) ** 2;
    order.sort((a, b) => away[a] - away[b]).forEach((from, to) => {
      for (let k = 0; k < 16; k++) places.array[16 * to + k] = poses[16 * from + k];
      for (let k = 0; k < 3; k++) shades.array[3 * to + k] = tints[3 * from + k];
    });
    places.needsUpdate = shades.needsUpdate = true;
  };
  return mesh;
}

// The same thing many times, placed again at each picture. With a tint, each one has its own color.
export function crowd(parent, geometry, material, count, { shadow = false, tint } = {}) {
  const mesh = copies(parent, geometry, material, count, shadow);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  if (!tint) return mesh;
  for (let n = 0; n < count; n++) mesh.setColorAt(n, tint); // colors must exist before the first picture
  mesh.instanceColor.setUsage(DynamicDrawUsage);
  return mesh;
}

// Takes a group away for good. maps: false keeps its pictures, for the next one.
export function discard(group, { maps = true } = {}) {
  group.removeFromParent();
  group.traverse((part) => {
    part.geometry?.dispose();
    if (maps && part.material?.map !== haloTexture()) part.material?.map?.dispose();
    part.material?.dispose();
    if (part.isInstancedMesh) part.dispose();
  });
}
