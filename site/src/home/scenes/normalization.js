// NeuroTrain: normalization. One column for each neuron, one row for each example. Batch normalization puts the columns
// back on the same scale, one by one, then layer normalization does it with the rows.
import { BoxGeometry, Color } from 'three';
import { color } from '../../demos/scene.js';
import { closing, copies, high, low, pulse, stand } from './field.js';
import { ease, mix } from './parts.js';

const [COLUMNS, ROWS] = [12, 7];
const HALF = 8.5; // seconds for each kind of normalization

export const still = 4.6;
export const size = 32;
export const light = {};

const noise = () => Math.random() + Math.random() + Math.random() - 1.5; // about normal, spread 0.5

// Same middle and same spread for every list of values.
function normalize(values) {
  const middle = values.reduce((a, b) => a + b) / values.length;
  const spread = Math.sqrt(values.reduce((sum, v) => sum + (v - middle) ** 2, 0) / values.length);
  return values.map((v) => (v - middle) / (spread + 1e-5));
}

export function create({ scene, look }) {
  stand(scene);
  look(size / 2 + 0.7, size / 2 - 1.6, 44, 0.8);
  const neurons = Array.from({ length: COLUMNS }, () => ({ middle: Math.random() * 6 - 2.2, spread: 0.3 + Math.random() * 1.8 }));
  const raw = Array.from({ length: ROWS }, () => {
    const example = noise() * 1.5;
    return neurons.map(({ middle, spread }) => middle + example + spread * 2 * noise());
  });
  const columns = neurons.map((_, c) => normalize(raw.map((row) => row[c])));
  const batch = raw.map((row, r) => row.map((_, c) => columns[c][r]));
  const layer = raw.map(normalize);
  const bars = copies(scene, new BoxGeometry(1, 1, 1), COLUMNS * ROWS, { roughness: 0.7 });
  const [tint, bright] = [new Color(), color('--sun')];

  return (seconds) => {
    const t = seconds % HALF;
    const byRow = Math.floor(seconds / HALF) % 2 === 1;
    const open = closing(t, HALF);
    raw.forEach((row, r) => row.forEach((value, c) => {
      const start = 1.3 + (byRow ? r * 0.6 : c * 0.35);
      const now = mix(value, (byRow ? layer : batch)[r][c], open * ease(t, start, start + 0.4));
      const height = Math.max(0.15, 2.6 + now * 0.85);
      tint.copy(low).lerp(high, Math.min(1, height / 5)).lerp(bright, 0.6 * pulse(t, start, 0.9));
      bars.put(r * COLUMNS + c, size / 2 + (c - (COLUMNS - 1) / 2) * 2.6, height / 2, size / 2 + (r - (ROWS - 1) / 2) * 2.6, [1.9, height, 1.9], tint);
    }));
    bars.done();
  };
}
