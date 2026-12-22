import assert from 'node:assert/strict';
import { test } from 'node:test';
import { examples, Learner, SHAPES } from '../src/home/scenes/learner.js';

for (const shape of Object.keys(SHAPES)) {
  test(`the tiny network learns this shape: ${shape}`, () => {
    const points = examples(shape, 160);
    assert.ok(points.every(({ at }) => at.every((value) => Math.abs(value) < 1.05)));
    const learner = new Learner([10, 10]);
    for (let n = 0; n < 2500; n++) learner.train(points);
    assert.ok(learner.score(points) > 145, `${learner.score(points)} of 160`);
  });
}

test('two neurons are not enough for the spirals', () => {
  const points = examples('Spirals', 160);
  const learner = new Learner([2]);
  for (let n = 0; n < 2500; n++) learner.train(points);
  assert.ok(learner.score(points) < 145);
});
