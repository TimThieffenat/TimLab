// What made the network answer, from the real numbers that go through it. Drawn by hearing.js.
//   const layers = createReader(model)(picture);        from digits/cnn.js
//   flows(model, picture, layers)                       what each map sends to the next ones: one [to][from] per layer with weights
//   evidence(model, picture, layers, answer)            how much each square of the picture speaks for this answer rather than for
//                                                       its best rival, 0 to 1
//   SIGHT[n].side, spotOf(n, row, column)               what one square of the maps of layer n looks at in the picture
import { gradient } from '../digits/trace.js';
import { pitches, SIDE } from './ear.js';

// Three times the same thing: filters, what they found, and the strongest of four neighbors. Where this ends in the model, the
// size of its filters' windows in squares of the picture, and the distance between two of them.
export const SIGHT = [{ after: 1, side: 5, step: 1 }, { after: 4, side: 10, step: 2 }, { after: 7, side: 20, step: 4 }];

// The square of the picture where the window of a square starts: [row, column].
export const spotOf = (n, row, column) => [row * SIGHT[n].step, column * SIGHT[n].step];

export function flows(model, picture, layers) {
  return model.layers.flatMap((layer, at) => {
    const input = at ? layers[at - 1] : picture;
    if (layer.type === 'Conv2D') return [between(layer, input, layers[at + 1])];
    return layer.type === 'Linear' ? [toAnswers(layer, input, model.layers.findLast(({ type }) => type === 'Conv2D').out_channels)] : [];
  });
}

function between({ weight, kernel_size: size, in_channels: channels }, input, found) {
  const side = Math.sqrt(input.length / channels);
  const out = side - size + 1;
  return weight.map((filter, to) => filter.map((weights, from) => {
    let sum = 0;
    for (let n = 0; n < out ** 2; n++) {
      if (!found[to * out ** 2 + n]) continue; // what this filter did not light up went nowhere
      const start = (from * side + Math.floor(n / out)) * side + (n % out);
      for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) sum += weights[i][j] * input[start + i * side + j];
    }
    return sum;
  }));
}

// Compared with what a map sends to the answers on average: only the difference between answers counts.
function toAnswers({ weight, out_features: answers }, input, maps) {
  const each = input.length / maps;
  const sent = Array.from({ length: answers }, (_, to) => Array.from({ length: maps }, (_, from) => {
    let sum = 0;
    for (let n = from * each; n < (from + 1) * each; n++) sum += input[n] * weight[n][to];
    return sum;
  }));
  return sent.map((row) => row.map((value, from) => value - sent.reduce((sum, other) => sum + other[from], 0) / answers));
}

export function evidence(model, picture, layers, answer) {
  const scores = layers.at(-1);
  const rival = [...scores.keys()].filter((n) => n !== answer).reduce((a, b) => (scores[b] > scores[a] ? b : a));
  const [mine, other] = [answer, rival].map((n) => gradient(model, picture, layers, n, -1));
  // Only where there is sound: a silence can speak too, but nobody hears it.
  const found = picture.map((value, n) => (value > 0 ? Math.max(0, value * (mine[n] - other[n])) : 0));
  const top = Math.max(1e-9, ...found);
  return found.map((value) => value / top);
}

// Pitches in plain words, from the lowest: [up to this many hertz, name].
export const VOICES = [[300, 'Deep notes'], [1000, 'Open vowels: o, a'], [3000, 'Bright vowels: e, i'], [Infinity, 'Hisses: f, s, t']];
export const voiceOf = (row) => VOICES.findIndex(([end]) => pitches[row] < end);
export const ROWS = VOICES.map((_, voice) => Array.from({ length: SIDE }, (_, row) => row).filter((row) => voiceOf(row) === voice));
