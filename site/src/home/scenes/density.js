// NeuroTrain page: DBSCAN. A group spreads from neighbor to neighbor. Points far from everything stay alone.
import { Color, CylinderGeometry } from 'three';
import { color } from '../../demos/scene.js';
import { neighbors, spreadGroups } from './algorithms.js';
import { balls, closing, copies, createGround, low, stand, waiting } from './field.js';
import { crescents } from './learner.js';
import { ease } from './parts.js';

const RADIUS = 0.17;
const LEAST = 4;
const WAVE = 0.24; // seconds from neighbor to neighbor

export const still = 4;
export const size = 32;
export const light = {};

// Two crescents and a few lonely points, drawn again until each crescent makes one group.
function scatter() {
  while (true) {
    // A little farther apart than usual, or the groups would touch.
    const drawn = crescents(130).map(({ at: [x, y], group }) => ({ at: [x, y + (group ? -0.08 : 0.08)], group }));
    const points = drawn.map(({ at }) => at);
    while (points.length < 138) {
      const lonely = [Math.random() * 2.6 - 1.3, Math.random() * 1.8 - 0.9];
      if (neighbors(points, lonely, 1)[0].distance > RADIUS * 1.2) points.push(lonely);
    }
    const found = spreadGroups(points, RADIUS, LEAST);
    const same = drawn.every(({ group }, n) => found[n].group === (group === drawn[0].group ? 0 : 1));
    if (same) return { points, found };
  }
}

export function create({ scene, look }) {
  stand(scene);
  look(size / 2, size / 2 + 0.2, 34, 0.5);
  const { points, found } = scatter();
  const loop = 1 + Math.max(...found.map(({ step }) => step)) * WAVE + 4;
  const ground = createGround(scene, { x: size / 2, z: size / 2, cols: 28, rows: 18, rise: 0 });
  ground.draw(() => 0);
  const areas = copies(scene, new CylinderGeometry(1, 1, 0.06, 40), points.length, { roughness: 0.9 });
  const dots = balls(scene, points.length, 0.34);
  const tints = [color('--sun'), color('--apple')];
  const soft = tints.map((tint, n) => low.clone().lerp(tint, [0.16, 0.08][n]));
  const shade = new Color();

  return (seconds) => {
    const t = seconds % loop;
    const open = closing(t, loop);
    points.forEach((point, n) => {
      const { group, step, spreads } = found[n];
      const start = 1 + step * WAVE;
      const reached = group < 0 ? 0 : open * ease(t, start, start + 0.3);
      const [x, z] = ground.place(point);
      dots.put(n, x, 0.75, z, 1 + 0.25 * reached, shade.copy(waiting).lerp(tints[Math.max(0, group)], reached));
      // The area around a point, where the group looks for its next members. Heights differ so that areas never flicker.
      const area = spreads ? open * ease(t, start + 0.1, start + 0.5) : 0;
      areas.put(n, x, 0.3 + n * 0.0015, z, [Math.max(0.001, area * RADIUS * ground.unit), 1, Math.max(0.001, area * RADIUS * ground.unit)], soft[Math.max(0, group)]);
    });
    areas.done();
    dots.done();
  };
}
