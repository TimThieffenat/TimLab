// The computed guitar string plays the right note, then fades away.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pluckedString, scale } from '../src/sounds.js';

test('a plucked string repeats at its pitch and dies out', () => {
  const [rate, hertz] = [48000, 110];
  const sound = pluckedString(hertz, rate);
  const likeness = (shift) => {
    let sum = 0;
    for (let n = 9600; n < 14400; n++) sum += sound[n] * sound[n + shift];
    return sum;
  };
  const shifts = Array.from({ length: 700 }, (_, i) => i + 100);
  const period = shifts.reduce((a, b) => (likeness(b) > likeness(a) ? b : a));
  assert.ok(Math.abs(rate / period / hertz - 1) < 0.01, `plays ${rate / period} Hz`);
  const loud = (from) => Math.hypot(...sound.slice(from, from + 2000));
  assert.ok(loud(0) > 2 * loud(rate * 2));
  assert.ok(sound.every((value) => Math.abs(value) < 4));
});

test('the notes of the games climb for ten steps, then start again', () => {
  const notes = Array.from({ length: 11 }, (_, n) => scale(n));
  for (let n = 1; n < 10; n++) assert.ok(notes[n] > notes[n - 1]);
  assert.equal(notes[10], notes[0]);
});
