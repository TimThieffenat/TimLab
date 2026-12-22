// NeuroTrain page: k-means. Points join the nearest center, centers move to the middle of their points, and so on.
import { Color, OctahedronGeometry } from 'three';
import { color } from '../../demos/scene.js';
import { kMeans, nearest } from './algorithms.js';
import { balls, closing, createGround, low, stand, waiting } from './field.js';
import { add, ease, mix, paint } from './parts.js';

const TURN = 1.9; // seconds to join, then to move
const MIDDLES = [[-0.85, -0.35], [0.05, 0.5], [0.8, -0.3]];

export const still = 1.6 + TURN * 2;
export const size = 32;
export const light = {};

const noise = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.36;

export function create({ scene, look }) {
  stand(scene);
  look(size / 2, size / 2 + 0.2, 34, 0.5);
  const points = MIDDLES.flatMap(([x, y]) => Array.from({ length: 32 }, () => [x + noise(), y + noise()]));
  // Among several random starts, a long one that ends well: some starts settle on bad groups.
  const loss = (steps) => {
    const { centers, labels } = steps.at(-1);
    return points.reduce((sum, point, n) => sum + centers[labels[n]].reduce((s, v, i) => s + (v - point[i]) ** 2, 0), 0);
  };
  const runs = Array.from({ length: 30 }, () => kMeans(points, MIDDLES.map(() => [Math.random() * 2 - 1, Math.random() * 1.6 - 0.8])));
  const best = Math.min(...runs.map(loss));
  const steps = runs.filter((run) => loss(run) < best * 1.01).sort((a, b) => b.length - a.length)[0];
  const loop = 1.2 + steps.length * TURN + 2;

  const tints = [color('--sun'), color('--apple'), color('--green')];
  const soft = tints.map((tint, n) => low.clone().lerp(tint, [0.16, 0.08, 0.4][n]));
  const ground = createGround(scene, { x: size / 2, z: size / 2, cols: 28, rows: 18, rise: 0 });
  const dots = balls(scene, points.length, 0.34);
  const markers = tints.map((tint) => add(scene, new OctahedronGeometry(0.9), paint(tint, { roughness: 0.3 })));
  const shade = new Color();

  return (seconds) => {
    const t = seconds % loop;
    const open = closing(t, loop) * ease(t, 0, 0.6);
    const turn = Math.min(steps.length - 1, Math.max(0, Math.floor((t - 1.2) / TURN)));
    const since = t - 1.2 - turn * TURN;
    const joined = ease(since, 0, 0.5);
    const next = steps[turn + 1] ?? steps[turn];
    const centers = steps[turn].centers.map((center, c) => center.map((v, i) => mix(v, next.centers[c][i], ease(since, 0.8, 1.6))));
    ground.draw(() => 0, (n) => shade.copy(low).lerp(soft[nearest(centers, ground.spots[n])], open));
    points.forEach((point, n) => {
      const before = turn ? tints[steps[turn - 1].labels[n]] : waiting;
      const [x, z] = ground.place(point);
      shade.copy(before).lerp(tints[steps[turn].labels[n]], joined);
      dots.put(n, x, 0.6, z, 1, shade.lerp(waiting, 1 - open));
    });
    dots.done();
    markers.forEach((marker, c) => {
      const [x, z] = ground.place(centers[c]);
      marker.position.set(x, 1.7 + 4 * (1 - open), z);
      marker.scale.set(Math.max(0.01, open), Math.max(0.01, open * 1.5), Math.max(0.01, open));
      marker.rotation.y = seconds * 0.8;
    });
  };
}
