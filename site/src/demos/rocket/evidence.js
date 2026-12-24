// What goes on in the memory of the network, from the real numbers that go through it. Drawn by hearing.js.
// A step is one moment of 30 ms, kept by ear.js: { sound, old, state, kept, reset, shares }.
//   written(step)                   what is new in each cell: its value, less what the gate has kept of the old one
//   pushes(model, step)             how much each cell pushes toward each answer: [answer][cell]
//   sides(model)                    the cells in groups, one per answer: those that push toward it when they light up, strongest first
//   tastes(model, cell)             how much each pitch, when it is loud, raises what the cell writes
//   evidence(model, steps, answer)  how much each pitch of each moment speaks for this answer rather than for its best rival,
//                                   0 to 1: one row of pitches per step
import { PITCHES, pitches } from './ear.js';

export const written = ({ state, old, kept }) => state.map((value, n) => value - kept[n] * old[n]);

// Only the difference between answers counts: what a cell gives to all of them is left out.
export function pushes(model, { state }) {
  const { weight } = model.layers.at(-1);
  return weight[0].map((_, to) => state.map((value, n) => value * (weight[n][to] - weight[n].reduce((a, b) => a + b) / weight[n].length)));
}

export function sides(model) {
  const { weight } = model.layers.at(-1);
  const groups = weight[0].map(() => []);
  weight.forEach((row, cell) => {
    const best = row.indexOf(Math.max(...row));
    groups[best].push([cell, row[best] - row.reduce((a, b) => a + b) / row.length]);
  });
  return groups.map((group) => group.sort((a, b) => b[1] - a[1]).map(([cell]) => cell));
}

export const tastes = (model, cell) => model.layers[0].new_input.weight.map((row) => row[cell]);

// Backward in time, from the answer to every sound that led to it, through what the gates let pass.
export function evidence(model, steps, answer) {
  const [gru, last] = [model.layers[0], model.layers.at(-1)];
  const size = gru.hidden_size;
  const { shares } = steps.at(-1);
  const rival = [...shares.keys()].filter((n) => n !== answer).reduce((a, b) => (shares[b] > shares[a] ? b : a));
  let pull = Float64Array.from({ length: size }, (_, n) => last.weight[n][answer] - last.weight[n][rival]);
  // What a change of the neurons does to what comes into them.
  const back = ({ weight }, slopes) => weight.map((row) => row.reduce((sum, w, to) => sum + w * slopes[to], 0));
  const found = steps.map(({ sound }) => Array(sound.length).fill(0));
  for (let t = steps.length - 1; t >= 0; t--) {
    const { sound, old, kept, reset } = steps[t];
    const seen = old.map((value, n) => value * reset[n]);
    const fresh = Float64Array.from({ length: size }, (_, n) => {
      let sum = gru.new_input.bias[n];
      for (let k = 0; k < sound.length; k++) sum += sound[k] * gru.new_input.weight[k][n];
      for (let k = 0; k < size; k++) sum += seen[k] * gru.new_memory.weight[k][n];
      return Math.tanh(sum);
    });
    const intoNew = fresh.map((value, n) => pull[n] * (1 - kept[n]) * (1 - value ** 2));
    const intoUpdate = fresh.map((value, n) => pull[n] * (value - old[n]) * kept[n] * (1 - kept[n]));
    const reread = back(gru.new_memory, intoNew);
    const intoReset = reread.map((value, n) => value * old[n] * reset[n] * (1 - reset[n]));
    const slopes = [back(gru.new_input, intoNew), back(gru.update_input, intoUpdate), back(gru.reset_input, intoReset)];
    found[t] = Array.from(sound, (value, k) => (value > 0 ? Math.max(0, value * (slopes[0][k] + slopes[1][k] + slopes[2][k])) : 0)); // a silence can speak too, but nobody hears it
    const [update, forget] = [back(gru.update_memory, intoUpdate), back(gru.reset_memory, intoReset)];
    if (steps[t - 1]?.state !== old) break; // the memory started again from nothing here
    pull = pull.map((value, n) => value * kept[n] + reread[n] * reset[n] + update[n] + forget[n]);
  }
  const top = Math.max(1e-9, ...found.flat());
  return found.map((row) => row.map((value) => value / top));
}

// Pitches in plain words, from the lowest: [up to this many hertz, name].
export const VOICES = [[300, 'Deep notes'], [1000, 'Open vowels: o, a'], [3000, 'Bright vowels: e, i'], [Infinity, 'Hisses: f, s, t']];
export const voiceOf = (row) => VOICES.findIndex(([end]) => pitches[row] < end);
export const ROWS = VOICES.map((_, voice) => Array.from({ length: PITCHES }, (_, row) => row).filter((row) => voiceOf(row) === voice));
