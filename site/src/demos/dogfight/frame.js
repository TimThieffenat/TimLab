// A plane between two steps, for whatever draws: same row of numbers as in game.js, nose and roof kept at length 1.
import { FX, UX } from './game.js';

export function blend(before, after, progress, out = new Float64Array(before.length)) {
  for (let n = 0; n < before.length; n++) out[n] = before[n] + (after[n] - before[n]) * progress;
  for (const at of [FX, UX]) {
    const long = Math.hypot(out[at], out[at + 1], out[at + 2]);
    for (let k = 0; k < 3; k++) out[at + k] /= long;
  }
  return out;
}
