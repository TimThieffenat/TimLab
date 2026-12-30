// The cats and mice trained by workshop/train_chase.py: three of each, at several points of the training.
import data from '../../data/timelines/chase.json';
import { labels } from '../parkour/labels.js';

// layers: hidden ones, with their number of neurons. stages: generations shown. lines: cats, and as many mice, that grew up together.
export const { stages, lines } = data;
export const SIDES = ['cat', 'mouse'];
// Those of Parkour, with the hands in the middle and the other player at the end.
const INPUTS = [
  ...labels.inputs.slice(0, 42), 'Held block ahead', 'Held block aside', 'Held block height', ...labels.inputs.slice(42),
  'Rival ahead', 'Rival aside', 'Rival close', 'Rival height',
];
// A mouse that nobody guides has no target: it sees these instead.
const FREE = INPUTS.with(5, 'Center distance').with(6, 'Head start left').with(7, 'Cat speed').with(8, 'Cat speed aside').with(9, 'Center ahead').with(10, 'Center aside');
export const inputsOf = (side, { guided }) => (side && !guided ? FREE : INPUTS);
export const OUTPUTS = [...labels.outputs, 'Block ahead', 'Block aside', 'Block down'];
export const FAMILIES = [5, 4, 4, 24, 5, 3, 32, 4];

// A network in the format of NeuroTrain, from its weights in a row: each neuron with its bias at the end.
export function brainOf(side, stage, line, from = data) {
  const weights = from[SIDES[side]][stage][line];
  const sizes = [INPUTS.length, ...from.layers, OUTPUTS.length];
  let at = 0;
  const layer = (entries, out) => {
    const rows = Array.from({ length: out }, () => weights.slice(at, (at += entries + 1)));
    return [
      { type: 'Linear', in_features: entries, out_features: out, weight: Array.from({ length: entries }, (_, i) => rows.map((row) => row[i])), bias: rows.map((row) => row[entries]) },
      { type: 'Activation', name: 'tanh' },
    ];
  };
  return { layers: sizes.slice(1).flatMap((size, n) => layer(sizes[n], size)) };
}

// The % of rounds that a cat wins against a mouse, each given as [stage, line].
export const catches = ([catStage, cat], [mouseStage, mouse], from = data) => from.catches[catStage * lines + cat][mouseStage * lines + mouse];
