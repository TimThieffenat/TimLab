// Under Flappy: what a bird measures, and how the gates get harder. The gates have their real sizes (demos/flappy/game.js).
import { BoxGeometry } from 'three';
import { color } from '../../../demos/scene.js';
import { balls, copies, pulse } from '../field.js';
import { mix } from '../parts.js';
import { light, middle, rod, size, tray } from './tools.js';

const [TOP, BOTTOM] = [7, 25]; // the sky, from the ceiling to the ground
const UNIT = (BOTTOM - TOP) / 10; // the game is 10 high
const wall = color('--steel').lerp(color('--ink'), 0.35);

// Two posts with an opening between them.
const gate = (posts, n, x, z, opening, tint = wall) => {
  const [up, down] = [z - opening / 2 - TOP, BOTTOM - z - opening / 2];
  posts.put(2 * n, x, 0.6, TOP + up / 2, [1.6, 1.2, up], tint);
  posts.put(2 * n + 1, x, 0.6, BOTTOM - down / 2, [1.6, 1.2, down], tint);
};

export const gaze = {
  size, light, still: 2.4,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const posts = copies(scene, new BoxGeometry(1, 1, 1), 2, { roughness: 0.7 });
    const bird = balls(scene, 1, 0.75);
    const [white, green] = [color('--apple'), color('--sun')];
    const [ahead, aside, opening, speed] = [rod(scene, white), rod(scene, white), rod(scene, green, 0.35), rod(scene, green, 0.35)];
    return (seconds) => {
      const x = 7;
      // The gate comes closer, then another one takes its place.
      const way = (seconds * 0.16) % 1;
      const gateX = mix(29, 12, way);
      const gateZ = middle + 4 * Math.sin(seconds * 0.9);
      const flap = (seconds * 1.5) % 1;
      const z = middle + 2.6 * Math.sin(seconds * 0.55) + 3.4 * (flap - 0.5) ** 2;
      gate(posts, 0, gateX, gateZ, 3 * UNIT);
      posts.done();
      bird.put(0, x, 0.8, z, 1, green);
      bird.done();
      ahead(x + 1, z, gateX, z);
      aside(gateX, z, gateX, gateZ);
      opening(gateX + 1.5, gateZ - 1.5 * UNIT, gateX + 1.5, gateZ + 1.5 * UNIT);
      speed(x, z, x, z + (flap - 0.5) * 6);
    };
  },
};

export const gates = {
  size, light, still: 3,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const COUNT = 8;
    const posts = copies(scene, new BoxGeometry(1, 1, 1), COUNT * 2, { roughness: 0.7 });
    const flock = balls(scene, 14, 0.42);
    const [sky, sun] = [color('--sky'), color('--sun')];
    const base = Array.from({ length: COUNT }, () => middle + (Math.random() - 0.5) * 7);
    const at = (n) => 3 + n * 3.75;
    const tint = wall.clone();
    return (seconds) => {
      // One gate in three is drawn: from 1 to 22.
      const centers = base.map((z, n) => (n > 3 ? z + (n - 3) * 0.55 * Math.sin(seconds * (0.7 + n * 0.12) + n) : z));
      const front = ((seconds * 5) % 44) - 4;
      centers.forEach((z, n) => {
        const near = pulse(front, at(n) - 0.6, 3);
        gate(posts, n, at(n), z, mix(3.2, 2.6, Math.min(1, (3 * n) / 19)) * UNIT, tint.copy(wall).lerp(sun, near * 0.7));
      });
      posts.done();
      for (let n = 0; n < 14; n++) {
        const x = front - (n % 5) * 0.75;
        const place = Math.min(COUNT - 1, Math.max(0, (x - at(0)) / 3.75));
        const share = place % 1;
        const z = mix(centers[Math.floor(place)], centers[Math.ceil(place)], share * share * (3 - 2 * share));
        flock.put(n, x, 0.8, z + (n % 3 - 1) * 0.9 + 0.35 * Math.sin(seconds * 9 + n * 2), x > -1 && x < 33 ? 1 : 0, n ? sky : sun);
      }
      flock.done();
    };
  },
};
