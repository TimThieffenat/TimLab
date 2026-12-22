// The flocks of the genetic algorithm. A bird is one row of numbers: all the weights of its network, in the order of NeuroTrain.
import timeline from '../../data/timelines/flappy.json';

// Gates passed by the best birds of a generation, on average.
export const average = ({ gates }, count) => gates.slice(0, count).reduce((sum, value) => sum + value, 0) / count;
export { timeline }; // one entry per generation shown: { generation, gates, model, genomes }, best bird first; gates: how many each one passes

// The network of one bird, in the format of NeuroTrain. Only the weights differ from the model of the best one.
export function brainOf({ model, genomes }, bird) {
  const row = genomes[bird];
  let at = 0;
  const take = (count) => row.slice(at, (at += count));
  return {
    ...model,
    layers: model.layers.map((layer) => layer.type !== 'Linear' ? layer : {
      ...layer,
      weight: Array.from({ length: layer.in_features }, () => take(layer.out_features)),
      bias: take(layer.out_features),
    }),
  };
}

// How close every bird is to the last champion, from 0 to 1: birds take its color as they become like it.
const goal = timeline.at(-1).genomes[0];
const distance = (genome) => Math.sqrt(genome.reduce((sum, weight, n) => sum + (weight - goal[n]) ** 2, 0));
const far = Math.max(...timeline[0].genomes.map(distance));
export const likeness = ({ genomes }) => genomes.map((genome) => Math.max(0, 1 - distance(genome) / far));
