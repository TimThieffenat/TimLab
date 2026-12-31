// Chess: the games played in Python by workshop/test_chess.py must go the same way here, and the networks think the same.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Chess, fromOf, inCheck, legalMoves, play, start, toOf } from '../src/demos/chess/game.js';
import { nameOf } from '../src/demos/chess/labels.js';
import { evaluate, readWeights, think, weigh } from '../src/demos/chess/networks.js';

const { games, brains } = JSON.parse(readFileSync(new URL('chess-games.json', import.meta.url)));
const historyOf = (moves) => moves.reduce((history, move) => [...history, play(history.at(-1), move)], [start()]);
const move = (from, to) => 'abcdefgh'.indexOf(from[0]) + 8 * (from[1] - 1) + 64 * ('abcdefgh'.indexOf(to[0]) + 8 * (to[1] - 1));
// Moves written as on a board, the ones of black turned around.
const playAll = (text) => {
  const game = new Chess();
  text.split(' ').forEach((pair, n) => game.play(move(pair.slice(0, 2), pair.slice(2)) ^ (n % 2 ? 56 + 64 * 56 : 0)));
  return game;
};

test('the same games as in Python', () => {
  for (const { moves, state, legal, check } of games) {
    const last = historyOf(moves).at(-1);
    assert.deepEqual([...last], state);
    assert.deepEqual(legalMoves(last).sort((a, b) => a - b), legal);
    assert.equal(inCheck(last), check);
  }
});

test('the networks think as in Python', () => {
  const near = (a, b, name) => assert.ok(Math.abs(a - b) < 1e-4, `${name}: ${a}, not ${b}`);
  for (const { kind, weights, values, thought } of brains) {
    const brain = { kind, weights: readWeights(weights) };
    games.forEach(({ moves }, n) => near(evaluate(brain, historyOf(moves).at(-1)), values[n], kind));
    const found = new Map(think(brain, historyOf(games[0].moves.slice(0, 20)), 2, 3).map(({ move, value }) => [move, value]));
    assert.equal(found.size, thought.length);
    for (const [one, value] of thought) near(found.get(one), value, `${kind}, move ${one}`);
    assert.equal(weigh(brain, start()).filter(Boolean).length, 32);
  }
});

test('games end as they should', () => {
  const mate = playAll('f2f3 e7e5 g2g4 d8h4');
  assert.equal(mate.end, 'mate');
  assert.equal(nameOf(mate.history.at(-2), mate.moves.at(-1), 1), '♛h4#');
  assert.equal(playAll('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8').end, 'repetition');
  mate.undo();
  assert.equal(mate.end, null);
});

test('moves have their usual names', () => {
  const game = playAll('e2e4 d7d5 e4d5 g8f6 f1b5');
  const names = game.history.slice(0, -1).map((state, n) => nameOf(state, game.moves[n], n % 2));
  assert.deepEqual(names, ['e4', 'd5', 'exd5', '♞f6', '♝b5+']);
  assert.equal(fromOf(move('e2', 'e4')), 12);
  assert.equal(toOf(move('e2', 'e4')), 28);
});
