// Thinks beside the page, which stays smooth meanwhile. Receives { id, kind, games, history, depth }, answers { id, moves, weight }:
// every legal move with its value, best first, and what each piece brings, one number per square.
import { readWeights, think, weigh } from './networks.js';

const EXCHANGES = 3; // captures followed after the last move, as in the tournament of workshop/train_chess.py
const files = import.meta.glob('../../data/chess/*-*.json', { import: 'default' });
const brains = {};

const load = (kind, games) => (brains[`${kind}-${games}`] ??= files[`../../data/chess/${kind}-${games}.json`]().then(({ weights }) => ({ kind, weights: readWeights(weights) })));

onmessage = async ({ data: { id, kind, games, history, depth } }) => {
  const brain = await load(kind, games);
  postMessage({ id, moves: think(brain, history, depth, EXCHANGES, 6), weight: weigh(brain, history.at(-1)) });
};
