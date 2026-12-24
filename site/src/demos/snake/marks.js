// Where each input and output of the network is on the board. game is the board that the network has just seen.
const TURNS = [0, 1, 3]; // straight on, right, left, as in game.js

export function marks({ output, index }, game) {
  const place = ([x, y]) => [x + 0.5, 0.4, y + 0.5];
  const flat = ([x, y]) => [x + 0.5, 0.02, y + 0.5];
  const head = place(game.body[0]);
  const turn = (way) => game.nextHead((game.direction + way) % 4);
  if (output) return [{ line: [head, place(turn(TURNS[index]))], arrow: true }];
  if (index < 12) {
    const cell = turn(TURNS[index % 3]);
    const wall = game.isDeadly(cell);
    if (index < 3 || wall) return [{ line: [head, place(cell)], dot: true, lost: !wall }, { floor: [flat(cell)], lost: !wall }];
    // The same search as explore() in game.js, to show the way it has found.
    const { size } = game;
    const at = ([x, y]) => y * size + x;
    const spot = (n) => [n % size, Math.floor(n / size)];
    const body = [cell, ...game.body].map(at);
    if (!game.food || body[0] !== at(game.food)) body.pop();
    const apple = index < 6;
    const { steps, before } = game.reach(body, apple);
    if (index > 8) return [{ floor: Array.from(steps.keys()).filter((n) => steps[n]).map((n) => flat(spot(n))) }];
    const goal = apple ? game.food && at(game.food) : body.at(-1);
    if (goal === null || !steps[goal]) return [{ line: [head, place(cell)], arrow: true, lost: true }];
    const path = [goal];
    while (path.at(-1) !== body[0]) path.push(before[path.at(-1)]);
    return [{ line: [head, ...path.reverse().map((n) => place(spot(n)))], arrow: true }];
  }
  if (index < 16) {
    if (!game.food) return [{ ring: head, size: 0.7 }];
    // From the head to the apple, along this side only.
    const [dx, dy] = turn((index - 12) % 4).map((value, axis) => value - game.body[0][axis]);
    const far = Math.max(0, (game.food[0] - game.body[0][0]) * dx + (game.food[1] - game.body[0][1]) * dy);
    return [{ line: [head, [head[0] + dx * (far || 1), 0.4, head[2] + dy * (far || 1)]], arrow: true, lost: !far }, { ring: place(game.food), size: 0.6, lost: !far }];
  }
  if (index === 16) return [{ line: game.body.map(place), wide: 0.4 }];
  return [{ ring: head, size: 0.9, share: game.hunger / (2 * game.size * game.size) }]; // it starves when the ring is full
}
