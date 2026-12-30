// The networks of NeuroTrain that play in the page: a CNN that looks, and a GRU, which has a memory.
//   const look = createCNN({ layers });      look({ values, rows, columns })  gives the maps of every layer, the last one being the answer
//   const think = createGRU({ gates, out }); think(seen)  gives { action, old, memory, renewed };  think.forget()  for a new run
const { max, min, ceil, floor, exp, tanh } = Math;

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

export function createCNN({ layers }) {
  const steps = layers.map((layer) => (layer.type === 'Conv2D' ? convolution(layer) : ({ values, ...size }) => ({ values: values.map((v) => max(0, v)), ...size })));
  return (input) => {
    const maps = [];
    steps.reduce((values, step) => maps[maps.push(step(values)) - 1], input);
    return maps;
  };
}

// gates: update, reset and new, each [cell][input, then memory, then bias]. out: [action][cell, then bias].
export function createGRU({ gates, out }) {
  const sum = (weights, values) => values.reduce((total, value, n) => total + value * weights[n], weights[values.length]);
  const gate = (value) => 1 / (1 + exp(-value));
  let memory;
  const think = (seen) => {
    const old = memory;
    const all = [...seen, ...old];
    const renewed = gates[0].map((weights) => gate(sum(weights, all)));
    const reset = gates[1].map((weights) => gate(sum(weights, all)));
    const fresh = [...seen, ...old.map((value, n) => value * reset[n])];
    memory = gates[2].map((weights, n) => old[n] + renewed[n] * (tanh(sum(weights, fresh)) - old[n]));
    return { action: out.map((weights) => tanh(sum(weights, memory))), old, memory, renewed };
  };
  think.forget = () => { memory = Array(out[0].length - 1).fill(0); };
  think.forget();
  return think;
}
