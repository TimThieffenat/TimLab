// Follows an answer of the network back toward the drawing, with the gradient: how much the score of this digit would
// move if each value on the way did. It goes through the layers from the last one to the first, like backward() in
// NeuroTrain, but stops at the layer one wants to look at.
//   const heat = trace(model, picture, layers, digit, 'pixels');   layers: from cnn.js. 0 to 1 for each square of the picture
//   const seen = project(heat, zoom, dx, dy);                      the same on the board, see placing() in pen.js
import { SIDE } from './pen.js';

// Where one can stop: after which layer, and which square of the picture stands in the middle of what its values see.
export const LEVELS = {
  second: { after: 4, step: 3, start: 5.5 },
  first: { after: 1, step: 1, start: 1.5 },
  pixels: { after: -1, step: 1, start: 0 },
};

// The gradient before each layer, from its input and the gradient after it.
const back = {
  Linear: ({ weight }, input, after) => input.map((_, n) => weight[n].reduce((sum, w, out) => sum + w * after[out], 0)),
  Flatten: (_, input, after) => after,
  Activation({ name }, input, after) {
    if (name !== 'relu') throw new Error(`Unsupported activation: ${name}`);
    return after.map((value, n) => (input[n] > 0 ? value : 0));
  },
  // Only the strongest value of each window counted.
  MaxPool2D({ size, stride }, input, after, side) {
    const before = new Float64Array(input.length);
    const out = Math.floor((side - size) / stride) + 1;
    after.forEach((value, n) => {
      const [channel, row, column] = [Math.floor(n / out ** 2), Math.floor(n / out) % out, n % out];
      let best = -1;
      for (let i = 0; i < size; i++) {
        for (let j = 0; j < size; j++) {
          const at = (channel * side + row * stride + i) * side + column * stride + j;
          if (best < 0 || input[at] > input[best]) best = at;
        }
      }
      before[best] += value;
    });
    return before;
  },
  Conv2D({ weight, kernel_size: size }, input, after, side, channels) {
    const before = new Float64Array(input.length);
    const out = side - size + 1;
    after.forEach((value, n) => {
      if (!value) return;
      const [filter, row, column] = [Math.floor(n / out ** 2), Math.floor(n / out) % out, n % out];
      for (let channel = 0; channel < channels; channel++) {
        for (let i = 0; i < size; i++) {
          for (let j = 0; j < size; j++) before[(channel * side + row + i) * side + column + j] += value * weight[filter][channel][i][j];
        }
      }
    });
    return before;
  },
};

// The gradient of the score of a digit, at the output of layer number `after` (-1: the picture itself).
export function gradient(model, picture, layers, digit, after) {
  let result = Float64Array.from(layers.at(-1), (_, n) => (n === digit ? 1 : 0));
  for (let n = model.layers.length - 1; n > after; n--) {
    const input = Float64Array.from(n ? layers[n - 1] : picture);
    const channels = n ? model.layers.slice(0, n).findLast(({ type }) => type === 'Conv2D').out_channels : 1;
    result = back[model.layers[n].type](model.layers[n], input, result, Math.sqrt(input.length / channels), channels);
  }
  return result;
}

// What spoke for this digit, place by place: each value times its gradient, all the pictures of the layer together.
export function trace(model, picture, layers, digit, level) {
  const { after, step, start } = LEVELS[level];
  const values = after < 0 ? picture : layers[after];
  const slopes = gradient(model, picture, layers, digit, after);
  const channels = after < 0 ? 1 : model.layers.slice(0, after + 1).findLast(({ type }) => type === 'Conv2D').out_channels;
  const side = Math.sqrt(values.length / channels);
  const sums = new Float64Array(side ** 2);
  values.forEach((value, n) => (sums[n % side ** 2] += value * slopes[n]));
  const top = Math.max(1e-9, ...sums);
  const at = (row, column) => (row < 0 || column < 0 || row >= side || column >= side ? 0 : Math.max(0, sums[row * side + column]) / top);
  return Float64Array.from({ length: SIDE ** 2 }, (_, n) => between(at, (Math.floor(n / SIDE) - start) / step, ((n % SIDE) - start) / step));
}

// Between four values.
function between(at, y, x) {
  const [row, column] = [Math.floor(y), Math.floor(x)];
  const [down, right] = [y - row, x - column];
  return (1 - down) * ((1 - right) * at(row, column) + right * at(row, column + 1)) + down * ((1 - right) * at(row + 1, column) + right * at(row + 1, column + 1));
}

export function project(heat, { zoom, dx, dy }) {
  const at = (row, column) => (row < 0 || column < 0 || row >= SIDE || column >= SIDE ? 0 : heat[row * SIDE + column]);
  const seen = Float64Array.from(heat, (_, n) => between(at, (Math.floor(n / SIDE) + 0.5) * zoom + dy - 0.5, ((n % SIDE) + 0.5) * zoom + dx - 0.5));
  const top = Math.max(1e-9, ...seen);
  return seen.map((value) => value / top);
}
