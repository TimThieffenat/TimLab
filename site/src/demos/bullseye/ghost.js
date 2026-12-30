// The best run on each course: its time, and where the player was, to run against it. The browser keeps them.
export const EVERY = 4; // steps between two places
const KEY = 'bullseye';
const round = (value) => Math.round(value * 100) / 100;

let kept;
const all = () => {
  try { kept ??= JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { kept ??= {}; } // a browser that keeps nothing: they last as long as the page
  return kept;
};

// The best run of a course: { total, places, lost }, or nothing. lost: what its targets cost, see costs() of report.js.
export const best = (name) => all()[name];

export function save(name, total, places, lost) {
  // Random courses come and go: only the last one is kept.
  if (name.startsWith('random')) for (const old of Object.keys(all())) if (old.startsWith('random')) delete kept[old];
  all()[name] = { total, places, lost };
  try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* same */ }
}

// Called after each step, it writes the run down in `places`.
export function follow(game, places) {
  if (game.done || game.steps % EVERY === 0) places.push([game.x, game.y, game.z, game.yaw, game.s].map(round));
}

// Where the other run was at that time, in steps.
export function placeAt(places, step) {
  const at = Math.min(step / EVERY - 1, places.length - 1); // the first place is that of step EVERY
  const n = Math.max(0, Math.min(Math.floor(at), places.length - 2));
  const [a, b, share] = [places[n], places[n + 1], Math.max(0, at - n)];
  const far = Math.hypot(b[0] - a[0], b[2] - a[2]) > 2; // after a fall
  const [x, y, z] = [0, 1, 2].map((k) => (far ? a[k] : a[k] + (b[k] - a[k]) * share));
  return { x, y, z, s: a[4] + (b[4] - a[4]) * share, yaw: a[3] + Math.atan2(Math.sin(b[3] - a[3]), Math.cos(b[3] - a[3])) * share };
}

// How many seconds ahead of that run the player is, less than zero, or behind.
export function gap(places, game, second) {
  const n = places.findIndex(([, , , , s]) => s >= game.s);
  return (game.steps - ((n < 0 ? places.length : n) + 1) * EVERY) * second;
}
