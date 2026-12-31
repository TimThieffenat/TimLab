// The six networks of the page, one for each sight, from src/data/timelines/snake. A name is <vision>-<neurons>:
// 1-32 sees 1 cell around its head and has a hidden layer of 32 neurons. A vision of 0 is the whole board, and
// 0 neurons is no hidden layer: what it sees leads straight to its moves.
// All of them trained on boards of 8 by 8 and 12 by 12, and play on any board. Their scores come from 12 by 12.
export const NETWORKS = ['1-32', '2-32', '3-32', '5-32', '10-32', '0-0'];

export const BOARDS = [8, 12, 16, 32, 64, 100]; // cells per side
export const TRAINED_ON = 12; // the board of the scores

export const visionOf = (network) => Number(network.split('-')[0]);
