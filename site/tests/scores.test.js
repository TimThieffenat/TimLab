// The scores: one line for each player and each AI, the best first.
import assert from 'node:assert/strict';
import test from 'node:test';
import { adopt, ranking, record, rename, save } from '../src/demos/scores.js';

const lines = (board) => ranking(board).map(({ place, name, ai, score }) => [place, ai ? ai[1].n : name, score]);
const ai = (n) => ['AI, {n} generations', { n }];

test('the best score of each one, the highest first', () => {
  save('highway', { score: 3 });
  save('highway', { score: 5, ai: ai(100) });
  save('highway', { score: 2 });
  save('highway', { score: 4, ai: ai(100) });
  save('highway', { score: 1, ai: ai(0) });
  save('highway', { score: 0, ai: ai(50) });
  assert.deepEqual(lines('highway'), [[1, 100, 5], [2, '', 3], [3, 0, 1]]);
});

test('a time is best when it is the lowest, and fewer moves separate equal scores', () => {
  for (const score of [30, 25.5, 41]) save('bullseye forest', { score });
  save('bullseye forest', { score: 28, ai: ai(170) });
  assert.deepEqual(lines('bullseye forest'), [[1, '', 25.5], [2, 170, 28]]);
  save('snake 12', { score: 141, less: 3000, ai: ai(500) });
  save('snake 12', { score: 141, less: 2000 });
  assert.deepEqual(lines('snake 12'), [[1, '', 141], [2, 500, 141]]);
});

test('an old record only counts when the visitor has no score yet', () => {
  adopt('highway', () => 9);
  adopt('rocket', (old) => old); // there was none
  assert.equal(record('rocket'), 0);
  adopt('rocket', () => 7);
  assert.equal(record('rocket'), 7);
  assert.equal(save('rocket', { score: 6 }), false);
  assert.deepEqual(lines('highway')[1], [2, '', 3]);
  assert.deepEqual(lines('rocket'), [[1, '', 7]]);
});

test('the first name takes the scores without one, the next one starts its own', () => {
  rename('Ada');
  assert.deepEqual(lines('highway')[1], [2, 'Ada', 3]);
  rename('Bob');
  save('highway', { score: 8 });
  assert.deepEqual(lines('highway'), [[1, 'Bob', 8], [2, 100, 5], [3, 'Ada', 3], [4, 0, 1]]);
});

test('ten lines, and the visitor wherever they are', () => {
  for (let n = 1; n <= 12; n++) save('flappy', { score: 10 + n, ai: ai(n) });
  save('flappy', { score: 1 });
  assert.equal(ranking('flappy').length, 11);
  assert.equal(ranking('flappy').at(-1).place, 13);
});
