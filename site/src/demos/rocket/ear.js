// Hears three words in a sound: exact copy of listen() and hear() in workshop/train_rocket.py. Change one and you must
// change the other.
//   const ear = createEar(model, 48000);
//   ear.feed(samples, (word) => ...);      as they come, at 48,000 per second. word: 'go', 'left' or 'right'
//   ear.picture, ear.shares                 what the network sees now, and its answer
// The sound must hold nothing above 8,000 hertz: mic.js filters it.
import { createReader, shares } from '../digits/cnn.js';

export const ANSWERS = ['go', 'left', 'right', 'other'];
const RATE = 16000;
export const SIDE = 32; // pitches and moments of a picture
const [FRAME, HOP, FFT] = [640, 480, 1024];
export const LENGTH = FRAME + (SIDE - 1) * HOP;
const [LOW, HIGH] = [120, 7000];
const SILENCE = -6; // the logarithm of FLOOR in Python
const SURE = 0.8;

const HANN = Float64Array.from({ length: FRAME }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / FRAME));
const mel = (hertz) => 2595 * Math.log10(1 + hertz / 700);
const edges = Array.from({ length: SIDE + 2 }, (_, n) => 700 * (10 ** ((mel(LOW) + ((mel(HIGH) - mel(LOW)) * n) / (SIDE + 1)) / 2595) - 1));
export const pitches = edges.slice(1, -1); // in hertz, of each row of a picture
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

// The picture of the last moments: one row per pitch, low ones first, less its mean.
function pictureOf(columns) {
  const mean = columns.flat().reduce((a, b) => a + b) / SIDE ** 2;
  return Float64Array.from({ length: SIDE ** 2 }, (_, n) => columns[n % SIDE][Math.floor(n / SIDE)] - mean);
}

// A whole sound of LENGTH samples at once.
export const listen = (sound) => pictureOf(Array.from({ length: SIDE }, (_, n) => energies(sound, n * HOP)));

export function createEar(model, rate) {
  const silence = () => Array.from({ length: SIDE }, () => Array(SIDE).fill(SILENCE));
  let read = createReader(model);
  let columns = silence();
  let kept = []; // samples not used yet, at RATE
  let at = 0; // place of the next one in what comes in
  let last = 0; // the sample before
  let before = 3;
  const ear = {
    picture: pictureOf(columns),
    shares: [0, 0, 0, 1],
    setModel(next) { read = createReader(next); },
    // After a word, or a pause: what came before must not be heard again.
    forget() {
      columns = silence();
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
      columns.shift();
      columns.push(column);
      ear.picture = pictureOf(columns);
      ear.shares = shares(read(ear.picture).at(-1));
      const best = ear.shares.indexOf(Math.max(...ear.shares));
      const now = ear.shares[best] > SURE ? best : 3;
      if (now !== 3 && now === before) {
        ear.forget();
        heard(ANSWERS[now]);
      } else before = now;
    },
  };
  return ear;
}
