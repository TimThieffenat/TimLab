// Snake rules: exact copy of workshop/games/snake.py. Change one and you must change the other.

export const SIZE = 12;
const MOVES = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left
const TURNS = [0, 1, 3]; // straight on, right, left

const same = (a, b) => a[0] === b[0] && a[1] === b[1];

export class Snake {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.body = [[5, 6], [4, 6], [3, 6]]; // head first
    this.direction = 1;
    this.score = 0;
    this.hunger = 0;
    this.done = false;
    this.placeFood();
  }

  placeFood() {
    const free = [];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (!this.body.some((cell) => same(cell, [x, y]))) free.push([x, y]);
      }
    }
    this.food = free.length ? free[Math.floor(this.rng() * free.length)] : null;
  }

  nextHead(direction) {
    const [dx, dy] = MOVES[direction];
    return [this.body[0][0] + dx, this.body[0][1] + dy];
  }

  isDeadly([x, y]) {
    // The tail moves at the same time as the head, so its cell is free.
    return x < 0 || y < 0 || x >= SIZE || y >= SIZE
      || this.body.slice(0, -1).some((cell) => same(cell, [x, y]));
  }

  observe() {
    const d = this.direction;
    const [x, y] = this.body[0];
    const [fx, fy] = this.food ?? [x, y];
    return [
      ...TURNS.map((turn) => this.isDeadly(this.nextHead((d + turn) % 4))),
      ...MOVES.map((_, i) => d === i),
      fx < x, fx > x, fy < y, fy > y,
    ].map(Number);
  }

  step(action) {
    this.direction = (this.direction + TURNS[action]) % 4;
    const head = this.nextHead(this.direction);
    this.hunger++;
    if (this.isDeadly(head) || this.hunger > SIZE * SIZE) {
      this.done = true;
      return -1;
    }
    this.body.unshift(head);
    if (!this.food || !same(head, this.food)) {
      this.body.pop();
      return 0;
    }
    this.score++;
    this.hunger = 0;
    this.placeFood();
    this.done = this.food === null; // full grid: the game is won
    return 1;
  }
}
