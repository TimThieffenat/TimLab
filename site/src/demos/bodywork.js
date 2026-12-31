// What the car, the fighter plane and the rocket have in common, so that they look like the work of the same shop: a lacquered
// coat, matte graphite for all that is low or hot, smoked glass, one wide stripe beside a thin one, and the same engines.
//   const { coat, trim, glass } = finishes(color('--sun'));
//   panels(rows, (row, column) => 'coat')     a skin over rows of points, cut into one shape per name
import { BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, LatheGeometry, MeshPhysicalMaterial, TorusGeometry, Vector2 } from 'three';
import { merged } from './parts.js';
import { color, metal } from './scene.js';

export const lacquer = (value, options) => new MeshPhysicalMaterial({ color: value, metalness: 0.2, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.1, ...options });
export const graphite = () => color('--ink').lerp(color('--steel'), 0.1);
export const finishes = (value) => ({
  coat: lacquer(value),
  trim: metal(graphite(), { metalness: 0.5, roughness: 0.5 }),
  glass: metal(color('--ink').lerp(color('--dusk'), 0.12), { metalness: 0.9, roughness: 0.07, envMapIntensity: 1.4 }),
  stripe: lacquer(color('--mist').multiplyScalar(0.85)),
  steel: metal(color('--mist').multiplyScalar(0.7), { roughness: 0.3 }),
});
export const RED = new Color(0xff3b3b); // the lamps at the back are red whatever the style

// Rows of the same number of points [x, y, z]. pick(row, column) names the piece that each little square belongs to. The light
// runs on from one piece to the next, as they are parts of a single surface. closed: the last column meets the first one.
export function panels(rows, pick, { closed = false } = {}) {
  const wide = rows[0].length;
  const whole = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(rows.flat(2), 3));
  const pieces = {};
  const all = [];
  for (let row = 0; row < rows.length - 1; row++) for (let n = 0; n < wide - !closed; n++) {
    const [a, b] = [row * wide + n, row * wide + ((n + 1) % wide)];
    const square = [a, a + wide, b, b, a + wide, b + wide];
    all.push(...square);
    (pieces[pick(row, n)] ??= []).push(...square);
  }
  whole.setIndex(all);
  whole.computeVertexNormals();
  return Object.fromEntries(Object.entries(pieces).map(([name, index]) => {
    const piece = whole.clone().setIndex(index);
    const done = piece.toNonIndexed();
    piece.dispose();
    return [name, done];
  }));
}

// The end of an engine, which blows toward -y from y = 0: petals around a bell, and a ring where it is bolted.
export function nozzle(radius, long, petals = 14) {
  const plate = (n) => new CylinderGeometry(radius, radius * 0.84, long, 3, 1, true, ((n + 0.06) / petals) * 2 * Math.PI, (0.88 / petals) * 2 * Math.PI).translate(0, -long / 2, 0);
  return merged([
    ...Array.from({ length: petals }, (_, n) => plate(n)),
    new LatheGeometry([[0.97, 0], [0.8, -0.98], [0.76, -0.98], [0.7, -0.5], [0.6, -0.2]].map(([x, y]) => new Vector2(x * radius, y * long)), 28),
    new TorusGeometry(radius * 0.99, radius * 0.06, 8, 28).rotateX(Math.PI / 2),
  ].map((shape) => shape.deleteAttribute('uv')));
}
