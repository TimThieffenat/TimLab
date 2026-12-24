// Hoot alone, seen from the front, in a small square canvas with nothing behind it.
//   const hoot = createPortrait(canvas);      null without 3D support
//   hoot.mood = 'talk';                       see owl.js for the others
//   hoot.look = [0.4, -0.1];
// createPortrait(canvas, { head: true }) shows its head alone.
import { createStage, watchVisible } from '../scene.js';
import { createOwl } from './owl.js';

export function createPortrait(canvas, { head = false } = {}) {
  const stage = createStage(2, 512, { daylight: 0.95 });
  if (!stage) return null;
  stage.scene.background = null;
  const owl = createOwl();
  owl.group.position.set(1, head ? -0.84 : -0.52, 1);
  if (head) owl.group.traverse((part) => (part.visible = !part.isMesh));
  if (head) owl.neck.traverse((part) => (part.visible = true));
  stage.scene.add(owl.group);
  stage.look(1, 1, head ? 0.72 : 1.28, 1.42);
  const visible = watchVisible([canvas]);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hoot = { mood: 'idle', look: [0, 0], spin: owl.spin };
  let last = performance.now();
  requestAnimationFrame(function frame(now) {
    if (visible.has(canvas)) {
      owl.update({ elapsed: calm ? 0 : Math.min(50, now - last), mood: hoot.mood, look: hoot.look });
      stage.render(canvas);
    }
    last = now;
    requestAnimationFrame(frame);
  });
  return hoot;
}
