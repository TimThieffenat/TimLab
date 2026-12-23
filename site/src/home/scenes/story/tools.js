// What the drawings under the games share. They lie on a dark tray, seen almost from above, 32 tiles wide.
import { BoxGeometry } from 'three';
import { stand } from '../field.js';
import { add, paint } from '../parts.js';

export const size = 32;
export const light = {};
export const middle = size / 2;

export function tray({ scene, look }, width = 34) {
  stand(scene, [middle, middle, width, 20]);
  look(middle, middle, width === 21 ? 28 : 38, 0.4); // a square tray has a frame of its own (squares, in home/stories.ts)
}

// A bar that can go from any point to any other. set(x, z, x, z), share draws only its beginning.
export function rod(scene, tint, thick = 0.2, height = 0.7) {
  const mesh = add(scene, new BoxGeometry(1, thick, thick), paint(tint));
  return (ax, az, bx, bz, share = 1) => {
    const [dx, dz] = [(bx - ax) * share, (bz - az) * share];
    const length = Math.hypot(dx, dz);
    mesh.visible = length > 0.05;
    mesh.scale.x = Math.max(0.01, length);
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.position.set(ax + dx / 2, height, az + dz / 2);
  };
}

// Calls step() at the pace of a game, whatever the pace of the screen.
export function clock(stepMs, step) {
  let late = 0;
  return (elapsed) => {
    for (late += Math.min(elapsed, 0.2) * 1000; late >= stepMs; late -= stepMs) step();
    return late / stepMs;
  };
}
