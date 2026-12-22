// NeuroTrain: PCA. A line turns until it follows the points as well as it can, then the points are flattened onto it.
import { Color } from 'three';
import { color } from '../../demos/scene.js';
import { mainAxis } from './algorithms.js';
import { balls, createGround, groups, link, stand } from './field.js';
import { ease, mix, paint } from './parts.js';

const LOOP = 10;
const LENGTH = 1.25; // half of the line

export const still = 3.4;
export const size = 32;
export const light = {};

const noise = () => Math.random() + Math.random() + Math.random() - 1.5;

export function create({ scene, look }) {
  stand(scene);
  look(size / 2, size / 2 + 0.2, 34, 0.5);
  const ground = createGround(scene, { x: size / 2, z: size / 2, cols: 28, rows: 18, rise: 0 });
  ground.draw(() => 0);
  const slope = -0.35 - Math.random() * 0.3;
  const points = Array.from({ length: 80 }, () => {
    const [along, aside] = [noise() * 0.95, noise() * 0.26];
    return [along * Math.cos(slope) - aside * Math.sin(slope), along * Math.sin(slope) + aside * Math.cos(slope)];
  });
  const { middle, angle } = mainAxis(points);
  const [x, z] = ground.place(middle);
  const half = LENGTH * ground.unit;
  const line = link(scene, [x - half, 0.45, z], [x + half, 0.45, z], paint(color('--apple')), 0.16);
  const dots = balls(scene, points.length, 0.36);
  const shade = new Color();
  // Where each point falls on the line, from the middle.
  const along = points.map((point) => (point[0] - middle[0]) * Math.cos(angle) + (point[1] - middle[1]) * Math.sin(angle));

  return (seconds) => {
    const t = seconds % LOOP;
    const here = ease(t, 0.4, 1) * (1 - ease(t, 9.2, 9.7));
    // Goes a little too far, then comes back.
    const turn = angle + 1.7 * (1 - ease(t, 1, 2.8)) - 0.22 * ease(t, 1.8, 2.8) * (1 - ease(t, 2.8, 3.6));
    line.rotation.y = -turn;
    line.visible = here > 0.01;
    line.scale.x = Math.max(0.01, 2 * half * here);
    line.position.set(x, 0.45, z);
    const flat = ease(t, 4.2, 5.4) * (1 - ease(t, 7.8, 9));
    points.forEach((point, n) => {
      const [px, pz] = ground.place([
        mix(point[0], middle[0] + along[n] * Math.cos(angle), flat),
        mix(point[1], middle[1] + along[n] * Math.sin(angle), flat),
      ]);
      // The color follows the position on the line: flattened or not, the points keep their order.
      dots.put(n, px, 0.7, pz, 1, shade.copy(groups[0]).lerp(groups[1], Math.min(1, Math.max(0, 0.5 + along[n] / 1.6))));
    });
    dots.done();
  };
}
