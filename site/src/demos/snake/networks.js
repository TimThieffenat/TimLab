// The networks of src/data/timelines/snake. A file name tells what is inside, <vision>-<neurons>.json:
// 1-32x32.json sees 1 cell around its head and has two hidden layers of 32 neurons. A vision of 0 is the whole board.
// All of them trained on boards of 8 by 8 and 12 by 12, and play on any board. Their scores come from 12 by 12.

export const BOARDS = [8, 12, 16, 32, 64, 100]; // cells per side
export const TRAINED_ON = 12; // the board of the scores

export const CHOICES = [
  { name: 'vision', legend: 'Vision', say: (value, t) => (value === '0' ? t('All') : t(value === '1' ? '1 cell' : '{n} cells', { n: value })) },
  { name: 'layers', legend: 'Hidden layers', say: String },
  { name: 'neurons', legend: 'Neurons per layer', say: String },
];

// Returns nothing for a file with another kind of name.
export function describe(path) {
  const [, vision, hidden] = path.match(/(?:^|\/)(\d+)-(\d+(?:x\d+)*)\.json$/) ?? [];
  if (!hidden) return;
  const layers = hidden.split('x');
  const same = layers.every((size) => size === layers[0]);
  return { path, vision, layers: String(layers.length), neurons: same ? layers[0] : layers.join(' + ') };
}

// Every value of a choice, smallest first. The whole board is the largest vision.
export function optionsOf(networks, name) {
  const rank = (value) => (name === 'vision' && value === '0' ? Infinity : parseInt(value));
  return [...new Set(networks.map((network) => network[name]))].sort((a, b) => rank(a) - rank(b) || a.length - b.length);
}

// The network that keeps the most of the wanted choices, starting with the one just changed.
export function closest(networks, wanted, changed) {
  const kept = (network) => CHOICES.reduce((sum, { name }) => sum + (network[name] === wanted[name]) * (name === changed ? 10 : 1), 0);
  return networks.reduce((best, network) => (kept(network) > kept(best) ? network : best));
}
