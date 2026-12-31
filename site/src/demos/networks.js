// The networks of NeuroTrain that play in the page: a CNN that looks, and a GRU, which has a memory.
//   const look = createCNN({ layers });      look({ values, rows, columns })  gives the maps of every layer, the last one being the answer
//   const think = createGRU({ gates, out }); think(seen)  gives { action, old, memory, renewed };  think.forget()  for a new run
const { max, min, ceil, floor, exp, tanh } = Math;

function convolution({ in_channels: from, out_channels: to, kernel_size: size, stride, padding, weight, bias }) {
  // The weights in the order they are read: channel, row, column, filter.
  const weights = new Float32Array(from * size * size * to);
  weight.forEach((filter, f) => filter.flat(2).forEach((w, n) => { weights[n * to + f] = w; }));
  return ({ values, rows, columns }) => {
    const [down, across] = [rows, columns].map((side) => floor((side + 2 * padding - size) / stride) + 1);
    const sums = new Float32Array(down * across * to); // the filters of a dot side by side
    for (let n = 0; n < down * across; n++) sums.set(bias, n * to);
    // Each dot adds its share around it. After the first layer, most of them are dark: they are skipped.
    for (let n = 0; n < values.length; n++) {
      const value = values[n];
      if (!value) continue;
      const column = (n % columns) + padding;
      const row = (floor(n / columns) % rows) + padding;
      const channel = floor(n / (rows * columns));
      for (let i = max(0, ceil((row - size + 1) / stride)); i < down && i * stride <= row; i++) {
        for (let j = max(0, ceil((column - size + 1) / stride)); j < across && j * stride <= column; j++) {
          const at = (i * across + j) * to;
          const first = ((channel * size + row - i * stride) * size + column - j * stride) * to;
          for (let f = 0; f < to; f++) sums[at + f] += value * weights[first + f];
        }
      }
    }
    const result = new Float32Array(sums.length);
    for (let n = 0; n < sums.length; n++) result[(n % to) * down * across + floor(n / to)] = sums[n];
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
