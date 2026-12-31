// Where each neuron goes in the drawing of a network (network.js), as [x, y, size]. Size 0: not shown.
// Three views: the whole network, one layer { layer }, one neuron { layer, neuron }.

const FOOT = 40; // under the network: the buttons of the layers
const HEAD = 48; // above a closer view: the way back
const ROW = 17; // the least height of a line of text
const LINE = 56; // the most
const SPREAD = 110; // the most between two neurons of a layer, when there are few of them
const APART = 0.8; // between two families of inputs, in lines

const between = (least, value, most) => Math.max(least, Math.min(most, value));

// The fewer the neurons, the more room for each: blocks and names grow with the height of their line, as much as the width allows.
export const blockFor = (gap, width) => Math.min(gap * 0.8, between(24, 24 + (gap - 30) * 0.45, between(24, width / 11, 46)));
export const lettersFor = (gap, width) => Math.max(9, Math.min(gap * 0.94, between(15, 15 + (gap - 34) * 0.2, between(15, width / 26, 21))));
// So do the links: how much wider than in a network that has hundreds of them.
export const linkWidth = (sizes) => between(1, Math.sqrt(250 / sizes.slice(1).reduce((all, size, c) => all + size * sizes[c], 0)), 2.5);

// The height of a whole network whose names can all be read: a line each.
export const heightFor = (inputs, families = [inputs]) => FOOT + 8 + 13 * (inputs + APART * (families.length - 1));

// The columns of the whole network. A big layer is folded into a block, so that each neuron stays visible.
// families: how many inputs go together, group after group. ample: the width that lets the neurons grow, 0 for none.
export function whole(sizes, ample, height, left, right, families = [sizes[0]]) {
  const room = height - FOOT - 8;
  const lane = (right - left) / (sizes.length - 1);
  const wanted = lane < 150 ? 13 : 17;
  const folds = sizes.map((size, c) => (c ? Math.max(1, Math.ceil((size * wanted) / room)) : 1)); // each input stays level with its name
  const rows = sizes.map((size, c) => Math.ceil(size / folds[c]));
  const spare = APART * (families.length - 1);
  const gaps = rows.map((count, c) => Math.min(SPREAD, room / (count + (c ? 0 : spare))));
  const places = sizes.map((size, c) => Array.from({ length: size }, (_, i) => [
    left + lane * c + ((i % folds[c]) - (folds[c] - 1) / 2) * gaps[c],
    4 + room / 2 + (Math.floor(i / folds[c]) - (rows[c] - 1) / 2) * gaps[c],
    blockFor(gaps[c], ample),
  ]));
  let first = 0;
  families.forEach((size, n) => {
    for (const spot of places[0].slice(first, first + size)) spot[1] += (n * APART - spare / 2) * gaps[0];
    first += size;
  });
  return { places, lane, folds, rows, gaps };
}

// A block of small neurons against a side of the drawing: what comes before or after the layer that is looked at.
function aside(size, x, height) {
  const room = height - HEAD - 12;
  const columns = Math.max(1, Math.ceil((size * 9) / room));
  const rows = Math.ceil(size / columns);
  const gap = Math.min(16, room / rows);
  return Array.from({ length: size }, (_, i) => [
    x + ((i % columns) - (columns - 1) / 2) * Math.min(gap, 11),
    HEAD + room / 2 + (Math.floor(i / columns) - (rows - 1) / 2) * gap,
    Math.min(gap, 11) * 0.8,
  ]);
}

const away = (size, x, height) => Array.from({ length: size }, () => [x, height / 2, 0]);

// One layer, as large as it can be. named: the width of its longest line of text, or 0 for neurons without names.
export function layerView(sizes, width, height, layer, named) {
  const side = Math.min(48, width * 0.09);
  const [from, to] = [layer ? 2 * side : 8, layer < sizes.length - 1 ? width - 2 * side : width - 8];
  const [across, down] = [to - from, height - HEAD - 12];
  const count = sizes[layer];
  let columns = 1;
  const line = () => down / Math.ceil(count / columns);
  // Another column when the lines are tight and its names fit, or when they could not be read at all.
  if (named) while (columns < 4 && (line() < 9.5 || (line() < ROW + 6 && across / (columns + 1) > named + 25))) columns++;
  else {
    const tile = (n) => Math.min(across / n, down / Math.ceil(count / n) / 1.25); // the value goes under
    for (let n = 2; n <= count; n++) if (tile(n) > tile(columns)) columns = n;
  }
  const rows = Math.ceil(count / columns);
  const cell = named ? [Math.min(across / columns, named + 80), Math.min(LINE, down / rows)] : Array(2).fill(Math.min(120, across / columns, down / rows / 1.25));
  if (!named) cell[1] *= 1.25;
  const size = named ? blockFor(cell[1], width) : cell[0] * 0.82;
  const [left, top] = [from + (across - cell[0] * columns) / 2, HEAD + (down - cell[1] * rows) / 2];
  const places = sizes.map((all, c) => {
    if (c === layer) {
      return Array.from({ length: all }, (_, i) => {
        // Names read from top to bottom, weights from left to right.
        const [column, row] = named ? [Math.floor(i / rows), i % rows] : [i % columns, Math.floor(i / columns)];
        return named ? [left + cell[0] * column + size / 2 + 4, top + cell[1] * (row + 0.5), size] : [left + cell[0] * (column + 0.5), top + cell[1] * row + cell[0] * 0.5, size];
      });
    }
    if (c === layer - 1) return aside(all, side, height);
    if (c === layer + 1) return aside(all, width - side, height);
    return away(all, c < layer ? -30 : width + 30, height);
  });
  return { places, cell };
}

// The strongest links first, as many as there is room for, in the order of the network.
export function strongest(weights, room) {
  if (weights.length <= room) return weights.map((_, i) => i);
  return weights.map((weight, i) => [Math.abs(weight), i]).sort((a, b) => b[0] - a[0]).slice(0, room).map(([, i]) => i).sort((a, b) => a - b);
}

// One neuron in the middle, what it hears on the left, what listens to it on the right.
// weights: { before, after }, those of its links. x: { before, middle, after }.
export function neuronView(sizes, width, height, { layer, neuron }, weights, x) {
  const room = height - HEAD - 34; // a line under each list, for the links left out
  const big = Math.min(92, (x.after - x.before) * 0.45, room * 0.3);
  const lists = {};
  const list = (name, size) => {
    const shown = strongest(weights[name], Math.floor(room / ROW));
    const gap = Math.min(LINE, room / shown.length);
    const places = away(size, x[name], height);
    shown.forEach((i, row) => (places[i] = [x[name], HEAD + room / 2 + (row - (shown.length - 1) / 2) * gap, Math.min(gap * 0.72, 18 + Math.max(0, gap - 34) * 0.5)]));
    lists[name] = { shown, gap };
    return places;
  };
  const places = sizes.map((size, c) => {
    if (c === layer - 1) return list('before', size);
    if (c === layer + 1) return list('after', size);
    const others = away(size, c < layer ? -30 : c > layer ? width + 30 : x.middle, height);
    if (c === layer) others[neuron] = [x.middle, HEAD + room * 0.4, big];
    return others;
  });
  return { places, ...lists };
}
