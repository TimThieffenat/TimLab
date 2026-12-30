// Small helpers shared by the scenes.
import { MeshStandardMaterial } from 'three';

export { add } from '../../demos/parts.js';

export const paint = (color, options) => new MeshStandardMaterial({ color, roughness: 0.65, ...options });

export const mix = (a, b, share) => a + (b - a) * share;
// 0 before start, 1 after end, smooth in between.
export function ease(value, start, end) {
  const x = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return x * x * (3 - 2 * x);
}
