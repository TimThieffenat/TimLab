// The five networks that play chess and the way they choose a move, an exact copy of workshop/chess_networks.py.
// The weights of a network are all in a row, in the order of its layers.
import { inCheck, isDead, legalMoves, play, seen } from './game.js';

export const KINDS = ['squares', 'pieces', 'cnn', 'gru', 'attention'];
const [FILTERS, MEMORY] = [16, 32];
const [FEATURES, HEADS] = [32, 4];

// The weights are saved as 16-bit numbers, written in base 64.
export function readWeights(text) {
  const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
  const halves = new Uint16Array(bytes.buffer);
  return Float32Array.from(halves, (half) => {
    const [sign, power, rest] = [half >> 15 ? -1 : 1, (half >> 10) & 31, half & 1023];
    return sign * (power ? 2 ** (power - 15) * (1 + rest / 1024) : 2 ** -14 * (rest / 1024));
  });
}

// Goes through the weights one layer after the other.
class Reader {
  constructor(weights) {
    this.weights = weights;
    this.at = 0;
  }

  // The next layer, for each of the count rows of x.
  linear(x, count, outs, bias = true) {
    const { weights } = this;
    const ins = x.length / count;
    const y = new Float32Array(count * outs);
    const last = this.at + ins * outs;
    for (let row = 0; row < count; row++) {
      for (let i = 0; i < ins; i++) {
        const value = x[row * ins + i];
        if (!value) continue;
        for (let o = 0, w = this.at + i * outs, to = row * outs; o < outs; o++) y[to + o] += value * weights[w + o];
      }
      if (bias) for (let o = 0; o < outs; o++) y[row * outs + o] += weights[last + o];
    }
    this.at = last + (bias ? outs : 0);
    return y;
  }

  // The first layer, when its inputs are switches. places: those that are on.
  switches(places, ins, outs) {
    const { weights } = this;
    const last = this.at + ins * outs;
    const y = weights.slice(last, last + outs);
    for (const place of places) for (let o = 0, w = this.at + place * outs; o < outs; o++) y[o] += weights[w + o];
    this.at = last + outs;
    return y;
  }

  // 3 x 3 filters with a border of zeros, then relu.
  conv(x, outs) {
    const { weights } = this;
    const channels = x.length / 64;
    const last = this.at + outs * channels * 9;
    const y = new Float32Array(outs * 64);
    for (let o = 0; o < outs; o++) y.fill(weights[last + o], o * 64, (o + 1) * 64);
    for (let c = 0; c < channels; c++) {
      for (let square = 0; square < 64; square++) {
        const value = x[c * 64 + square];
        if (!value) continue;
        const [column, row] = [square % 8, square >> 3];
        for (let j = Math.max(0, row - 1); j < Math.min(8, row + 2); j++) {
          for (let i = Math.max(0, column - 1); i < Math.min(8, column + 2); i++) {
            const w = this.at + c * 9 + (row - j + 1) * 3 + column - i + 1;
            for (let o = 0; o < outs; o++) y[o * 64 + j * 8 + i] += value * weights[w + o * channels * 9];
          }
        }
      }
    }
    this.at = last + outs;
    return relu(y);
  }

  // Reads the board row by row. memories, if given, receives the memory after each row.
  gru(places) {
    const [first, one] = [this.at, 96 * MEMORY + MEMORY + MEMORY * MEMORY];
    let memory = new Float32Array(MEMORY);
    for (let row = 0; row < 8; row++) {
      const here = places.filter((place) => (place >> 3) % 8 === row).map((place) => (place >> 6) * 8 + (place % 8));
      const gates = [];
      for (let g = 0; g < 3; g++) {
        this.at = first + g * one;
        const total = this.switches(here, 96, MEMORY);
        this.linear(g < 2 ? memory : memory.map((value, i) => value * gates[1][i]), 1, MEMORY, false).forEach((value, i) => (total[i] += value));
        gates.push(total.map(g < 2 ? (value) => 1 / (1 + Math.exp(-value)) : Math.tanh));
      }
      memory = memory.map((value, i) => value + gates[0][i] * (gates[2][i] - value));
    }
    return memory;
  }

