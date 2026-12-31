// The algorithms shown on the NeuroTrain page, small enough to run while the page is open.
// Points are lists of coordinates. The trees choose their cuts the way NeuroTrain does.

const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
const between = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

// The cut that leaves the least variance on both sides. With targets 0 and 1 this is also the best Gini cut.
function bestCut(points, targets, rows) {
  const spread = (list) => {
    const middle = mean(list.map((i) => targets[i]));
    return list.reduce((sum, i) => sum + (targets[i] - middle) ** 2, 0);
  };
  let best = null;
  let least = spread(rows) - 1e-9;
  for (let axis = 0; axis < points[0].length; axis++) {
    for (const row of rows) {
      const at = points[row][axis];
      const left = rows.filter((i) => points[i][axis] <= at);
      const right = rows.filter((i) => points[i][axis] > at);
      if (!right.length) continue;
      const rest = spread(left) + spread(right);
      if (rest < least) [least, best] = [rest, { axis, at, left, right }];
    }
  }
  return best;
}

// All the nodes of a tree, level by level, the root first. `low` and `high` are the corners of the region of a node,
// `slot` its place in its level, `value` the average of its targets. Nodes without `left` are leaves.
export function growTree(points, targets, depth) {
  const sides = points[0].length;
  const nodes = [{ level: 0, slot: 0, low: Array(sides).fill(-1), high: Array(sides).fill(1), rows: targets.map((_, i) => i) }];
  for (const node of nodes) { // the list grows while it is read
    node.value = mean(node.rows.map((i) => targets[i]));
    const cut = node.level < depth && bestCut(points, targets, node.rows);
    if (!cut) continue;
    const child = (side, rows, corner) => ({
      level: node.level + 1, slot: node.slot * 2 + side, rows, parent: node, low: node.low, high: node.high,
      [corner]: node[corner].map((v, axis) => (axis === cut.axis ? cut.at : v)),
    });
    Object.assign(node, { axis: cut.axis, at: cut.at, left: child(0, cut.left, 'high'), right: child(1, cut.right, 'low') });
    nodes.push(node.left, node.right);
  }
  return nodes;
}

// The nodes a point goes through, from the root to its leaf.
export function walk(nodes, point) {
  const path = [nodes[0]];
  while (path.at(-1).left) {
    const { axis, at, left, right } = path.at(-1);
    path.push(point[axis] <= at ? left : right);
  }
  return path;
}
export const answer = (nodes, point) => walk(nodes, point).at(-1).value;

// Each tree gets as many points as there are, drawn at random: some twice, some never.
export function growForest(points, targets, trees, depth) {
  return Array.from({ length: trees }, () => {
    const drawn = points.map(() => Math.floor(Math.random() * points.length));
    return { drawn, nodes: growTree(drawn.map((i) => points[i]), drawn.map((i) => targets[i]), depth) };
  });
}

export const chance = (score) => 1 / (1 + Math.exp(-score));

// Each tree learns what is still wrong after the ones before it. errors[n] is what tree n had to learn.
export function boost(points, targets, rounds, depth, rate) {
  const scores = points.map(() => 0);
  const trees = [];
  const errors = [];
  const measure = () => errors.push(targets.map((target, i) => target - chance(scores[i])));
  measure();
  for (let round = 0; round < rounds; round++) {
    const nodes = growTree(points, errors.at(-1), depth);
    points.forEach((point, i) => (scores[i] += rate * answer(nodes, point)));
    trees.push(nodes);
    measure();
  }
  return { trees, errors };
}

// The `count` nearest points, nearest first.
export function neighbors(points, from, count) {
  return points.map((point, index) => ({ index, distance: between(point, from) })).sort((a, b) => a.distance - b.distance).slice(0, count);
}

export const nearest = (centers, point) => {
  const distances = centers.map((center) => between(center, point));
  return distances.indexOf(Math.min(...distances));
};

// Every step until nothing changes: where the centers are, and the center each point joins.
export function kMeans(points, centers) {
  const steps = [];
  while (true) {
    const labels = points.map((point) => nearest(centers, point));
    steps.push({ centers, labels });
    if (String(labels) === String(steps.at(-2)?.labels)) return steps;
    centers = centers.map((center, c) => {
      const mine = points.filter((_, i) => labels[i] === c);
      return mine.length ? center.map((_, axis) => mean(mine.map((point) => point[axis]))) : center;
    });
  }
}

