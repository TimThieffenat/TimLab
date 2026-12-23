// Maze rules, the same as workshop/games/maze.py. The walker only knows which square it is on, and a wall costs a step.
export const MOVES = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left
export const STEP_MS = 120;
const STEP_COST = 0.001;

export class Maze {
  // open: for each square, row after row, the moves that no wall stops, such as "12".
  constructor({ size, open }) {
    this.size = size;
    this.open = open;
    this.exit = size * size - 1;
    this.reset();
  }

  reset() {
    this.square = 0;
    this.steps = 0;
  }

  get done() {
    return this.square === this.exit;
  }

  // Plays one move and returns its reward.
  step(move) {
    this.steps++;
    if (this.open[this.square].includes(String(move))) this.square += MOVES[move][0] + MOVES[move][1] * this.size;
    return this.done ? 1 : -STEP_COST;
  }
}
