// The website reads the trees of Hoot like the workshop does: same questions, same votes, same guess.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const { animals, play, questions, read, settledBy, truth } = await import('../src/demos/hoot/forest.js');
const games = JSON.parse(readFileSync(new URL('hoot-games.json', import.meta.url), 'utf8'));

test('plays the recorded games the same way', () => {
  for (const { trees, answers, asked, guess, votes } of games) {
    const game = play(trees, answers);
    assert.deepEqual(game.asked, asked);
    assert.equal(game.guess, guess);
    read(trees, answers).votes.forEach((share, animal) => assert.ok(Math.abs(share - votes[animal]) < 1e-5));
  }
});

test('16 trees know almost every animal of the table', () => {
  const right = animals.filter((_, animal) => play(16, questions.map((_, n) => truth(animal, n))).guess === animal);
  assert.ok(right.length > 0.95 * animals.length, `${right.length} of ${animals.length}`);
});

test('every name and question is in both languages, with French spaces', () => {
  for (const [english, french] of [...animals, ...questions]) {
    assert.ok(english && french);
    assert.doesNotMatch(french, /[^\u00a0]\?|'/);
  }
});

test('XGBoost plays the recorded games the same way', async () => {
  const { readBoost } = await import('../src/demos/hoot/boost.js');
  for (const { answers, asked, guess, votes } of JSON.parse(readFileSync(new URL('hoot-boost-games.json', import.meta.url), 'utf8'))) {
    const game = play(0, answers, readBoost);
    assert.deepEqual(game.asked, asked);
    assert.equal(game.guess, guess);
    readBoost(answers).votes.forEach((share, animal) => assert.ok(Math.abs(share - votes[animal]) < 1e-5));
  }
});

test('never asks what an answer already settled', () => {
  const [hand, cat] = ['Could it fit in your hand?', 'Is it bigger than a cat?'].map((text) => questions.findIndex(([english]) => english === text));
  const known = Array(questions.length).fill(undefined);
  known[cat] = 1;
  assert.ok(settledBy(known)[hand]);
  known[cat] = 0; // it may fit, or not
  assert.ok(!settledBy(known)[hand]);
});