// DBSCAN. For each point, its group (-1 when alone) and the step at which the spreading group reached it.
// A group only spreads from points with at least `least` points around them, themselves included.
export function spreadGroups(points, radius, least) {
  const around = points.map((point) => points.flatMap((other, i) => (between(point, other) <= radius ? [i] : [])));
  const found = points.map(() => ({ group: -1, step: 0, spreads: false }));
  let group = 0;
  let step = 0;
  points.forEach((_, start) => {
    if (found[start].group >= 0 || around[start].length < least) return;
    found[start] = { group, step, spreads: true };
    reach([start]);
    group++;
  });
  return found;

  function reach(wave) {
    while (wave.length) {
      step++;
      const next = [];
      for (const from of wave) {
        if (!found[from].spreads) continue;
        for (const i of around[from]) {
          if (found[i].group >= 0) continue;
          found[i] = { group, step, spreads: around[i].length >= least };
          next.push(i);
        }
      }
      wave = next;
    }
  }
}

// A layer of a convolutional network with one filter: how much each spot of the image looks like the filter, never below 0.
export function convolve(image, filter) {
  const side = filter.length;
  return Array.from({ length: image.length - side + 1 }, (_, r) =>
    Array.from({ length: image[0].length - side + 1 }, (_, c) =>
      Math.max(0, filter.reduce((sum, row, i) => sum + row.reduce((part, w, j) => part + w * image[r + i][c + j], 0), 0))));
}

// Keeps the largest value of each square of 2 by 2.
export const pool = (map) => Array.from({ length: map.length / 2 }, (_, r) =>
  Array.from({ length: map[0].length / 2 }, (_, c) => Math.max(map[2 * r][2 * c], map[2 * r][2 * c + 1], map[2 * r + 1][2 * c], map[2 * r + 1][2 * c + 1])));

// A GRU with one memory cell, its weights set by hand to remember the last strong signal, up or down.
// The new value does not look at the old memory, so the reset gate has nothing to do.
export function remember(signals) {
  let memory = 0;
  return signals.map((signal) => {
    const [up, down] = [Math.max(0, signal), Math.max(0, -signal)];
    const update = chance(14 * (up + down) - 7);
    memory += update * (Math.tanh(3 * (up - down)) - memory);
    return { update, memory };
  });
}

// The attention of NeuroTrain (Core/attention.py) with one head, its weights set by hand: what an item looks for, `query`, and
// what it is, `key`, are the same list of numbers here. Gives how much each item listens to each other one, and what it collects.
export function attend(items, values) {
  return items.map((query) => {
    const scores = items.map((key) => Math.exp(key.reduce((sum, value, n) => sum + value * query[n], 0) / Math.sqrt(query.length)));
    const total = scores.reduce((sum, score) => sum + score);
    const weights = scores.map((score) => score / total);
    return { weights, collected: weights.reduce((sum, weight, n) => sum + weight * values[n], 0) };
  });
}

// PCA in two dimensions: the middle of the points and the angle along which they spread the most.
export function mainAxis(points) {
  const middle = [0, 1].map((axis) => mean(points.map((point) => point[axis])));
  const [xx, xy, yy] = [[0, 0], [0, 1], [1, 1]].map(([a, b]) => mean(points.map((point) => (point[a] - middle[a]) * (point[b] - middle[b]))));
  return { middle, angle: Math.atan2(2 * xy, xx - yy) / 2 };
}

// The optimizers of NeuroTrain (Core/optimizer.py), each with a learning rate that suits these small examples.
// A rule turns the slope into a move. It handles one direction, so each direction gets its own.
export const OPTIMIZERS = {
  SGD: (rate = 0.04) => (slope) => -rate * slope,
  Momentum: (rate = 0.01, keep = 0.9) => {
    let speed = 0;
    return (slope) => -rate * (speed = keep * speed + slope);
  },
  Nesterov: (rate = 0.01, keep = 0.9) => {
    let speed = 0;
    return (slope) => {
      speed = keep * speed + slope;
      return -rate * (slope + keep * speed);
    };
  },
  AdaGrad: (rate = 0.5) => {
    let squares = 0;
    return (slope) => (-rate * slope) / (Math.sqrt((squares += slope ** 2)) + 1e-8);
  },
  RMSProp: (rate = 0.05) => {
    let squares = 0;
    return (slope) => (-rate * slope) / (Math.sqrt((squares = 0.9 * squares + 0.1 * slope ** 2)) + 1e-8);
  },
  Adam: (rate = 0.15) => {
    let [first, second, step] = [0, 0, 0];
    return (slope) => {
      step++;
      first = 0.9 * first + 0.1 * slope;
      second = 0.999 * second + 0.001 * slope ** 2;
      return (-rate * first) / (1 - 0.9 ** step) / (Math.sqrt(second / (1 - 0.999 ** step)) + 1e-8);
    };
  },
  Lion: (rate = 0.05) => {
    let memory = 0;
    return (slope) => {
      const direction = Math.sign(0.9 * memory + 0.1 * slope);
      memory = 0.99 * memory + 0.01 * slope;
      return -rate * direction;
    };
  },
};

