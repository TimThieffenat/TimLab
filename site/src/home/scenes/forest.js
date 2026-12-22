// NeuroTrain: a random forest. Nine trees, each trained on its own random draw of the points, are averaged on the right.
import { answer, growForest } from './algorithms.js';
import { balls, closing, createGround, groups, pulse, stand } from './field.js';
import { crescents } from './learner.js';
import { ease } from './parts.js';

const TREES = 9;
const TURN = 0.9; // seconds between two trees
const LOOP = 1 + TREES * TURN + 3.5;

export const still = LOOP - 2;
export const size = 32;
export const light = {};

export function create({ scene, look }) {
  stand(scene);
  look(size / 2, size / 2 + 0.2, 40, 0.6);
  const points = crescents(80);
  const forest = growForest(points.map(({ at }) => at), points.map(({ group }) => group), TREES, 4).map(({ drawn, nodes }, n) => {
    const ground = createGround(scene, { x: 2.2 + (n % 3) * 5.7, z: 10.1 + Math.floor(n / 3) * 5.9, cols: 9, rows: 9, tile: 0.56, rise: 3 });
    const mine = [...new Set(drawn)].map((i) => points[i]);
    return { nodes, ground, mine, dots: balls(scene, mine.length, 0.15), answers: ground.spots.map((spot) => answer(nodes, spot)) };
  });
  const total = createGround(scene, { x: 25, z: 16, cols: 17, rows: 17, tile: 0.94 });
  const dots = balls(scene, points.length, 0.28);
  const votes = total.spots.map((spot) => forest.map(({ nodes }) => answer(nodes, spot)));

  return (seconds) => {
    const t = seconds % LOOP;
    const open = closing(t, LOOP);
    const grown = forest.map((_, n) => open * ease(t, 0.7 + n * TURN, 1.2 + n * TURN));
    const heard = forest.map((_, n) => open * ease(t, 1.1 + n * TURN, 1.6 + n * TURN));
    forest.forEach(({ ground, mine, dots: small, answers }, n) => {
      const jump = 0.25 * pulse(t, 1 + n * TURN, 0.8);
      ground.draw((k) => jump + 0.5 + (answers[k] - 0.5) * grown[n]);
      mine.forEach(({ at, group }, k) => {
        const [x, z] = ground.place(at);
        small.put(k, x, ground.top(at) + 0.1, z, 0.35 + 0.65 * grown[n], groups[group]);
      });
      small.done();
    });
    // The average of the trees heard so far.
    const count = heard.reduce((a, b) => a + b);
    total.draw((k) => 0.5 + votes[k].reduce((sum, vote, n) => sum + (vote - 0.5) * heard[n], 0) / Math.max(1, count));
    points.forEach(({ at, group }, n) => {
      const [x, z] = total.place(at);
      dots.put(n, x, total.top(at) + 0.22, z, 1, groups[group]);
    });
    dots.done();
  };
}
