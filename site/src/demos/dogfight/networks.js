// The pilots trained by workshop/train_dogfight.py, at several points of one training.
import data from '../../data/timelines/dogfight.json';
import { INPUTS, OUTPUTS } from './game.js';

// stages: generations shown. wins[a][b]: % of rounds that stage a wins against stage b.
export const { stages, wins } = data;
export const FAMILIES = [8, 2, 3, 2, 5, 4]; // own flight, ground ahead, zone, gun and health, where the rival is, where it goes
export const names = { inputs: INPUTS, outputs: OUTPUTS, families: FAMILIES };

// A network in the format of NeuroTrain, from its weights in a row: the weights of a layer, a row per input, then its biases.
export function brainOf(stage) {
  const weights = data.models[stage];
  const sizes = [INPUTS.length, ...data.layers, OUTPUTS.length];
  let at = 0;
  return {
    layers: sizes.slice(1).flatMap((out, n) => {
      const weight = Array.from({ length: sizes[n] }, () => weights.slice(at, (at += out)));
      return [{ type: 'Linear', in_features: sizes[n], out_features: out, weight, bias: weights.slice(at, (at += out)) }, { type: 'Activation', name: 'tanh' }];
    }),
  };
}
