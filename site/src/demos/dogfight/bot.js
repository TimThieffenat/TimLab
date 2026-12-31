// A scripted pilot: it turns toward its rival, shoots when it is in the sight, and pulls up before the ground.
// The networks first learn against it. Not an exact copy of anything: Python has its own in workshop/games/dogfight.py.
import { CEILING, CRUISE, FX, FY, FZ, UX, UY, UZ, VX, VY, VZ, X, Y, Z, ZONE, aimed, groundOf } from './game.js';

const clamp = (value) => Math.min(1, Math.max(-1, value));

export function pilot(heights, p, other) {
  const rx = p[FY] * p[UZ] - p[FZ] * p[UY];
  const ry = p[FZ] * p[UX] - p[FX] * p[UZ];
  const rz = p[FX] * p[UY] - p[FY] * p[UX];
  let [dx, dy, dz] = [other[X] - p[X], other[Y] - p[Y], other[Z] - p[Z]];
  const low = [2, 4, 6].some((s) => p[Y] + p[VY] * s - groundOf(heights, p[X] + p[VX] * s, p[Z] + p[VZ] * s) < 150);
  const far = Math.max(Math.abs(p[X]), Math.abs(p[Z])) > ZONE - 500;
  if (far) [dx, dy, dz] = [-p[X], 0, -p[Z]];
  if (low || p[Y] > CEILING - 300) [dx, dy, dz] = [p[FX], low ? 1 : -1, p[FZ]];
  const long = Math.hypot(dx, dy, dz);
  const ahead = (dx * p[FX] + dy * p[FY] + dz * p[FZ]) / long;
  const right = (dx * rx + dy * ry + dz * rz) / long;
  const above = (dx * p[UX] + dy * p[UY] + dz * p[UZ]) / long;
  // Roll until the target is above the roof, then pull.
  const roll = above > 0 || Math.abs(right) > 0.2 ? 4 * right : 0;
  const pitch = ahead < 0 ? 1 : clamp(5 * above);
  const speed = Math.hypot(p[VX], p[VY], p[VZ]);
  return [pitch, clamp(roll), clamp(2 * right), speed < 1.3 * CRUISE ? 1 : 0, aimed(p, other) ? 1 : -1];
}
