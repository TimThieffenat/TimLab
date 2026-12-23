// What each picture of the network sends to the next ones, in total, on the drawing it looks at.
//   const { deep, last } = links(model, layers);     layers: from cnn.js
//   deep[to][from]     from the pictures of the first filters to those of the second ones
//   last[digit][from]  from the pictures of the second filters to the score of each digit, compared with what they
//                     send to the ten digits on average: only the difference between digits changes the answer
export function links(model, layers) {
  const [, , , second, , , , linear] = model.layers;
  const [small, seen, end] = [layers[2], layers[4], layers[5]];
  const size = second.kernel_size;
  const side = Math.sqrt(small.length / second.in_channels);
  const out = side - size + 1;
  const deep = second.weight.map((filter, to) => filter.map((weights, from) => {
    let sum = 0;
    for (let n = 0; n < out ** 2; n++) {
      if (!seen[to * out ** 2 + n]) continue; // what this filter did not light up went nowhere
      const start = (from * side + Math.floor(n / out)) * side + (n % out);
      weights.forEach((row, i) => row.forEach((weight, j) => (sum += weight * small[start + i * side + j])));
    }
    return sum;
  }));
  const each = end.length / second.out_channels;
  const sent = Array.from({ length: linear.out_features }, (_, digit) => second.weight.map((_, from) => {
    let sum = 0;
    for (let n = from * each; n < (from + 1) * each; n++) sum += end[n] * linear.weight[n][digit];
    return sum;
  }));
  const usual = second.weight.map((_, from) => sent.reduce((sum, row) => sum + row[from], 0) / sent.length);
  return { deep, last: sent.map((row) => row.map((value, from) => value - usual[from])) };
}
