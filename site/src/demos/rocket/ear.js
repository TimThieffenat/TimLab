// Hears three words in a sound: exact copy of listen() and hear() in workshop/train_rocket.py. Change one and you must
// change the other.
//   const ear = createEar(model, 48000);
//   ear.feed(samples, (word) => ...);      as they come, at 48,000 per second. word: 'go', 'left' or 'right'
//   ear.steps, ear.shares                   what went through the network lately, the newest last, and its answer now
// The sound must hold nothing above 8,000 hertz: mic.js filters it.
import { shares } from '../digits/cnn.js';
import { predict } from '../neurotrain.js';

export const ANSWERS = ['go', 'left', 'right', 'other'];
const RATE = 16000;
export const PITCHES = 32;
export const KEPT = 100; // moments in ear.steps: 3 seconds
const [FRAME, HOP, FFT] = [640, 480, 1024];
export const STEP = HOP / RATE; // seconds between two moments
const [LOW, HIGH] = [120, 7000];
const SLOW = 0.03; // how fast the usual loudness follows the sound
export const SURE = 0.6;

const HANN = Float64Array.from({ length: FRAME }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / FRAME));
const mel = (hertz) => 2595 * Math.log10(1 + hertz / 700);
const edges = Array.from({ length: PITCHES + 2 }, (_, n) => 700 * (10 ** ((mel(LOW) + ((mel(HIGH) - mel(LOW)) * n) / (PITCHES + 1)) / 2595) - 1));
export const pitches = edges.slice(1, -1); // in hertz, low ones first
const FILTERS = edges.slice(2).map((end, band) => {
  const [start, top] = edges.slice(band);
  return Array.from({ length: FFT / 2 + 1 }, (_, n) => (n * RATE) / FFT)
    .map((hertz, n) => [n, Math.min((hertz - start) / (top - start), (end - hertz) / (end - top))])
    .filter(([, share]) => share > 0);
});

// The energy of each frequency of a frame, with the fast Fourier transform.
const [re, im] = [new Float64Array(FFT), new Float64Array(FFT)];
function energies(sound, from) {
  const bits = Math.log2(FFT);
  re.fill(0);
  im.fill(0);
  for (let n = 0; n < FRAME; n++) {
    let mirror = 0;
    for (let bit = 0; bit < bits; bit++) if (n & (1 << bit)) mirror |= FFT >> (bit + 1);
    re[mirror] = sound[from + n] * HANN[n];
  }
  for (let size = 2; size <= FFT; size *= 2) {
    for (let k = 0; k < size / 2; k++) {
      const [c, s] = [Math.cos((2 * Math.PI * k) / size), -Math.sin((2 * Math.PI * k) / size)];
      for (let a = k; a < FFT; a += size) {
        const b = a + size / 2;
        const [x, y] = [re[b] * c - im[b] * s, re[b] * s + im[b] * c];
        [re[b], im[b]] = [re[a] - x, im[a] - y];
        re[a] += x;
        im[a] += y;
      }
    }
  }
  return FILTERS.map((filter) => Math.log10(filter.reduce((sum, [n, share]) => sum + ((re[n] ** 2 + im[n] ** 2) / FRAME) * share, 0) + 1e-6));
}

// Each moment less the usual loudness, so that speaking louder changes little.
function leveler() {
  let usual;
  return (column) => {
    const mean = column.reduce((a, b) => a + b) / PITCHES;
    usual ??= mean;
    usual += SLOW * (mean - usual);
    return column.map((value) => value - usual);
  };
}

// A whole sound at once, one row per moment.
export function listen(sound) {
  const level = leveler();
  return Array.from({ length: Math.floor((sound.length - FRAME) / HOP) + 1 }, (_, n) => level(energies(sound, n * HOP)));
}

// The GRU of NeuroTrain (Core/recurrent.py), then its answers. One call per moment, with the memory of the one before.
export function createNetwork({ layers: [gru, last] }) {
  const both = (name, sound, memory) => {
    const [a, b] = [predict({ layers: [gru[`${name}_input`]] }, sound), predict({ layers: [gru[`${name}_memory`]] }, memory)];
    return a.map((value, n) => value + b[n]);
  };
  const gate = (value) => 1 / (1 + Math.exp(-value));
  return {
    size: gru.hidden_size,
    read(sound, memory) {
      const update = both('update', sound, memory).map(gate);
      const reset = both('reset', sound, memory).map(gate);
      const fresh = both('new', sound, memory.map((value, n) => reset[n] * value)).map(Math.tanh);
      const state = memory.map((value, n) => value + update[n] * (fresh[n] - value));
      const scores = predict({ layers: [last] }, state);
      return { sound, old: memory, state, kept: update.map((value) => 1 - value), reset, scores, shares: shares(scores) };
    },
  };
}

export function createEar(model, rate) {
  let network = createNetwork(model);
  let memory; // what the network keeps from one moment to the next
  const level = leveler();
  let kept = []; // samples not used yet, at RATE
  let at = 0; // place of the next one in what comes in
  let last = 0; // the sample before
  let before = 3;
  const ear = {
    // One for each moment: { sound, old, state, kept, reset, shares }. sound: what goes in, one number per pitch. old and state: the memory before and after it, from -1 to 1.
    // kept and reset: the two gates, from 0 to 1: how much of each number of the memory it kept, and how much it used to imagine a new one.
    steps: [],
    shares: [0, 0, 0, 1],
    setModel(next) {
      network = createNetwork(next);
      ear.forget();
    },
    // After a word: what came before must not be heard again.
    forget() {
      memory = Array(network.size).fill(0);
      before = 3;
    },
    feed(samples, heard) {
      // From the pace of the microphone to RATE, on a line between two samples.
      for (; at < samples.length; at += rate / RATE) {
        const n = Math.floor(at);
        const from = n ? samples[n - 1] : last;
        kept.push(from + (samples[n] - from) * (at - n));
      }
      at -= samples.length;
      last = samples.at(-1);
      while (kept.length >= FRAME) {
        ear.look(energies(kept, 0), heard);
        kept = kept.slice(HOP);
      }
    },
    // One more moment: the energy of each pitch.
    look(column, heard) {
      const step = network.read(level(column), memory);
      memory = step.state;
      ear.steps = [...ear.steps, step].slice(-KEPT);
      ear.shares = step.shares;
      const best = ear.shares.indexOf(Math.max(...ear.shares));
      const now = ear.shares[best] > SURE ? best : 3;
      if (now !== 3 && now === before) {
        ear.forget();
        heard(ANSWERS[now]);
      } else before = now;
    },
  };
  ear.forget();
  return ear;
}
