// NeuroTrain: gradient boosting. On the left, the points still wrong are big and a small tree learns to correct them.
// Its correction is then added to the total, on the right.
import { answer, boost, chance } from './algorithms.js';
import { balls, closing, createGround, groups, stand } from './field.js';
import { crescents } from './learner.js';
import { ease, mix } from './parts.js';

const ROUNDS = 10;
const TURN = 1.3; // seconds for one tree
const LOOP = 1 + ROUNDS * TURN + 3;
const RATE = 2.2; // how much of each correction is kept

export const still = 1 + 5 * TURN + 0.7;
export const size = 32;
export const light = {};

export function create({ scene, look }) {
  stand(scene);
  look(size / 2, size / 2 + 0.2, 39.5, 0.6);
  const points = crescents(90);
  const { trees, errors } = boost(points.map(({ at }) => at), points.map(({ group }) => group), ROUNDS, 2, RATE);
  const left = createGround(scene, { x: 6.6, z: 16, cols: 13, rows: 13 });
  const right = createGround(scene, { x: 24, z: 16, cols: 17, rows: 17 });
  const [wrong, dots] = [balls(scene, points.length, 0.5), balls(scene, points.length, 0.3)];
  const corrections = left.spots.map((spot) => trees.map((nodes) => answer(nodes, spot)));
  // The total of each block after 0, 1, 2... trees.
  const totals = right.spots.map((spot) => trees.reduce((sums, nodes) => [...sums, sums.at(-1) + RATE * answer(nodes, spot)], [0]));

  return (seconds) => {
    const t = seconds % LOOP;
    const open = closing(t, LOOP);
    const round = Math.min(ROUNDS - 1, Math.max(0, Math.floor((t - 1) / TURN)));
    const since = t - 1 - round * TURN;
    const learned = ease(since, 0, 0.4) * (1 - ease(since, TURN - 0.3, TURN));
    const added = ease(since, 0.5, 0.9);
    left.draw((n) => 0.4 + 0.6 * learned * corrections[n][round]);
    right.draw((n) => mix(0.5, chance(mix(totals[n][round], totals[n][round + 1], added)), open));
    points.forEach(({ at, group }, n) => {
      const error = mix(0.5, mix(Math.abs(errors[round][n]), Math.abs(errors[round + 1][n]), added), open);
      const [x, z] = left.place(at);
      wrong.put(n, x, left.top(at) + 0.2, z, 0.2 + error, groups[group]);
      const [x2, z2] = right.place(at);
      dots.put(n, x2, right.top(at) + 0.25, z2, 1, groups[group]);
    });
    wrong.done();
    dots.done();
  };
}
