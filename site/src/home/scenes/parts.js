// Small helpers shared by the scenes.
import { Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry } from 'three';
import { drawnTexture } from '../../demos/scene.js';
import { inks } from '../../demos/ink.js';

export { add } from '../../demos/parts.js';

export const paint = (color, options) => new MeshStandardMaterial({ color, roughness: 0.65, ...options });

export const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

// A short text written flat on the ground: a square of this size, and the height of its letters out of 128.
export function sign(text, size, tint, letters = 88) {
  const [font] = inks('--text');
  const map = drawnTexture(128, (ctx) => {
    ctx.font = `700 ${letters}px ${font}`;
    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 70);
  });
  return new Mesh(new PlaneGeometry(size, size).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map, color: tint, transparent: true, depthWrite: false }));
}

export const REST = 8; // steps between the end of a small game (home/games/) and the next one

export const mix = (a, b, share) => a + (b - a) * share;
// 0 before start, 1 after end, smooth in between.
export function ease(value, start, end) {
  const x = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return x * x * (3 - 2 * x);
}
