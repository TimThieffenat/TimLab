// Under Flappy and Walker: evolution. The higher on the hill, the better the network. The best ones, in white, give the next
// generation, a little different each time.
import { color } from '../../../demos/scene.js';
import { balls, closing, createGround, waiting } from '../field.js';
import { ease, mix } from '../parts.js';
import { light, middle, size } from './tools.js';
import { stand } from '../field.js';

const CROWD = 60;
const TURN = 1.7; // seconds for one generation
const GENERATIONS = 7;
const LOOP = GENERATIONS * TURN + 1.5;
const TOP = [0.95, -0.35];

const hill = ([x, y]) => Math.exp(-((x - TOP[0]) ** 2) * 0.9 - (y - TOP[1]) ** 2 * 1.6);
const noise = () => Math.random() + Math.random() + Math.random() - 1.5;
const keep = ([x, y]) => [Math.max(-1.5, Math.min(1.5, x)), Math.max(-0.93, Math.min(0.93, y))];

export const evolution = {
  size, light, still: 2.2 * TURN,
  create({ scene, look }) {
    stand(scene);
    look(middle, middle, 36, 0.55);
    const ground = createGround(scene, { x: middle, z: middle, cols: 28, rows: 18, rise: 3.4 });
    ground.draw((n) => hill(ground.spots[n]));
    let crowd = Array.from({ length: CROWD }, () => keep([-1 + noise() * 0.4, 0.45 + noise() * 0.5]));
    const all = Array.from({ length: GENERATIONS }, () => {
      const best = [...crowd].sort((a, b) => hill(b) - hill(a)).slice(0, 2);
      const now = { crowd, best };
      crowd = crowd.map((point, n) => (n < 2 ? best[n] : keep(best[n % 2].map((v) => v + noise() * 0.42))));
      return now;
    });
    const dots = balls(scene, CROWD, 0.4);
    const [sun, white] = [color('--sun'), color('--apple')];
    return (seconds) => {
      const t = seconds % LOOP;
      const open = closing(t, LOOP);
      const now = Math.min(GENERATIONS - 1, Math.floor(t / TURN));
      const share = ease(t - now * TURN, 0, 0.6);
      const { crowd: points, best } = all[now];
      const before = all[Math.max(0, now - 1)];
      points.forEach((point, n) => {
        // A child leaves from its parent.
        const from = now ? before.best[n % 2] : point;
        const place = point.map((v, i) => mix(from[i], v, share));
        const [x, z] = ground.place(place);
        const chosen = best.includes(point) && t - now * TURN > 0.9;
        dots.put(n, x, ground.top(place) + 0.4, z, open * (chosen ? 1.7 : 1), chosen ? white : hill(place) > 0.75 ? sun : waiting);
      });
      dots.done();
    };
  },
};
