import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bendAt } from '../src/demos/maze/bend.js';
import { LENGTH } from '../src/demos/maze/game.js';
import { Learner } from '../src/demos/maze/learner.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

test('the website learns exactly the same table as the training', () => {
  for (const [name, tables] of Object.entries(read('./maze-tables.json'))) {
    const learner = new Learner(read(`../src/data/mazes/${name}.json`));
    for (const [game, table] of Object.entries(tables)) {
      learner.goTo(Number(game));
      while (!learner.maze.done) learner.step();
      assert.deepEqual([...learner.table], table.flat(), `${name}, game ${game}`);
    }
  }
});

test('every training ends on the shortest way', () => {
  const files = readdirSync(new URL('../src/data/mazes/', import.meta.url));
  assert.equal(files.length, 9);
  for (const file of files) {
    const training = read(`../src/data/mazes/${file}`);
    const { maze, lengths, moves } = new Learner(training);
    assert.equal(lengths.length, 200);
    assert.equal(lengths.reduce((sum, steps) => sum + steps), moves.length);
    assert.equal(lengths.at(-1), training.shortest);
    assert.ok(lengths[0] > 5 * training.shortest);
    // The number is right: a search that knows the whole maze does not do better.
    const far = new Map([[0, 0]]);
    for (const [square, steps] of far) {
      for (const move of maze.open[square]) {
        const next = square + [-maze.size, 1, maze.size, -1][move];
        if (!far.has(next)) far.set(next, steps + 1);
      }
    }
    assert.equal(far.get(maze.exit), training.shortest);
  }
});

test('the snake keeps its last squares, and its body never jumps', () => {
  const { maze, moves } = new Learner(read('../src/data/mazes/8-1.json'));
  maze.reset();
  const cells = () => maze.trail.map((square) => [square % maze.size, Math.floor(square / maze.size)]);
  let before = null;
  for (const move of moves.subarray(0, 600)) {
    const from = maze.square;
    maze.step(move);
    assert.equal(maze.trail[0], maze.square);
    assert.ok(maze.trail.length <= LENGTH + 2);
    if (maze.square === from) continue;
    const path = cells();
    for (let start = 1; start > -0.001; start -= 0.05) {
      const body = [0, 0.5, 1, 1.5, 2, 3, 4].filter((at) => start + at <= path.length - 1).map((at) => bendAt(path, start, start + at));
      before?.forEach(([x, z], n) => body[n] && assert.ok(Math.hypot(x - body[n][0], z - body[n][1]) < 0.16, `${path.join(' ')}, ${start}`));
      before = body;
    }
    if (maze.done) break;
  }
});
