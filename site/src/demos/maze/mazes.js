// The mazes and their recorded trainings, written by workshop/train_maze.py: { size, shortest, open, count, moves }.
const files = import.meta.glob('../../data/mazes/*.json', { eager: true, import: 'default' });
const all = Object.keys(files).sort().map((path) => files[path]);

export const SIZES = [...new Set(all.map(({ size }) => size))].sort((a, b) => a - b);
export const mazesOf = (size) => all.filter((maze) => maze.size === size);
export const STAGES = [1, 5, 20, 50, 100, 200]; // games shown as choices
