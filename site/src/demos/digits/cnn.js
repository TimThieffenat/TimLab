// Runs a convolutional network of NeuroTrain (Core/convolution.py) in the browser, on a square picture.
//   const look = createReader(model);
//   const layers = look(picture);      // the output of every layer, flat, one channel after another
// The other layers go through demos/neurotrain.js, like the networks of the games.
import { predict } from '../neurotrain.js';

function convolution({ in_channels, out_channels, kernel_size: size, stride, padding, weight, bias }) {
  if (stride !== 1 || padding !== 0) throw new Error('Unsupported convolution: stride 1 and no padding only');
  const weights = Float64Array.from(weight.flat(3)); // filter, channel, row, column
  return (values, side) => {
    const out = side - size + 1;
    const result = new Float64Array(out_channels * out * out);
    let at = 0;
    for (let filter = 0; filter < out_channels; filter++) {
      for (let row = 0; row < out; row++) {
        for (let column = 0; column < out; column++) {
          let sum = bias?.[filter] ?? 0;
          let w = filter * in_channels * size * size;
          for (let channel = 0; channel < in_channels; channel++) {
            for (let i = 0; i < size; i++) {
              const from = (channel * side + row + i) * side + column;
              for (let j = 0; j < size; j++) sum += values[from + j] * weights[w++];
            }
          }
          result[at++] = sum;
        }
      }
    }
    return [result, out];
  };
}

// The strongest value of each window.
function pooling({ size, stride }) {
  return (values, side) => {
    const out = Math.floor((side - size) / stride) + 1;
    const channels = values.length / side ** 2;
    const result = new Float64Array(channels * out * out);
    let at = 0;
    for (let channel = 0; channel < channels; channel++) {
      for (let row = 0; row < out; row++) {
        for (let column = 0; column < out; column++) {
          let best = -Infinity;
          for (let i = 0; i < size; i++) {
            for (let j = 0; j < size; j++) best = Math.max(best, values[(channel * side + row * stride + i) * side + column * stride + j]);
          }
          result[at++] = best;
        }
      }
    }
    return [result, out];
  };
}

const kinds = {
  Conv2D: convolution,
  MaxPool2D: pooling,
  Flatten: () => (values, side) => [values, side], // already flat here
};

export function createReader(model) {
  const steps = model.layers.map((layer) => kinds[layer.type]?.(layer) ?? ((values, side) => [predict({ layers: [layer] }, values), side]));
  return (picture) => {
    let [values, side] = [picture, Math.sqrt(picture.length)];
    return steps.map((step) => ([values, side] = step(values, side))[0]);
  };
}

// Scores of any size to shares that add up to 1, like softmax in Core/activation.py.
export function shares(scores) {
  const top = Math.max(...scores);
  const powers = Array.from(scores, (score) => Math.exp(score - top));
  const sum = powers.reduce((a, b) => a + b);
  return powers.map((power) => power / sum);
}
