import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, attend, boost, breed, chance, convolve, DEEPEST, descend, drift, growForest, growTree, kMeans, LAND, mainAxis, neighbors, OPTIMIZERS, pool, remember, spreadGroups, roam, WALKERS } from '../src/home/scenes/algorithms.js';
import { crescents } from '../src/home/scenes/learner.js';

const sample = crescents(110);
const points = sample.map(({ at }) => at);
const targets = sample.map(({ group }) => group);
const share = (guess) => points.filter((point, i) => guess(point) > 0.5 === Boolean(targets[i])).length / points.length;

test('a tree cuts where it should, and gets better with depth', () => {
  const [root] = growTree([[-0.5], [-0.2], [0.3], [0.6]], [0, 0, 1, 1], 1);
  assert.equal(root.at, -0.2);
  assert.deepEqual([root.left.value, root.right.value], [0, 1]);
  assert.deepEqual([root.left.high, root.right.low], [[-0.2], [-0.2]]);
  assert.equal(growTree([[1], [1]], [0, 1], 3).length, 1); // nothing to cut
  const deep = growTree(points, targets, 12);
  assert.equal(share((point) => answer(deep, point)), 1);
});

test('the forest and boosting separate the two groups', () => {
  const forest = growForest(points, targets, 9, 4);
  assert.notDeepEqual(forest[0].drawn, forest[1].drawn);
  assert.ok(share((point) => forest.reduce((sum, { nodes }) => sum + answer(nodes, point), 0) / 9) > 0.9);
  const { trees, errors } = boost(points, targets, 10, 2, 2.2);
  assert.ok(share((point) => chance(trees.reduce((sum, nodes) => sum + 2.2 * answer(nodes, point), 0))) > 0.9);
  const size = (list) => list.reduce((sum, e) => sum + Math.abs(e), 0);
  assert.ok(size(errors.at(-1)) < size(errors[0]) / 2);
});

test('neighbors come nearest first', () => {
  assert.deepEqual(neighbors([[3, 0], [1, 0], [0, 2]], [0, 0], 2).map(({ index }) => index), [1, 2]);
});

test('k-means finds separate groups and stops', () => {
  const steps = kMeans([[0], [0.1], [5], [5.1]], [[0], [1]]);
  assert.deepEqual(steps.at(-1).labels, [0, 0, 1, 1]);
  assert.ok(Math.abs(steps.at(-1).centers[1][0] - 5.05) < 1e-9);
});

test('DBSCAN spreads through close points and leaves the others alone', () => {
  const found = spreadGroups([[0], [1], [2], [3], [10], [20], [21], [22]], 1, 3);
  assert.deepEqual(found.map(({ group }) => group), [0, 0, 0, 0, -1, 1, 1, 1]);
  assert.ok(found[3].step > found[0].step);
});

test('a filter answers where its pattern is, and pooling keeps the strongest answers', () => {
  const image = [[0, 0, 0], [0, 0, 0], [1, 1, 1], [1, 1, 1]];
  assert.deepEqual(convolve(image, [[-1, -1], [1, 1]]), [[0, 0], [2, 2], [0, 0]]);
  assert.deepEqual(pool([[1, 2, 0, 0], [3, 0, 0, 5]]), [[3, 5]]);
});

test('the memory keeps the last strong signal and ignores weak ones', () => {
  const memories = remember([0.1, 0.9, 0.2, -0.2, -0.9, 0.2]).map(({ memory }) => Math.round(memory));
  assert.deepEqual(memories, [0, 1, 1, 1, -1, -1]);
});

test('attention listens to the items that match', () => {
  const [first, second, last] = attend([[1.3], [1.3], [-1.3]], [0.2, 0.6, 1]);
  assert.deepEqual(first, second);
  // Computed with Core/attention.py.
  assert.ok(Math.abs(first.collected - 0.4100433) < 1e-6 && Math.abs(last.collected - 0.9617478) < 1e-6, `${first.collected}, ${last.collected}`);
  assert.ok(Math.abs(first.weights.reduce((sum, weight) => sum + weight) - 1) < 1e-9);
});

test('PCA finds the direction of the points', () => {
  const { middle, angle } = mainAxis([[0, 0], [1, 1], [2, 2]]);
  assert.deepEqual(middle, [1, 1]);
  assert.ok(Math.abs(angle - Math.PI / 4) < 1e-9);
});

test('the optimizers move like those of NeuroTrain', () => {
  // Positions after 20 steps, computed with Core/optimizer.py.
  const expected = {
    SGD: [-1.768, 0.0],
    Momentum: [-0.471, -0.524],
    Nesterov: [-0.461, -0.059],
    AdaGrad: [-1.085, 0.005],
    RMSProp: [-2.661, 0.366],
    Adam: [-1.213, -0.407],
    Lion: [-3.0, 0.5],
  };
  assert.deepEqual(Object.keys(OPTIMIZERS), Object.keys(expected));
  for (const [name, end] of Object.entries(expected)) {
    // A long narrow valley, 0.5 * (x² + 20 y²), from (-4, 1.5).
    const reached = [[(x) => x, -4], [(y) => 20 * y, 1.5]].map(([slope, start]) => descend(OPTIMIZERS[name], slope, start, 20).at(-1));
    reached.forEach((value, axis) => assert.ok(Math.abs(value - end[axis]) < 0.002, `${name}: ${value}`));
  }
});

test('on the landscape, only Momentum, Nesterov and Lion find the deepest hollow, and nobody walks off the edge', () => {
  const found = Object.keys(WALKERS).filter((name) => {
    const path = roam(WALKERS[name], 400);
    assert.ok(path.every((at) => at.every((value, axis) => value > 0.5 && value < LAND[axis] - 0.5)), name);
    return Math.hypot(path.at(-1)[0] - DEEPEST[0], path.at(-1)[1] - DEEPEST[1]) < 1;
  });
  assert.deepEqual(found, ['Momentum', 'Nesterov', 'Lion']);
});

test('both kinds of evolution climb to the top without knowing the slope', () => {
  const height = ([x, y]) => -((x - 2) ** 2) - (y + 1) ** 2;
  const small = () => (Math.random() - 0.5) * 0.4;
  let crowd = Array.from({ length: 60 }, () => [small(), small()]);
  let center = [0, 0];
  for (let n = 0; n < 60; n++) {
    const best = Math.max(...crowd.map(height));
    crowd = breed(crowd, height, small).map(({ at }) => at);
    assert.ok(Math.max(...crowd.map(height)) >= best); // the best ones are never lost
    const { copies, center: next } = drift(center, Array.from({ length: 10 }, () => [small(), small()]), height, 0.1);
    copies.slice(0, 10).forEach(([x, y], i) => {
      assert.ok(Math.abs((x + copies[i + 10][0]) / 2 - center[0]) < 1e-9 && Math.abs((y + copies[i + 10][1]) / 2 - center[1]) < 1e-9);
    });
    center = next;
  }
  assert.ok(Math.max(...crowd.map(height)) > -0.01);
  assert.ok(height(center) > -0.05, String(center));
});
