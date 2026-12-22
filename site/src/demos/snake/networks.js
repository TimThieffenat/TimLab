// The networks of src/data/timelines/snake. A file name tells what is inside, <board>-<vision>-<neurons>.json:
// 12-1-32x32.json plays on a board of 12 by 12, sees 1 cell around its head, and has two hidden layers of 32 neurons.
// A vision of 0 is the whole board.

const cells = (value) => `${value} × ${value}`;

export const CHOICES = [
  { name: 'board', legend: 'Board', say: cells },
  { name: 'vision', legend: 'Vision', say: (value) => (value === '0' ? 'Whole board' : value === '1' ? '1 cell' : `${value} cells`) },
  { name: 'layers', legend: 'Hidden layers', say: String },
  { name: 'neurons', legend: 'Neurons per layer', say: String },
];

export function describe(path) {
  const [board, vision, hidden] = path.split('/').at(-1).replace('.json', '').split('-');
  const layers = hidden.split('x');
  const same = layers.every((size) => size === layers[0]);
  return { path, board, vision, layers: String(layers.length), neurons: same ? layers[0] : layers.join(' + ') };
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
