// What the view of the blocks (demos/blocks/view.js) needs to draw a chase, between two decisions.
import { BODY, CRATE } from '../blocks/view.js';
import { SIDE } from './game.js';
import { SIDES } from './networks.js';

export const placeOf = ({ blocks }) => ({ blocks, room: [0, 0, SIDE, SIDE, 3] });

// Where everything is now. game.step() changes its world in place, so the decision before has to be copied.
export const snapshot = ({ sliders, boxes, fixed }) => ({
  sliders: sliders.map((s) => [...s]),
  held: sliders.map((s) => s[7] - fixed), // the loose block of each one, below 0 without any
  crates: boxes.slice(fixed).map(([x, y, z]) => [x + CRATE / 2, y, z + CRATE / 2]),
});

const between = (a, b, progress) => a.map((value, n) => value + (b[n] - value) * progress);

export function drawing(before, after, progress) {
  // A block that is put down leaves the hands at once.
  const crates = after.crates.map((at, n) => (Math.hypot(...at.map((value, k) => value - before.crates[n][k])) > BODY ? at : between(before.crates[n], at, progress)));
  return {
    players: after.sliders.map((s, n) => ({ kind: SIDES[n], at: between(before.sliders[n], s, progress).slice(0, 3), way: [s[3], s[5]], holds: s[7] >= 0, block: crates[after.held[n]] })),
    crates: crates.map((at) => ({ at })),
  };
}