// A landscape of 16 by 10: a bowl with hills and hollows, each [x, y, height, radius]. The last one is the deepest.
export const LAND = [16, 10];
const relief = [
  [3.43, 3.61, 0.76, 2.01], [5.97, 3.56, -0.27, 0.83], [3.95, 8.36, -0.27, 1.37],
  [8.99, 7.73, 0.5, 1.21], [9.4, 2.35, 0.42, 1.21], [12.73, 4.74, -0.83, 2.54],
];
export const DEEPEST = relief.at(-1).slice(0, 2);
export function landscape(x, y) {
  let height = 0.55 + 0.003 * (x - 8) ** 2 + 0.006 * (y - 5) ** 2;
  const slope = [0.006 * (x - 8), 0.012 * (y - 5)];
  for (const [cx, cy, rise, radius] of relief) {
    const part = rise * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * radius ** 2));
    height += part;
    slope[0] -= (part * (x - cx)) / radius ** 2;
    slope[1] -= (part * (y - cy)) / radius ** 2;
  }
  return { height, slope };
}

// All seven on it, each with a learning rate that suits it.
export const WALKERS = {
  SGD: () => OPTIMIZERS.SGD(0.1),
  Momentum: () => OPTIMIZERS.Momentum(0.01, 0.98),
  Nesterov: () => OPTIMIZERS.Nesterov(0.01, 0.975),
  AdaGrad: () => OPTIMIZERS.AdaGrad(0.2),
  RMSProp: () => OPTIMIZERS.RMSProp(0.02),
  Adam: () => OPTIMIZERS.Adam(0.03),
  Lion: () => OPTIMIZERS.Lion(0.027),
};

// The positions of an optimizer walking down the landscape, all from the same point near the top.
export function roam(optimizer, steps) {
  const moves = [optimizer(), optimizer()];
  const path = [[3.89, 3.62]];
  for (let n = 0; n < steps; n++) {
    const { slope } = landscape(...path.at(-1));
    path.push(path.at(-1).map((value, axis) => value + moves[axis](slope[axis])));
  }
  return path;
}

// The positions of an optimizer going down, one per step. slope(x) is all it knows of the ground.
export function descend(optimizer, slope, x, steps) {
  const move = optimizer();
  const path = [x];
  for (let n = 0; n < steps; n++) path.push((x += move(slope(x))));
  return path;
}

// One generation of a genetic algorithm. The two best go on unchanged. A parent is the best of three drawn at random. About
// half of the children take each number from one of two parents, the others copy one, and then they all change a little.
export function breed(crowd, score, change) {
  const best = [...crowd].sort((a, b) => score(b) - score(a)).slice(0, 2);
  const any = () => crowd[Math.floor(Math.random() * crowd.length)];
  const parent = () => [any(), any(), any()].reduce((a, b) => (score(b) > score(a) ? b : a));
  return crowd.map((_, n) => {
    if (n < 2) return { from: best[n], at: best[n] };
    const [from, other] = [parent(), parent()];
    const crossed = Math.random() < 0.5;
    return { from, at: from.map((v, i) => (crossed && Math.random() < 0.5 ? other[i] : v) + change()) };
  });
}

// One generation of an evolution strategy. The copies go in pairs, one on each side of the center. Only their ranks count:
// the center moves toward the best ones, by `step` at most.
export function drift(center, moves, score, step) {
  const copies = [1, -1].flatMap((side) => moves.map((move) => center.map((v, i) => v + side * move[i])));
  const order = copies.map((_, n) => n).sort((a, b) => score(copies[a]) - score(copies[b]));
  const way = center.map(() => 0);
  order.forEach((n, rank) => way.forEach((_, i) => (way[i] += (rank / (order.length - 1) - 0.5) * (copies[n][i] - center[i]))));
  const pull = Math.min(1, step / (Math.hypot(...way) || 1));
  return { copies, order, center: center.map((v, i) => v + way[i] * pull) };
}
