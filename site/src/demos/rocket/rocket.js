// The rocket, nose along +y, from -1.14 at its feet to 1.5: the hull of a pale ship, four green fins to stand on, a lit
// cabin behind smoked glass, and the lacquer, the stripes and the engines of the car and of the fighter plane.
//   scene.add(buildRocket());          its fire comes out at y = -1.06, 0.2 wide
import { CylinderGeometry, Group, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import { finishes, lacquer, nozzle, panels, RED } from '../bodywork.js';
import { merged, solid } from '../parts.js';
import { color, neon, paint } from '../scene.js';

const AROUND = 48; // columns of the hull
const TAU = 2 * Math.PI;

// How wide the hull is at that height: a long nose, a straight body, a waist above the engine.
function wide(y) {
  if (y > 0) return 0.33 * Math.max(0, 1 - (y / 1.36) ** 2.2) ** 0.82;
  return 0.33 - 0.14 * (-y / 0.86) ** 2.6;
}

// A fin in the plane of x and y, thick at the hull and thin at its tip, round in front: [y, where it starts, where it ends, how thick].
const FIN = [[0.24, -0.3, -0.8, 0.034], [0.34, -0.42, -0.86, 0.03], [0.44, -0.58, -0.95, 0.025], [0.52, -0.75, -1.06, 0.02], [0.565, -0.88, -1.14, 0.016], [0.585, -1.0, -1.14, 0.01]];
function fin() {
  const slice = [[0, 0], [0.03, 0.55], [0.12, 0.9], [0.35, 1], [0.7, 0.7], [1, 0.12]];
  const outline = [...slice, ...slice.slice(1).reverse().map(([share, up]) => [share, -up])].reverse();
  const rows = FIN.flatMap((a, n) => (n === FIN.length - 1 ? [a] : [0, 1, 2, 3].map((k) => a.map((value, i) => value + ((FIN[n + 1][i] - value) * k) / 4))))
    .map(([x, front, back, thick]) => outline.map(([share, up]) => [x, front + (back - front) * share, up * thick]));
  const last = rows.at(-1);
  rows.push(last.map(([x, y]) => [x + 0.004, y, 0])); // its tip is closed
  return panels(rows, (row) => ((row > 8 && row < 12) || row === 13 ? 'stripe' : row > 17 ? 'trim' : 'coat'), { closed: true });
}

export function buildRocket() {
  const rocket = new Group();
  const pale = color('--mist').multiplyScalar(0.8);
  const { coat, trim, glass, steel } = finishes(pale);
  const green = lacquer(color('--sun'));
  const piece = (material, shapes) => rocket.add(solid(merged(shapes.map((shape) => shape.deleteAttribute('uv'))), material));

  // The hull is cut where its color changes, so that every edge is sharp.
  const CUTS = [[-0.86, 'trim'], [-0.52, 'coat'], [-0.44, 'green'], [-0.34, 'coat'], [-0.315, 'green'], [-0.285, 'coat'], [0.86, 'trim'], [0.885, 'green'], [1.355]];
  const heights = CUTS.slice(0, -1).flatMap(([from, name], n) => {
    const count = Math.max(1, Math.round((CUTS[n + 1][0] - from) / 0.05));
    return Array.from({ length: count }, (_, k) => [from + ((CUTS[n + 1][0] - from) * k) / count, name]);
  }).concat([[1.352], [1.36]]);
  const hull = panels(heights.map(([y]) => Array.from({ length: AROUND }, (_, n) => [wide(y) * Math.cos((n / AROUND) * TAU), y, wide(y) * Math.sin((n / AROUND) * TAU)])), (row) => heights[row][1] ?? 'green', { closed: true });
  const ring = (y, thick, out = 0) => new TorusGeometry(wide(y) + out, thick, 6, AROUND).rotateX(Math.PI / 2).translate(0, y, 0);
  const upright = (y, turn) => [Math.cos(turn) * wide(y), y, Math.sin(turn) * wide(y)];
  // A thin line between two plates, along the hull.
  const seam = (from, to, turn) => Array.from({ length: 6 }, (_, k) => {
    const y = from + ((to - from) * (k + 0.5)) / 6;
    const lean = Math.atan2(wide(y - 0.01) - wide(y + 0.01), 0.02);
    return new CylinderGeometry(0.0022, 0.0022, (to - from) / 6 + 0.004, 4).rotateZ(lean).rotateY(-turn).translate(...upright(y, turn));
  });

  const fins = [0, 1, 2, 3].map((n) => { const own = fin(); for (const part of Object.values(own)) part.rotateY((n * Math.PI) / 2); return own; });
  // The windows of the cabin, two large ones and two small ones between them.
  const windows = [[0, 0.115], [Math.PI, 0.115], [Math.PI / 2, 0.06], [-Math.PI / 2, 0.06]].map(([turn, size]) => {
    const y = 0.45;
    const lean = Math.atan2(wide(y - 0.05) - wide(y + 0.05), 0.1);
    const place = new Matrix4().makeRotationY(turn).multiply(new Matrix4().makeTranslation(0, y, wide(y) - size * size * 1.2)).multiply(new Matrix4().makeRotationX(-lean));
    return [size, (shape) => shape.applyMatrix4(place)];
  });
  const small = [0, 1, 2, 3].map((n) => ((n + 0.5) * Math.PI) / 2); // where the small thrusters are, between the fins
  const jet = (shape, turn, y = 0.72) => shape.rotateX(-0.2).rotateY(turn).translate(Math.sin(turn) * wide(y), y, Math.cos(turn) * wide(y));

  piece(coat, [hull.coat]);
  piece(green, [hull.green, ...fins.map((own) => own.coat)]);
  piece(lacquer(color('--mist').multiplyScalar(0.85)), fins.map((own) => own.stripe));
  piece(trim, [
    hull.trim, ...fins.map((own) => own.trim),
    ring(0.02, 0.003), ring(-0.62, 0.004, 0.002), ring(-0.7, 0.004, 0.002), ring(-0.78, 0.004, 0.002),
    ...small.flatMap((turn) => [...seam(0.02, 0.28, turn), ...seam(-0.285, 0.02, turn + Math.PI / 4)]),
    ...windows.map(([size, put]) => put(new TorusGeometry(size * 1.06, size * 0.2, 12, 40).scale(1, 1, 0.8))),
    nozzle(0.185, 0.24, 16).translate(0, -0.86, 0),
    new CylinderGeometry(0.006, 0.02, 0.12, 12).translate(0, 1.39, 0),
  ]);
  piece(steel, [
    ...windows.map(([size, put]) => put(new TorusGeometry(size * 1.08, size * 0.055, 8, 40).translate(0, 0, size * 0.17))),
    ...small.map((turn) => jet(new TorusGeometry(0.026, 0.005, 8, 20), turn)),
    new TorusGeometry(0.194, 0.008, 8, 40).rotateX(Math.PI / 2).translate(0, -0.862, 0),
  ]);
  piece(paint(color('--ink').multiplyScalar(0.4)), small.map((turn) => jet(new CylinderGeometry(0.026, 0.026, 0.004, 20).rotateX(Math.PI / 2), turn)));
  piece(glass, windows.map(([size, put]) => put(new SphereGeometry(size, 28, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.38))));
  piece(neon(color('--mist').lerp(color('--sun'), 0.4), 1.5), windows.map(([size, put]) => put(new TorusGeometry(size * 0.93, size * 0.035, 6, 40).translate(0, 0, size * 0.18)))); // the cabin is lit
  piece(neon(RED, 2), [new SphereGeometry(0.014, 10, 8).translate(0, 1.455, 0)]);
  return rocket;
}
