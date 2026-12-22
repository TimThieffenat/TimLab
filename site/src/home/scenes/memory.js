// NeuroTrain: a recurrent network (GRU) reads a signal, at the bottom, one step at a time. A gate opens for strong
// signals only, and the memory, at the top, keeps the last one until the next.
import { BoxGeometry, Color } from 'three';
import { color } from '../../demos/scene.js';
import { remember } from './algorithms.js';
import { balls, closing, copies, groups, stand } from './field.js';
import { add, ease, paint } from './parts.js';

const STEPS = 18;
const TURN = 0.75; // seconds for one step
const LOOP = 0.6 + STEPS * TURN + 2.2;
const STRONG = { 1: 0.95, 6: -0.9, 10: 0.85, 14: -1 };
const [MEMORY, GATE, SIGNAL] = [10.4, 16.6, 22]; // rows, from top to bottom
const LONG = 3.2; // length of a bar for a value of 1

export const still = 0.6 + 11.5 * TURN;
export const size = 32;
export const light = {};

export function create({ scene, look }) {
  stand(scene, [size / 2, size / 2, 34, 20]);
  look(size / 2, size / 2, 39, 0.4);
  const signals = Array.from({ length: STEPS }, (_, n) => STRONG[n] ?? (Math.random() - 0.5) * 0.5);
  const states = remember(signals);
  const across = (n) => size / 2 + (n - (STEPS - 1) / 2) * 1.75;
  const steel = color('--steel').lerp(color('--ink'), 0.45);
  for (const z of [MEMORY, SIGNAL]) add(scene, new BoxGeometry(31.5, 0.3, 0.12), paint(steel), size / 2, 0.15, z);

  const bars = copies(scene, new BoxGeometry(1, 1, 1), STEPS * 2, { roughness: 0.6 });
  const doors = copies(scene, new BoxGeometry(1, 1, 1), STEPS * 2, { roughness: 0.6 });
  const dots = balls(scene, 1, 0.42);
  const tint = new Color();
  const [closed, lit] = [color('--steel').lerp(color('--ink'), 0.25), color('--sun')];
  // Up is green and down is white, like the two groups of the other scenes.
  const bar = (n, x, z, value, side) => {
    const length = Math.max(0.12, Math.abs(value) * LONG);
    bars.put(n, x, 0.5, z - (Math.sign(value) * length) / 2, [side, 0.8, length], groups[Number(value > 0)]);
  };

  return (seconds) => {
    const t = seconds % LOOP;
    const open = closing(t, LOOP);
    const now = Math.min(STEPS - 1, Math.max(0, Math.floor((t - 0.6) / TURN)));
    signals.forEach((signal, n) => {
      const since = t - 0.6 - n * TURN;
      const { update, memory } = states[n];
      bar(n, across(n), SIGNAL, signal * open * ease(since, 0, 0.2), 1);
      bar(STEPS + n, across(n), MEMORY, memory * open * ease(since, 0.45, 0.7), 1.6);
      // Two doors that slide apart as much as the gate opens.
      const wide = update * open * ease(since, 0.15, 0.35);
      tint.copy(closed).lerp(lit, wide);
      for (const side of [0, 1]) doors.put(2 * n + side, across(n) + (side - 0.5) * (0.75 + 0.75 * wide), 0.4, GATE, [0.72 - 0.4 * wide, 0.8, 0.5], tint);
    });
    bars.done();
    doors.done();
    // The signal goes up to the gate, and through it when it is open.
    const since = t - 0.6 - now * TURN;
    const passes = states[now].update > 0.5;
    const way = ease(since, 0.15, passes ? 0.6 : 0.4) * (passes ? 1 : 0.42);
    const seen = open * ease(since, 0.05, 0.15) * (1 - ease(since, 0.55, 0.7));
    dots.put(0, across(now), 0.9, SIGNAL - way * (SIGNAL - MEMORY), seen, color('--apple'));
    dots.done();
  };
}
