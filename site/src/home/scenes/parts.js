// Small helpers shared by the scenes.
import { Mesh, MeshStandardMaterial } from 'three';

export const paint = (color, options) => new MeshStandardMaterial({ color, roughness: 0.65, ...options });

export function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export const mix = (a, b, share) => a + (b - a) * share;
// 0 before start, 1 after end, smooth in between.
export function ease(value, start, end) {
  const x = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return x * x * (3 - 2 * x);
}
