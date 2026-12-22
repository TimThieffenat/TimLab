// NeuroTrain: a regression tree follows a curve with steps. Each cut replaces a step by two better ones.
import { BoxGeometry, Color } from 'three';
import { color } from '../../demos/scene.js';
import { growTree, walk } from './algorithms.js';
import { balls, closing, copies, high, low, pulse, stand } from './field.js';
import { ease, mix } from './parts.js';

const BARS = 64;
const WIDTH = 32;
const HEIGHT = 17;

export const still = 7;
export const size = 32;
export const light = {};

export function create({ scene, look }) {
  stand(scene, [size / 2, size / 2 - 0.4, 34, 19.6]);
  look(size / 2, size / 2, 38, 0.45);
  const points = Array.from({ length: 90 }, () => {
    const x = Math.random() * 2 - 1;
    return [x, 0.5 + 0.26 * Math.sin(x * 4.2 + 0.6) + 0.13 * Math.sin(x * 9) + (Math.random() - 0.5) * 0.12];
  });
  const nodes = growTree(points.map(([x]) => [x]), points.map(([, y]) => y), 4);
  const cuts = nodes.filter((node) => node.left);
  // The first cuts are slow enough to follow, the next ones go faster.
  cuts.reduce((time, node) => (node.time = time) + Math.max(0.4, 1.3 - 0.2 * time), 1);
  const loop = cuts.at(-1).time + 4;
  const paths = Array.from({ length: BARS }, (_, n) => walk(nodes, [((n + 0.5) / BARS) * 2 - 1]));
  const bars = copies(scene, new BoxGeometry(1, 1, 1), BARS, { roughness: 0.8 });
  const dots = balls(scene, points.length, 0.32);
  const base = size / 2 + HEIGHT / 2;
  const [tint, bright] = [new Color(), color('--sun')];

  points.forEach(([x, y], n) => dots.put(n, size / 2 + (x * WIDTH) / 2, 1.5, base - y * HEIGHT, 1, color('--sky')));
  dots.done();
  return (seconds) => {
    const t = seconds % loop;
    const open = closing(t, loop);
    paths.forEach((path, n) => {
      let value = nodes[0].value;
      let fresh = 0;
      for (const { parent, value: own } of path.slice(1)) {
        value = mix(value, own, open * ease(t, parent.time, parent.time + 0.5));
        fresh = Math.max(fresh, pulse(t, parent.time, 0.9));
      }
      tint.copy(low).lerp(high, 0.35 + 0.65 * value).lerp(bright, 0.45 * fresh);
      const length = value * HEIGHT;
      bars.put(n, (n + 0.5) * (WIDTH / BARS), 0.5, base - length / 2, [WIDTH / BARS, 1, length], tint);
    });
    bars.done();
  };
}
