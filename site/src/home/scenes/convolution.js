// NeuroTrain: a convolutional network. A small filter slides over a picture and lights up where it finds its pattern.
// The result is then shrunk by keeping the strongest answer of each square.
import { BoxGeometry, Color } from 'three';
import { color } from '../../demos/scene.js';
import { convolve, pool } from './algorithms.js';
import { closing, createGround, low, stand } from './field.js';
import { add, ease, paint } from './parts.js';

const PICTURE = [
  '..............',
  '..##########..',
  '..##########..',
  '..##..........',
  '..##..........',
  '..########....',
  '..#########...',
  '.........###..',
  '..........##..',
  '..........##..',
  '..##.....###..',
  '..##########..',
  '...########...',
  '..............',
].map((row) => [...row].map((c) => Number(c === '#')));
const THIRD = 1 / 3;
// Two filters, one after the other: the tops of shapes, then their left sides.
const FILTERS = [
  [[-THIRD, -THIRD, -THIRD], [0, 0, 0], [THIRD, THIRD, THIRD]],
  [[-THIRD, 0, THIRD], [-THIRD, 0, THIRD], [-THIRD, 0, THIRD]],
];
const PACE = 24; // places looked at in a second
const TILE = 0.86;

export const still = 0.8 + 100 / PACE;
export const size = 32;
export const light = {};

export function create({ scene, look }) {
  stand(scene);
  look(size / 2, size / 2, 36, 0.55);
  const maps = FILTERS.map((filter) => convolve(PICTURE, filter));
  const pools = maps.map(pool);
  const [side, small] = [maps[0].length, pools[0].length];
  const loop = 0.8 + side ** 2 / PACE + 3;
  const flat = { z: size / 2, tile: TILE, rise: 1.6 };
  const picture = createGround(scene, { ...flat, x: 6.4, cols: 14, rows: 14 });
  const map = createGround(scene, { ...flat, x: 19.4, cols: side, rows: side });
  const result = createGround(scene, { ...flat, x: 28.8, cols: small, rows: small });
  const shade = new Color();
  const white = color('--sky');
  picture.draw((n) => PICTURE[Math.floor(n / 14)][n % 14] * 0.35, (n) => shade.copy(low).lerp(white, PICTURE[Math.floor(n / 14)][n % 14]));
  const glass = paint(color('--sun'), { transparent: true, opacity: 0.45 });
  const lens = add(scene, new BoxGeometry(TILE * 3, 1.3, TILE * 3), glass);
  const spot = add(scene, new BoxGeometry(TILE, 1.3, TILE), glass);
  lens.castShadow = spot.castShadow = false;

  return (seconds) => {
    const t = seconds % loop;
    const which = Math.floor(seconds / loop) % FILTERS.length;
    const open = closing(t, loop);
    const seen = (t - 0.8) * PACE; // places already looked at
    const shown = (place) => open * ease(seen, place, place + 3);
    map.draw((n) => maps[which][Math.floor(n / side)][n % side] * shown(n));
    // A square is ready once the filter has seen its last place.
    result.draw((n) => {
      const [r, c] = [Math.floor(n / small), n % small];
      return pools[which][r][c] * shown((2 * r + 1) * side + 2 * c + 1);
    });
    const at = Math.min(side ** 2 - 1, Math.max(0, Math.floor(seen)));
    const [r, c] = [Math.floor(at / side), at % side];
    lens.visible = spot.visible = seen < side ** 2;
    lens.position.set(6.4 + (c + 1.5 - 7) * TILE, 0.9, size / 2 + (r + 1.5 - 7) * TILE);
    spot.position.set(19.4 + (c + 0.5 - side / 2) * TILE, 0.9, size / 2 + (r + 0.5 - side / 2) * TILE);
  };
}
