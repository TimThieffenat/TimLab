// Snake rules: exact copy of workshop/games/snake.py. Change one and you must change the other.
// Only here, snake.walls can close some cells, row by row: 0, or WALL where nothing can go (demos/aquarium/room.js).

export const SIZE = 12;
export const WALL = 1e6;
const HUNGER = 2; // it starves after this many boards of moves without an apple
const MOVES = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // the order of snake.py: it decides between two paths as short
const TURNS = [0, 1, 3]; // straight on, right, left

const same = (a, b) => a[0] === b[0] && a[1] === b[1];

export class Snake {
  // size: cells per side, 6 or more. vision: how many cells around its head the AI sees, 0 for the whole board.
  constructor(rng = Math.random, { size = SIZE, vision = 0 } = {}) {
    this.rng = rng;
    this.size = size;
    this.vision = vision;
    const x = Math.floor(size / 2) - 1;
    this.body = [0, 1, 2].map((n) => [x - n, x + 1]); // head first
    this.direction = 1;
    this.score = 0;
    this.hunger = 0;
    this.done = false;
    this.placeFood();
  }

  placeFood() {
    const free = [];
    const taken = new Set(this.body.map(([x, y]) => y * this.size + x));
    this.walls?.forEach((wall, cell) => { if (wall) taken.add(cell); });
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (!taken.has(y * this.size + x)) free.push([x, y]);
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
    return x < 0 || y < 0 || x >= this.size || y >= this.size || Boolean(this.walls?.[y * this.size + x])
      || this.body.slice(0, -1).some((cell) => same(cell, [x, y]));
  }

  // What moving to a cell leads to, within sight: steps to the apple if the snake can get out after eating it,
  // steps to a way out, free cells within reach.
  // A way out is the tail, which moves away as the snake follows it, or anywhere out of sight.
  // Without one the snake is locked in. The steps are 0 when there is no way.
  explore(start) {
    // Cells are numbered row by row, and kept in flat arrays: the largest boards have thousands of them.
    const at = ([x, y]) => y * this.size + x;
    const food = this.food ? at(this.food) : -1;
    const body = [start, ...this.body].map(at);
    if (body[0] !== food) body.pop();
    const { wayOut, count } = this.reach(body);
    if (body[0] === food) return [wayOut && 1, wayOut, count];
    if (!wayOut || food < 0) return [0, wayOut, count];
    const { steps, before } = this.reach(body, true);
    if (!steps[food]) return [0, wayOut, count];
    const path = [food]; // the snake as it will be once the apple is eaten
    while (path.at(-1) !== body[0]) path.push(before[path.at(-1)]);
    const fed = [...path, ...body.slice(1)].slice(0, body.length + 1);
    return [this.reach(fed).wayOut ? steps[food] : 0, wayOut, count];
  }

  // Spreads from the head of a body to the free cells in sight. steps: to each cell, 0 where it has not been.
  // before: the cell before each. wayOut: steps to a way out. moving: also uses the cells that the body will have left by then.
  reach(body, moving = false) {
    const { size } = this;
    const sight = this.vision ** 2 || Infinity;
    const [headX, headY] = this.body[0];
    const leaves = this.walls ? Int32Array.from(this.walls) : new Int32Array(size * size); // steps before each cell is free
    for (let i = body.length - 1; i >= 0; i--) leaves[body[i]] = body.length - 1 - i;
    const tail = body.at(-1);
    const steps = new Int32Array(size * size);
    const before = new Int32Array(size * size);
    const queue = new Int32Array(size * size);
    let count = 1;
    queue[0] = body[0];
    steps[body[0]] = 1;
    let wayOut = body.length >= size * size ? 1 : 0;
    for (let i = 0; i < count; i++) { // the queue grows during the loop
      const cell = queue[i];
      const x = cell % size;
      const y = (cell - x) / size;
      for (let way = 0; way < 4; way++) { // no list made here: this runs millions of times per second on the largest boards
        const nx = x + AROUND[way][0];
        const ny = y + AROUND[way][1];
        const near = ny * size + nx;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size || steps[near]) continue;
        if (leaves[near] > (moving ? steps[cell] - 1 : 0)) continue;
        if ((nx - headX) ** 2 + (ny - headY) ** 2 > sight) {
          wayOut = size * size + 1;
          continue;
        }
        steps[near] = steps[cell] + 1;
        before[near] = cell;
        queue[count++] = near;
        if (near === tail) wayOut = Math.max(wayOut, steps[near]);
      }
    }
    return { steps, before, wayOut, count };
  }

  // What the AI sees, 18 numbers from 0 to 1: see observe() in snake.py, and labels.js for their names.
  observe() {
    const cells = this.size * this.size - (this.walls?.reduce((sum, wall) => sum + (wall > 0), 0) ?? 0);
    const turns = TURNS.map((turn) => this.nextHead((this.direction + turn) % 4));
    const danger = turns.map((cell) => this.isDeadly(cell));
    const found = turns.map((cell, i) => (danger[i] ? [0, 0, 0] : this.explore(cell)));
    const [apple, out, room] = [0, 1, 2].map((n) => found.map((values) => values[n]));
    const shortest = Math.min(...apple.filter(Boolean));
    const longest = Math.max(...out);
    const [x, y] = this.body[0];
    const [fx, fy] = this.food ?? [x, y];
    const [dx, dy] = MOVES[this.direction];
    const ahead = (fx - x) * dx + (fy - y) * dy;
    const right = (fy - y) * dx - (fx - x) * dy;
    return [
      ...danger,
      ...apple.map((steps) => (steps ? 2 ** (shortest - steps) : 0)),
      ...out.map((steps) => (steps ? 0.5 + 0.5 * 2 ** Math.max(steps - longest, -50) : 0)),
      ...room.map((count) => Math.min(count / (cells - this.body.length + 1), 1)),
      ahead > 0, right > 0, ahead < 0, right < 0,
      this.body.length / cells, this.hunger / (HUNGER * cells),
    ].map(Number);
  }

  step(action) {
    this.direction = (this.direction + TURNS[action]) % 4;
    const head = this.nextHead(this.direction);
    this.hunger++;
    if (this.isDeadly(head) || this.hunger > HUNGER * this.size * this.size) {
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
