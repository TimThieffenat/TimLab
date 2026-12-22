import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crescents, Learner } from '../src/home/scenes/learner.js';

test('the tiny network learns to tell the two groups apart', () => {
  const points = crescents(160);
  const learner = new Learner();
  for (let n = 0; n < 1200; n++) learner.train(points);
  const right = points.filter(({ at, group }) => learner.guess(at) > 0.5 === Boolean(group)).length;
  assert.ok(right / points.length > 0.95, `${right} of ${points.length}`);
});
