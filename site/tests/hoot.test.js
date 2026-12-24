// The website reads the trees of Hoot like the workshop does: same questions, same votes, same guess.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const { animals, play, questions, read, truth } = await import('../src/demos/hoot/forest.js');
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
