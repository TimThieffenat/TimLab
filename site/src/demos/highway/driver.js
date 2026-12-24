// The AI of Highway: a CNN finds the vehicles in the picture of the camera, then a GRU drives. Both were trained with
// NeuroTrain by workshop/train_highway_eye.py and workshop/train_highway.py.
//   const driver = createDriver(model);
//   const { action, picture, found, seen, old, memory, kept, maps } = driver.drive(game);     once per step
//   driver.forget();                                                                       a new run
import { COLUMNS, picture, ROWS, sheets } from './camera.js';
import { beside, feel, LANES } from './game.js';

const CELL = 4; // dots
const SURE = 0.5; // from here on, the CNN has found something
export const DOWN = ROWS / CELL;
export const ACROSS = COLUMNS / CELL;
const { min, max, abs, ceil, floor, exp, tanh } = Math;

function convolution({ in_channels: from, out_channels: to, kernel_size: size, stride, padding, weight, bias }) {
  const weights = Float32Array.from(weight.flat(3)); // filter, channel, row, column
  return ({ values, rows, columns }) => {
    const [down, across] = [rows, columns].map((side) => floor((side + 2 * padding - size) / stride) + 1);
    const result = new Float32Array(to * down * across);
    for (let filter = 0; filter < to; filter++) result.fill(bias[filter], filter * down * across, (filter + 1) * down * across);
    // One weight at a time over the whole picture: five times faster than one dot at a time.
    for (let n = 0; n < weights.length; n++) {
      const [w, x, y] = [weights[n], (n % size) - padding, (floor(n / size) % size) - padding];
      const channel = floor(n / (size * size)) % from;
      const filter = floor(n / (size * size * from));
      const first = max(0, ceil(-x / stride));
      const last = min(across - 1, floor((columns - 1 - x) / stride));
      for (let row = max(0, ceil(-y / stride)); row < down && row * stride + y < rows; row++) {
        let source = (channel * rows + row * stride + y) * columns + first * stride + x;
        const start = (filter * down + row) * across;
        for (let at = start + first; at <= start + last; at++, source += stride) result[at] += w * values[source];
      }
    }
    return { values: result, rows: down, columns: across };
  };
}

export function createEye({ layers }) {
  const steps = layers.map((layer) => (layer.type === 'Conv2D' ? convolution(layer) : ({ values, ...size }) => ({ values: values.map((v) => max(0, v)), ...size })));
  const input = new Float32Array(3 * ROWS * COLUMNS);
  return (grays, game) => {
    grays.forEach((gray, n) => { input[n] = (gray - 0.45) * 4; });
    sheets(game, input.subarray(ROWS * COLUMNS));
    const outputs = [];
    steps.reduce((values, step) => outputs[outputs.push(step(values)) - 1], { values: input, rows: ROWS, columns: COLUMNS });
    return outputs;
  };
}

// The cells where the CNN finds a vehicle: how sure it is, how close it is, its place across the road, is it a truck?
export function vehicles({ values }) {
  const [cells, found] = [DOWN * ACROSS, []];
  for (let n = 0; n < cells; n++) {
    if (values[n] >= SURE) found.push({ row: floor(n / ACROSS), column: n % ACROSS, sure: min(1, values[n]), close: values[cells + n], x: values[2 * cells + n], truck: values[3 * cells + n] });
  }
  return found;
}

// What the driver receives: the nearest vehicle of each lane, and if it is a truck. Cells side by side that tell the same
// thing are averaged. A near vehicle fills several: one alone is a mistake.
export function lanes(found) {
  const seen = Array(2 * LANES).fill(0);
  for (const cell of found) {
    const same = found.filter((other) => abs(other.row - cell.row) < 2 && abs(other.column - cell.column) < 2 && abs(other.close - cell.close) < 0.25 && abs(other.x - cell.x) < 0.6);
    const mean = (what) => same.reduce((sum, other) => sum + other[what], 0) / same.length;
    const [close, x, truck] = [min(1, mean('close')), mean('x'), mean('truck')];
    if (close > 0.4 && same.length < 3) continue;
    for (let lane = 0; lane < LANES; lane++) if (abs(x - (lane - 1.5)) < 0.6 && close > seen[lane]) [seen[lane], seen[LANES + lane]] = [close, truck > 0.5 ? 1 : 0];
  }
  return seen;
}

// gates: update, reset and new, each [cell][input, then memory, then bias]. out: [action][cell, then bias].
export function createDriver({ eye, gates, out }) {
  const look = createEye(eye);
  const size = out[0].length - 1;
  const sum = (weights, values) => values.reduce((total, value, n) => total + value * weights[n], weights[values.length]);
  const gate = (value) => 1 / (1 + exp(-value));
  let memory;
  const driver = {
    forget() { memory = Array(size).fill(0); },
    drive(game) {
      const grays = picture(game, new Float32Array(ROWS * COLUMNS));
      const maps = look(grays, game);
      const found = vehicles(maps.at(-1));
      const seen = [...lanes(found), ...feel(game), ...beside(game)];
      const old = memory;
      const all = [...seen, ...old];
      const renewed = gates[0].map((weights) => gate(sum(weights, all)));
      const reset = gates[1].map((weights) => gate(sum(weights, all)));
      const fresh = [...seen, ...old.map((value, n) => value * reset[n])];
      memory = gates[2].map((weights, n) => old[n] + renewed[n] * (tanh(sum(weights, fresh)) - old[n]));
      return { action: out.map((weights) => tanh(sum(weights, memory))), picture: grays, maps, found, seen, old, memory, renewed };
    },
  };
  driver.forget();
  return driver;
}

