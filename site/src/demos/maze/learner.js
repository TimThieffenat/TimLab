// Plays a recorded training again. workshop/train_maze.py sends the moves, and the rule of NeuroTrain
// (Reinforcement/q_learning.py) turns them back into the same table: tests/maze.test.js checks it to the last digit.
import { Maze } from './game.js';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; // each one holds three moves
const LEARNING_RATE = 0.5;
const DISCOUNT = 0.98;

// "moves" is the text of a file of data/mazes/, "count" the number of moves in it.
export function unpack({ moves, count }) {
  const list = new Uint8Array(moves.length * 3);
  for (let n = 0; n < moves.length; n++) {
    const three = LETTERS.indexOf(moves[n]);
    list.set([three >> 4, (three >> 2) & 3, three & 3], 3 * n);
  }
  return list.subarray(0, count);
}

export class Learner {
  constructor(training) {
    this.maze = new Maze(training);
    this.moves = unpack(training);
    // Steps of each game: what the numbers under the choices show.
    this.lengths = [];
    for (const move of this.moves) {
      this.maze.step(move);
      if (!this.maze.done) continue;
      this.lengths.push(this.maze.steps);
      this.maze.reset();
    }
    this.goTo(1);
  }

  // The start of a game, knowing what the games before have taught.
  goTo(game) {
    this.table = new Float64Array(4 * this.maze.size ** 2);
    this.at = 0;
    this.game = 1;
    this.maze.reset();
    while (this.game < game) {
      this.step();
      if (this.maze.done) this.next();
    }
  }

  // After the exit, back to the start.
  next() {
    this.game++;
    this.maze.reset();
  }

  // The best number of a square: above 0, a way out is known from there. Below, only wasted steps. 0: never tried.
  value(square) {
    const { table } = this;
    const n = 4 * square;
    return Math.max(table[n], table[n + 1], table[n + 2], table[n + 3]);
  }

  // Plays the next move and learns from it. Returns the move.
  step() {
    const { maze, table } = this;
    const move = this.moves[this.at++];
    const cell = 4 * maze.square + move;
    const reward = maze.step(move);
    const goal = maze.done ? reward : reward + DISCOUNT * this.value(maze.square);
    table[cell] += LEARNING_RATE * (goal - table[cell]);
    return move;
  }
}