  attention(places) {
    const { weights } = this;
    const [n, size, count] = [FEATURES, FEATURES / HEADS, places.length];
    const x = new Float32Array(count * n);
    places.forEach((place, i) => {
      const [kind, square] = [(place >> 6) * n, (12 + (place % 64)) * n];
      for (let o = 0; o < n; o++) x[i * n + o] = weights[kind + o] + weights[square + o];
    });
    this.at = 76 * n;
    const [query, key, value] = [0, 1, 2].map(() => this.linear(x, count, n, false));
    const heard = new Float32Array(count * n);
    const scores = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      for (let first = 0; first < n; first += size) {
        let [top, total] = [-Infinity, 0];
        for (let j = 0; j < count; j++) {
          let score = 0;
          for (let o = first; o < first + size; o++) score += query[i * n + o] * key[j * n + o];
          scores[j] = score / Math.sqrt(size);
          top = Math.max(top, scores[j]);
        }
        for (let j = 0; j < count; j++) total += scores[j] = Math.exp(scores[j] - top);
        for (let j = 0; j < count; j++) for (let o = first; o < first + size; o++) heard[i * n + o] += (scores[j] / total) * value[j * n + o];
      }
    }
    this.linear(heard, count, n).forEach((out, i) => (x[i] += out));
    this.linear(relu(this.linear(x, count, 2 * n)), count, n).forEach((out, i) => (x[i] += out));
    const mean = new Float32Array(n);
    x.forEach((out, i) => (mean[i % n] += out / count));
    return mean;
  }
}

const relu = (x) => {
  for (let i = 0; i < x.length; i++) if (x[i] < 0) x[i] = 0;
  return x;
};

// Which of the 768 switches are on: piece * 64 + square.
function pieces(state) {
  const places = [];
  for (let square = 0; square < 64; square++) {
    const piece = state[square];
    if (piece) places.push((piece > 0 ? piece - 1 : 5 - piece) * 64 + square);
  }
  return places;
}

// How good the position is for the player about to move, from -1 to 1. brain: { kind, weights }.
export function evaluate({ kind, weights }, state) {
  const reader = new Reader(weights);
  let x;
  if (kind === 'squares') {
    x = relu(reader.linear(Float32Array.from(state.subarray(0, 64), (piece) => piece / 6), 1, 128));
    x = relu(reader.linear(x, 1, 64));
  } else if (kind === 'attention') {
    x = reader.attention(pieces(state));
  } else {
    const places = pieces(state);
    if (kind === 'pieces') x = relu(reader.switches(places, 768, 64));
    else if (kind === 'gru') x = reader.gru(places);
    else {
      const planes = new Float32Array(768);
      for (const place of places) planes[place] = 1;
      x = reader.conv(reader.conv(planes, FILTERS), FILTERS);
    }
    x = relu(reader.linear(x, 1, 32));
  }
  return Math.tanh(reader.linear(x, 1, 1)[0]);
}

// Best captures first, so the search can skip more: the biggest piece taken, by the smallest one.
function capturesFirst(state, moves) {
  const worth = (move) => {
    const [from, to] = [move % 64, (move >> 6) % 64];
    return (state[to] ? -10 * state[to] - state[from] : 0) + 100 * (move >> 12 === 5);
  };
  return moves.sort((a, b) => worth(b) - worth(a));
}

// The value once the exchanges are over: the player may stop, or go on taking.
function settle(brain, state, low, high, depth) {
  let value = evaluate(brain, state);
  if (value >= high || depth === 0) return value;
  low = Math.max(low, value);
  for (const move of capturesFirst(state, legalMoves(state, true))) {
    value = Math.max(value, -settle(brain, play(state, move), -high, -low, depth - 1));
    low = Math.max(low, value);
    if (low >= high) break;
  }
  return value;
}

function search(brain, state, depth, low, high, exchanges) {
  if (isDead(state)) return 0;
  if (depth === 0) return inCheck(state) && !legalMoves(state).length ? -1 : settle(brain, state, low, high, exchanges);
  const moves = legalMoves(state);
  if (!moves.length) return inCheck(state) ? -1 : 0;
  let best = -2;
  for (const move of capturesFirst(state, moves)) {
    best = Math.max(best, -0.999 * search(brain, play(state, move), depth - 1, -high / 0.999, -low / 0.999, exchanges)); // the sooner the better
    low = Math.max(low, best);
    if (low >= high) break;
  }
  return best;
}

// The value of every legal move, looking depth moves ahead (1: only its own), best first. exact: how many of them need their
// exact value. The others may get a value that is too high, but never above those.
export function think(brain, history, depth, exchanges, exact = Infinity) {
  const state = history.at(-1);
  const found = [];
  for (const move of capturesFirst(state, legalMoves(state))) {
    const after = play(state, move);
    const low = found[exact - 1]?.value ?? -2;
    found.push({ move, value: seen(history, history.length, after) ? 0 : -search(brain, after, depth - 1, -2, -low, exchanges) });
    found.sort((a, b) => b.value - a.value);
  }
  return found;
}

// What each piece brings to the player about to move: how much the value drops when it is taken off the board.
export function weigh(brain, state) {
  const whole = evaluate(brain, state);
  return Array.from({ length: 64 }, (_, square) => {
    if (!state[square]) return 0;
    const without = state.slice();
    without[square] = 0;
    return whole - evaluate(brain, without);
  });
}
