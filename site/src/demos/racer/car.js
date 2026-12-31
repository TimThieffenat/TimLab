// Zoom, the car of Racer, Highway and the room of the Sandbox page: a low sports car, all curves, with a glass roof.
//   const { car, front, brakes, jets } = buildCar(color('--sun'));
// It points toward +x, on y = 0, about 0.43 long before its scale. front: the wheels that turn. brakes: the lamps to show when
// it brakes. jets: where the small thrusters of Highway sit, as [x, y, z] before the scale of the car.
import { BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, MathUtils, Mesh, NormalBlending, PlaneGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { finishes, panels, RED } from '../bodywork.js';
import { merged, solid } from '../parts.js';
import { color, glow, haloTexture, metal, neon, paint, ray } from '../scene.js';

const AXLES = 0.127; // the wheels are that far from the middle
const RADIUS = 0.048; // of a wheel
const ARCH = 0.0525; // of the opening around it
const TRACK = 0.087; // from the middle of the car to the middle of a wheel
const JETS = {
  under: [[-0.06, 0.03, 0.05], [-0.06, 0.03, -0.05], [0.07, 0.03, 0.05], [0.07, 0.03, -0.05]],
  back: [[-0.214, 0.074, 0.025], [-0.214, 0.074, -0.025]],
  front: [[0.212, 0.043, 0.05], [0.212, 0.043, -0.05]],
  left: [[0.043, 0.06, -0.106], [-0.043, 0.06, -0.106]],
  right: [[0.043, 0.06, 0.106], [-0.043, 0.06, 0.106]],
};

// The shape of the body, from the tail to the nose: [x, half the width, height of the fenders, height in the middle].
const BODY = [
  [-0.215, 0.094, 0.111, 0.1145], [-0.204, 0.101, 0.1135, 0.113], [-0.17, 0.1085, 0.1165, 0.108], [-0.127, 0.1115, 0.1175, 0.106], [-0.07, 0.107, 0.109, 0.104], [-0.01, 0.103, 0.1, 0.1],
  [0.05, 0.1035, 0.099, 0.096], [0.09, 0.1075, 0.1065, 0.091], [0.127, 0.1095, 0.1095, 0.085], [0.16, 0.106, 0.0995, 0.0765], [0.19, 0.096, 0.079, 0.065], [0.207, 0.082, 0.063, 0.055], [0.215, 0.069, 0.053, 0.049],
];
// The glass: [x, half the width at its foot, height].
const GLASS = [[-0.16, 0.026, 0.105], [-0.11, 0.05, 0.1255], [-0.06, 0.068, 0.1405], [-0.015, 0.0755, 0.147], [0.02, 0.076, 0.1435], [0.06, 0.07, 0.125], [0.115, 0.052, 0.084]];

// The values of such a list at any x, on a smooth curve.
function at(list, x) {
  const n = Math.max(1, list.findIndex(([end]) => end >= x - 1e-6));
  const [a, b, c, d] = [-2, -1, 0, 1].map((step) => list[MathUtils.clamp(n + step, 0, list.length - 1)]);
  const share = (x - b[0]) / (c[0] - b[0]);
  return b.slice(1).map((value, k) => {
    const [before, after] = [(c[k + 1] - a[k + 1]) / (c[0] - a[0] || 1), (d[k + 1] - value) / (d[0] - b[0] || 1)].map((slope) => slope * (c[0] - b[0]));
    const [s2, s3] = [share ** 2, share ** 3];
    return (2 * s3 - 3 * s2 + 1) * value + (s3 - 2 * s2 + share) * before + (3 * s2 - 2 * s3) * c[k + 1] + (s3 - s2) * after;
  });
}

// Rows of points over slices of the car. slice(x) gives the points of one, [height, side], from the bottom to the middle of the
// top; the other half is the same. There are FINE steps between two of them.
const FINE = 3;
const curve = (slice, x) => new CatmullRomCurve3(slice(x).map(([y, z]) => new Vector3(x, y, z)), false, 'centripetal');
const slices = (places, slice) => places.map((x) => {
  const half = curve(slice, x).getPoints((slice(x).length - 1) * FINE).map((point) => point.toArray());
  return [...half, ...half.slice(0, -1).reverse().map(([, y, z]) => [x, y, -z])];
});
// The flat end of such rows.
function lid(row, way) {
  const geometry = new BufferGeometry().setFromPoints(row.map((point) => new Vector3(...point)));
  geometry.setIndex(row.slice(2).flatMap((_, n) => (way > 0 ? [0, n + 2, n + 1] : [0, n + 1, n + 2])));
  geometry.computeVertexNormals();
  return geometry;
}
const steps = (from, to, count) => Array.from({ length: count + 1 }, (_, n) => from + ((to - from) * n) / count);

const slab = (long, high, wide, x, y, z, edge = 0.4) => new RoundedBoxGeometry(long, high, wide, 1, Math.min(long, high, wide) * edge).translate(x, y, z);
const wire = (points, thick, count = 24) => new TubeGeometry(new CatmullRomCurve3(points.map((point) => new Vector3(...point))), count, thick, 6);
const both = (make) => [1, -1].flatMap(make);

// Shapes of the same material, as a single one.
const piece = (material, shapes) => solid(merged(shapes.map((shape) => shape.deleteAttribute('uv'))), material);

// A slice of the body. Its lower edge goes around the wheels, and its sides are hollow between them.
function side(x) {
  const [wide, fender, middle] = at(BODY, x);
  const near = Math.abs(Math.abs(x) - AXLES);
  const low = Math.max(0.026 + 0.024 * MathUtils.smoothstep(-x, 0.182, 0.215) + 0.006 * MathUtils.smoothstep(x, 0.19, 0.215), near < ARCH ? RADIUS + Math.sqrt(ARCH ** 2 - near ** 2) : 0);
  const room = fender - low;
  const hollow = 0.0045 * MathUtils.smoothstep(AXLES - Math.abs(x), ARCH, ARCH + 0.03);
  return [[low, wide * 0.955], [low + 0.16 * room, wide * 0.99], [low + 0.5 * room, wide - hollow], [fender - 0.12 * room, wide * 0.975], [fender, wide * 0.87], [MathUtils.lerp(fender, middle, 0.58), wide * 0.64], [middle, wide * 0.3], [middle + 0.0008, 0]];
}
function pane(x) {
  const [wide, high] = at(GLASS, x);
  return [[0.078, wide * 1.12], [MathUtils.lerp(0.09, high, 0.5), wide * 0.98], [high - 0.009, wide * 0.77], [high - 0.003, wide * 0.63], [high, wide * 0.32], [high + 0.001, 0]];
}
// A point of the skin, a little above it: along goes from 0, at the bottom, to 1, in the middle of the top.
function on(x, along, way, slice = side, out = 0.0006) {
  const { y, z } = curve(slice, x).getPoint(along);
  return [x, y + out, way * (z + out)];
}

// The pieces of a wheel that looks toward +z.
function wheelParts({ trim, steel }) {
  const outline = [[0.033, -0.015], [0.043, -0.016], [0.0465, -0.013], [0.048, -0.007], [0.048, 0.01], [0.0465, 0.018], [0.043, 0.021], [0.034, 0.02]];
  const round = (radius, thick, z) => new CylinderGeometry(radius, radius, thick, 28).rotateX(Math.PI / 2).translate(0, 0, z);
  const spokes = Array.from({ length: 5 }, (_, n) => [0.2, -0.2].map((lean) => new BoxGeometry(0.03, 0.0042, 0.005).translate(0.0195, 0, 0).rotateY(0.08).rotateZ((n / 5) * 2 * Math.PI + lean).translate(0, 0, 0.0165))).flat();
  return [
    piece(paint(color('--ink'), { roughness: 0.85 }), [new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 36).rotateX(Math.PI / 2)]),
    piece(trim, [round(0.034, 0.028, -0.004), round(0.024, 0.002, 0.0125)]),
    piece(steel, [new TorusGeometry(0.0345, 0.0016, 8, 36).translate(0, 0, 0.0195), round(0.0075, 0.007, 0.0165), ...spokes]),
  ];
}

