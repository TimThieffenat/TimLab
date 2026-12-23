import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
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
