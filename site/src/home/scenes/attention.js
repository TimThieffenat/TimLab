// NeuroTrain: self-attention. Each item of a row, in front, looks at all the others at once: the more one matters to it,
// the thicker the beam. What it collects makes its answer, at the back.
import { BoxGeometry } from 'three';
import { color } from '../../demos/scene.js';
import { attend } from './algorithms.js';
import { balls, closing, copies, groups, stand } from './field.js';
import { add, ease, mix, paint } from './parts.js';

const KINDS = [1, 0, 0, 1, 0, 1, 1, 0]; // the color of each item
const FOCUS = 1.3; // the higher, the less it listens to the other color
const TURN = 1.5; // seconds for one item
const START = 0.8;
const LOOP = START + KINDS.length * TURN + 2.2;
const [ANSWERS, ITEMS] = [11.6, 23.6]; // the foot of each row
const LONG = 4.6; // length of a bar for a value of 1

export const still = START + 3.6 * TURN;
export const size = 32;
export const light = {};

export function create({ scene, look }) {
  stand(scene, [size / 2, size / 2, 34, 20]);
  look(size / 2, size / 2, 39, 0.4);
  const count = KINDS.length;
  const across = (n) => size / 2 + (n - (count - 1) / 2) * 3.8;
  const steel = color('--steel').lerp(color('--ink'), 0.45);
  for (const z of [ANSWERS, ITEMS]) add(scene, new BoxGeometry(31.5, 0.3, 0.12), paint(steel), size / 2, 0.15, z);

  const bars = copies(scene, new BoxGeometry(1, 1, 1), count * 2, { roughness: 0.6 });
  const plate = add(scene, new BoxGeometry(3, 0.2, 0.5), paint(color('--mist')), 0, 0.2, ITEMS + 0.7); // under the one that looks
  const sent = balls(scene, count, 0.55);
  const beams = KINDS.map((kind) => add(scene, new BoxGeometry(1, 1, 1), paint(groups[kind]), 0, 0.3, 0));
  const bar = (n, x, z, value, kind) => {
    const length = Math.max(0.12, value * LONG);
    bars.put(n, x, 0.5, z - length / 2, [2, 0.8, length], groups[kind]);
  };

  let round = -1;
  let [values, answers] = [[], []];
  return (seconds) => {
    if (Math.floor(seconds / LOOP) !== round) {
      round = Math.floor(seconds / LOOP);
      values = KINDS.map((kind) => (kind ? 0.55 : 0.15) + Math.random() * 0.45); // the two averages stay easy to tell apart
      answers = attend(KINDS.map((kind) => [kind ? FOCUS : -FOCUS]), values);
    }
    const t = seconds % LOOP;
    const open = closing(t, LOOP) * ease(t, 0, 0.5);
    const now = Math.min(count - 1, Math.max(0, Math.floor((t - START) / TURN)));
    const since = t - START - now * TURN;
    const seen = ease(since, 0, 0.3) * (1 - ease(since, TURN - 0.25, TURN));
    const way = ease(since, 0.3, 0.9);
    plate.position.x = across(now);
    plate.visible = seen > 0.01;
    values.forEach((value, n) => {
      bar(n, across(n), ITEMS, value * open, KINDS[n]);
      bar(count + n, across(n), ANSWERS, answers[n].collected * open * ease(t - START - n * TURN, 0.8, 1.15), KINDS[n]);
      const weight = answers[now].weights[n];
      const from = [across(n), ITEMS - value * LONG - 0.3];
      const to = [across(now), ANSWERS + 0.5];
      const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
      const beam = beams[n];
      beam.visible = seen > 0.01;
      beam.position.set(from[0] + dx / 2, 0.3, from[1] + dz / 2);
      beam.rotation.y = -Math.atan2(dz, dx);
      beam.scale.set(Math.hypot(dx, dz), 0.2, Math.max(0.01, weight * 2.6 * seen));
      sent.put(n, mix(from[0], to[0], way), 0.6, mix(from[1], to[1], way), Math.sqrt(weight * 4) * seen * (1 - ease(since, 0.85, 1)), groups[KINDS[n]]);
    });
    bars.done();
    sent.done();
  };
}