export function buildCar(value) {
  const car = new Group();
  const { coat, trim, glass, stripe, steel } = finishes(value);

  // Closer slices around the wheels, for round arches.
  const [back, ahead] = [-1, 1].map((way) => [way * AXLES - ARCH, way * AXLES + ARCH]);
  const places = [...steps(-0.215, back[0], 6), ...steps(...back, 24), ...steps(back[1], ahead[0], 20), ...steps(...ahead, 24), ...steps(ahead[1], 0.215, 8)].filter((x, n, all) => x !== all[n - 1]);
  const rows = slices(places, side);
  const middle = 7 * FINE; // the column in the middle of the top
  const body = panels(rows, (row, column) => {
    const x = (places[row] + places[row + 1]) / 2;
    const along = Math.min(column, 2 * middle - 1 - column) / FINE; // from 0, the sills, to 7
    if (along < 1 && Math.abs(Math.abs(x) - AXLES) > ARCH) return 'trim';
    if (x > 0.166 && x < 0.2 && along >= 3 && along < 5) return 'glass'; // around the headlights
    if (x > -0.074 && x < -0.05 && along >= 1 && along < 3) return 'trim'; // air for the engine
    return column === middle || column === middle + 1 || column === middle - 2 ? 'stripe' : 'coat';
  });
  const spots = steps(-0.16, 0.115, 34);
  const roof = panels(slices(spots, pane), (row, column) => {
    const x = (spots[row] + spots[row + 1]) / 2;
    const along = Math.min(column, 10 * FINE - 1 - column) / FINE;
    if (along >= 2 && along < 3) return 'coat'; // from the hood to the tail, over the doors
    if (along < 2 && x > -0.072 && x < -0.054) return 'coat';
    return along >= 3 && x < -0.06 ? 'trim' : 'glass';
  });
  const seam = (points, thick = 0.0008) => wire(points, thick);
  const slats = steps(-0.135, -0.075, 4).map((x) => wire([1, 0.82, 0.65].map((along) => on(x, along, 1, pane, 0.001)).reverse().concat([0.82, 0.65].map((along) => on(x, along, -1, pane, 0.001))), 0.0016, 16));
  car.add(
    piece(coat, [
      body.coat, roof.coat,
      slab(0.009, 0.013, 0.15, -0.2135, 0.0555, 0, 0.45), // the bumper
      ...both((way) => slab(0.022, 0.0115, 0.02, 0.05, 0.1155, way * 0.1, 0.48)), // mirrors
    ]),
    piece(stripe, [body.stripe]),
    piece(glass, [body.glass, roof.glass]),
    piece(trim, [
      body.trim, roof.trim, ...slats, lid(rows[0], -1), lid(rows.at(-1), 1),
      wire([[-0.206, 0.1125, 0.093], [-0.2165, 0.1165, 0.06], [-0.2185, 0.1175, 0], [-0.2165, 0.1165, -0.06], [-0.206, 0.1125, -0.093]], 0.0024), // the lip of the tail
      slab(0.31, 0.045, 0.128, 0, 0.049, 0), slab(0.12, 0.045, 0.19, 0, 0.052, 0), // under the shell, between the wheels
      new CylinderGeometry(0.104, 0.104, 0.005, 48).scale(0.45, 1, 1).translate(0.176, 0.024, 0), // front blade
      ...both((way) => [
        slab(0.148, 0.006, 0.014, 0, 0.0265, way * 0.0985), // skirts
        slab(0.01, 0.004, 0.026, 0.052, 0.109, way * 0.087), // the arm of a mirror
        seam([0.1, 0.3, 0.45, 0.56, 0.66].map((along) => on(0.062, along, way))), // a door
        seam([0.1, 0.3, 0.45, 0.56, 0.66].map((along) => on(-0.046, along, way))),
        seam([0.075, 0.1, 0.13, 0.16].map((x) => on(x, 0.72, way))), // the hood
        ...[-AXLES, AXLES].map((x) => new TorusGeometry(ARCH, 0.0022, 6, 30, Math.PI).translate(x, RADIUS, way * (at(BODY, x)[0] * 0.965))), // the edge of an arch
      ]),
      slab(0.056, 0.005, 0.17, 0, 0, 0).rotateZ(-0.4).translate(-0.192, 0.038, 0), ...[-0.07, -0.042, -0.014, 0.014, 0.042, 0.07].map((z) => slab(0.05, 0.022, 0.0028, -0.195, 0.036, z)), // diffuser
    ]),
    piece(paint(color('--ink').multiplyScalar(0.4)), [
      ...Object.values(JETS).flat().map(([x, y, z]) => new CylinderGeometry(0.0095, 0.0095, 0.002, 20).rotateX(Math.abs(z) > 0.1 ? Math.PI / 2 : 0).rotateZ(Math.abs(x) > 0.2 ? Math.PI / 2 : 0).translate(x, y, z)),
      ...both((way) => slab(0.004, 0.012, 0.052, 0.2145, 0.0415, way * 0.031, 0.45)), // the mouth
    ]),
    piece(steel, Object.entries(JETS).flatMap(([name, sites]) => sites.map(([x, y, z]) => new TorusGeometry(0.0095, 0.0018, 8, 20).rotateX(name === 'under' ? Math.PI / 2 : 0).rotateY(name === 'back' || name === 'front' ? Math.PI / 2 : 0).translate(x, y, z)))),
    piece(neon(color('--mist'), 2.2), [
      ...both((way) => wire([[0.199, 0.63], [0.187, 0.58], [0.17, 0.545]].map(([x, along]) => on(x, along, way, side, 0.001)), 0.0017, 12)),
      wire([[0.2135, 0.0535, 0.062], [0.2165, 0.0515, 0], [0.2135, 0.0535, -0.062]], 0.0009, 12),
    ]),
    piece(neon(RED, 1.2), [slab(0.004, 0.004, 0.176, -0.216, 0.094, 0)]),
  );
  // The walls behind the wheels, seen through the arches.
  car.add(piece(paint(color('--ink').multiplyScalar(0.5), { side: DoubleSide }), [-AXLES, AXLES].flatMap((x) => both((way) => new CylinderGeometry(ARCH - 0.001, ARCH - 0.001, 0.02, 20, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(x, RADIUS, way * 0.095)))));
  const brakes = [0.065, -0.065].map((z) => piece(neon(RED, 3), [slab(0.0055, 0.009, 0.045, -0.216, 0.094, z)]));
  const brakeLight = glow(RED, 0.35, 0.7);
  brakeLight.position.set(-0.25, 0.1, 0);
  car.add(...brakes, brakeLight);

  // Light under the car, and on the road ahead of it.
  const flat = (tint, width, depth, x, opacity) => {
    const mesh = new Mesh(new PlaneGeometry(width, depth).rotateX(-Math.PI / 2), ray({ map: haloTexture(), color: tint, opacity }));
    mesh.position.set(x, 0.022, 0);
    return mesh;
  };
  const shadow = flat(new Color(0x000000), 0.62, 0.4, 0, 0.75);
  shadow.material.blending = NormalBlending;
  shadow.position.y = 0.012;
  car.add(shadow, flat(value, 0.9, 0.6, 0, 0.3), flat(color('--mist'), 0.9, 0.42, 0.42, 0.4));

  const parts = wheelParts({ trim, steel });
  const wheels = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([ahead, way]) => {
    const wheel = new Group(); // its own angle is for the steering
    for (const { geometry, material } of parts) {
      const mesh = solid(geometry, material);
      if (way < 0) mesh.rotation.y = Math.PI;
      wheel.add(mesh);
    }
    wheel.position.set(ahead * AXLES, RADIUS, way * TRACK);
    car.add(wheel);
    return wheel;
  });
  car.scale.setScalar(1.2);
  return { car, front: wheels.slice(0, 2), brakes: [...brakes, brakeLight], jets: JETS };
}
