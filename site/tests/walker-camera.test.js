import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCamera } from '../src/demos/walker/camera.js';

test('the camera keeps up with the fastest walkers, without a jump', () => {
  const follow = createCamera();
  const FRAME = 1000 / 60;
  let before = follow(0, FRAME);
  for (let frame = 1; frame < 600; frame++) {
    const middle = Math.min(frame / 60, 8) * 20; // 20 meters per second, then it stops
    const eye = follow(middle, frame % 100 ? FRAME : 0);
    assert.ok(Math.abs(eye - before) < 1, `it jumps ${(eye - before).toFixed(2)} m at frame ${frame}`);
    assert.ok(Math.abs(eye - middle) < 2.5, `it is ${(middle - eye).toFixed(2)} m behind at frame ${frame}`);
    before = eye;
  }
  assert.ok(Math.abs(before - 160) < 0.1);
});
