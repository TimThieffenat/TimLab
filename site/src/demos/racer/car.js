// Zoom, the car of Racer, Highway and the room of the Sandbox page: a low sports car, all curves, with a glass roof.
//   const { car, front, brakes, jets } = buildCar(color('--sun'));
// It points toward +x, on y = 0, about 0.43 long before its scale. front: the wheels that turn. brakes: the lamps to show when
// it brakes. jets: where the small thrusters of Highway sit, as [x, y, z] before the scale of the car.
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Float32BufferAttribute, Group, LatheGeometry, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  NormalBlending, PlaneGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, glow, haloTexture, metal, neon, paint } from '../scene.js';

const AXLES = 0.125; // the wheels are that far from the middle
const RADIUS = 0.052; // of a wheel
const ARCH = 0.056; // of the opening around it
const TRACK = 0.088; // from the middle of the car to the middle of a wheel
const JETS = {
  under: [[-0.06, 0.03, 0.05], [-0.06, 0.03, -0.05], [0.07, 0.03, 0.05], [0.07, 0.03, -0.05]],
  back: [[-0.214, 0.062, 0.025], [-0.214, 0.062, -0.025]],
  front: [[0.212, 0.043, 0.05], [0.212, 0.043, -0.05]],
  left: [[0.043, 0.06, -0.106], [-0.043, 0.06, -0.106]],
  right: [[0.043, 0.06, 0.106], [-0.043, 0.06, 0.106]],
};

// The shape of the body, from the tail to the nose: [x, half the width, height of the fenders, height in the middle].
const BODY = [
  [-0.215, 0.09, 0.112, 0.121], [-0.2, 0.103, 0.121, 0.122], [-0.17, 0.11, 0.129, 0.117], [-0.125, 0.112, 0.131, 0.114], [-0.07, 0.107, 0.12, 0.112], [-0.01, 0.103, 0.109, 0.109],
  [0.05, 0.104, 0.107, 0.105], [0.09, 0.108, 0.117, 0.1], [0.125, 0.11, 0.122, 0.095], [0.16, 0.107, 0.109, 0.085], [0.19, 0.096, 0.08, 0.069], [0.207, 0.078, 0.06, 0.056], [0.215, 0.062, 0.05, 0.049],
];
// The glass: [x, half the width at its foot, height].
const GLASS = [[-0.165, 0.03, 0.115], [-0.12, 0.052, 0.136], [-0.07, 0.069, 0.156], [-0.02, 0.077, 0.165], [0.02, 0.077, 0.16], [0.06, 0.07, 0.136], [0.105, 0.054, 0.099]];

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

// A skin stretched over slices of the car. slice(x) gives the points of one, [height, side], from the bottom to the middle of
// the top; the other half is the same.
function skin(places, slice, round = 14) {
  const rows = places.map((x) => {
    const half = new CatmullRomCurve3(slice(x).map(([y, z]) => new Vector3(x, y, z)), false, 'centripetal').getPoints(round);
    return [...half, ...half.slice(0, -1).reverse().map(({ y, z }) => new Vector3(x, y, -z))];
  });
  const wide = rows[0].length;
  const geometry = new BufferGeometry().setFromPoints(rows.flat());
  geometry.setIndex(rows.slice(1).flatMap((_, row) => Array.from({ length: wide - 1 }, (__, n) => {
    const [a, b] = [row * wide + n, (row + 1) * wide + n];
    return [a, b, a + 1, a + 1, b, b + 1];
  }).flat()));
  geometry.computeVertexNormals();
  return { geometry, rows };
}
// The flat end of such a skin.
function lid(row, way) {
  const geometry = new BufferGeometry().setFromPoints(row);
  geometry.setIndex(row.slice(2).flatMap((_, n) => (way > 0 ? [0, n + 1, n + 2] : [0, n + 2, n + 1])));
  geometry.computeVertexNormals();
  return geometry;
}
const steps = (from, to, count) => Array.from({ length: count + 1 }, (_, n) => from + ((to - from) * n) / count);

const slab = (long, high, wide, x, y, z, edge = 0.4) => new RoundedBoxGeometry(long, high, wide, 1, Math.min(long, high, wide) * edge).translate(x, y, z);
const wire = (points, thick, count = 24) => new TubeGeometry(new CatmullRomCurve3(points.map((point) => new Vector3(...point))), count, thick, 6);
const both = (make) => [1, -1].flatMap(make);

// Shapes of the same material, as a single one.
function piece(material, shapes) {
  const mesh = new Mesh(mergeGeometries(shapes.map((shape) => (shape.index ? shape.toNonIndexed() : shape).deleteAttribute('uv'))), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// A slice of the body. Its lower edge goes around the wheels.
function side(x) {
  const [wide, fender, middle] = at(BODY, x);
  const near = Math.abs(Math.abs(x) - AXLES);
  const low = Math.max(0.03, near < ARCH ? RADIUS + Math.sqrt(ARCH ** 2 - near ** 2) : 0);
  const waist = Math.max(Math.min(0.062, fender - 0.008), low + 0.3 * (fender - low - 0.005));
  return [[low, wide * 0.95], [waist, wide], [fender - 0.005, wide * 0.93], [fender, wide * 0.8], [MathUtils.lerp(fender, middle, 0.75), wide * 0.5], [middle, wide * 0.22], [middle, 0]];
}
function pane(x) {
  const [wide, high] = at(GLASS, x);
  return [[0.09, wide * 1.06], [MathUtils.lerp(0.1, high, 0.5), wide * 0.93], [high - 0.006, wide * 0.66], [high, wide * 0.3], [high, 0]];
}

// The pieces of a wheel that looks toward +z.
function wheelParts() {
  const outline = [[0.031, -0.02], [0.046, -0.021], [0.0505, -0.018], [0.052, -0.01], [0.052, 0.01], [0.0505, 0.018], [0.046, 0.021], [0.031, 0.02]];
  const round = (radius, thick, z) => new CylinderGeometry(radius, radius, thick, 28).rotateX(Math.PI / 2).translate(0, 0, z);
  const spokes = Array.from({ length: 10 }, (_, n) => { // five pairs
    const turn = (Math.floor(n / 2) / 5) * 2 * Math.PI + (n % 2 ? 0.17 : -0.17);
    return new BoxGeometry(0.031, 0.0045, 0.006).translate(0.0185, 0, 0.0155).rotateZ(turn);
  });
  return [
    piece(paint(color('--ink'), { roughness: 0.85 }), [new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 36).rotateX(Math.PI / 2), round(0.034, 0.028, 0)]),
    piece(metal(color('--mist').multiplyScalar(0.8), { roughness: 0.28 }), [new TorusGeometry(0.0335, 0.0028, 8, 36).translate(0, 0, 0.0185), round(0.0085, 0.008, 0.0155), round(0.024, 0.003, 0.0135), ...spokes]),
  ];
}

export function buildCar(value) {
  const car = new Group();
  const shell = new MeshPhysicalMaterial({ color: value, metalness: 0.35, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06 });
  const dark = metal(color('--ink'), { roughness: 0.4 });
  const glass = metal(color('--ink'), { metalness: 0.9, roughness: 0.06 });
  const red = new Color(0xff3b3b); // the lamps at the back are red whatever the style

  // Closer slices around the wheels, for round arches.
  const [back, ahead] = [-1, 1].map((way) => [way * AXLES - ARCH, way * AXLES + ARCH]);
  const places = [...steps(-0.215, back[0], 6), ...steps(...back, 24), ...steps(back[1], ahead[0], 20), ...steps(...ahead, 24), ...steps(ahead[1], 0.215, 6)].filter((x, n, all) => x !== all[n - 1]);
  const { geometry: body, rows } = skin(places, side);
  const { geometry: roof } = skin(steps(-0.165, 0.105, 30), pane, 10);
  const pillar = (way) => wire(steps(-0.15, 0.1, 8).map((x) => { const [wide, high] = at(GLASS, x); return [x, high - 0.0065, way * wide * 0.69]; }), 0.0042);
  car.add(
    piece(shell, [
      body, lid(rows.at(-1), 1), ...both(pillar),
      wire([[-0.209, 0.113, 0.094], [-0.217, 0.124, 0.05], [-0.218, 0.1255, 0], [-0.217, 0.124, -0.05], [-0.209, 0.113, -0.094]], 0.0045), // the lip of the tail
      ...both((way) => slab(0.026, 0.015, 0.02, 0.052, 0.128, way * 0.099, 0.45)), // mirrors
    ]),
    piece(glass, [roof]),
    piece(dark, [
      lid(rows[0], -1), // the back
      slab(0.31, 0.055, 0.128, 0, 0.056, 0), slab(0.12, 0.05, 0.19, 0, 0.056, 0), // under the shell, between the wheels
      new CylinderGeometry(0.1, 0.1, 0.007, 40).scale(0.47, 1, 1).translate(0.177, 0.027, 0), slab(0.02, 0.016, 0.075, 0.207, 0.043, 0), // front blade and grille
      ...both((way) => [
        slab(0.138, 0.009, 0.016, 0, 0.027, way * 0.1), // skirts
        slab(0.126, 0.02, 0.008, 0, 0.06, way * 0.1015), // the side vent
        slab(0.012, 0.004, 0.026, 0.05, 0.12, way * 0.086), // the arm of a mirror
        ...[0.056, -0.056].map((x) => wire(side(x).slice(0, 5).map(([y, z]) => [x, y, way * z]), 0.0011)), // the edges of a door
        slab(0.034, 0.004, 0.007, 0.148, 0.093, way * 0.034).rotateZ(-0.02), // slits on the hood
      ]),
      slab(0.03, 0.012, 0.17, -0.2, 0.03, 0), ...[-0.06, -0.03, 0, 0.03, 0.06].map((z) => slab(0.034, 0.026, 0.004, -0.202, 0.036, z)), // diffuser
      ...Object.values(JETS).flat().map(([x, y, z]) => new CylinderGeometry(0.01, 0.01, 0.007, 16).rotateX(Math.abs(z) > 0.1 ? Math.PI / 2 : 0).rotateZ(Math.abs(x) > 0.2 ? Math.PI / 2 : 0).translate(x, y, z)),
    ]),
    piece(neon(color('--mist'), 2.5), both((way) => slab(0.036, 0.0045, 0.0055, 0, 0, 0).rotateZ(-0.62).rotateY(way * 0.42).translate(0.186, 0.0885, way * 0.076))),
    piece(neon(red, 1.1), [slab(0.005, 0.0035, 0.168, -0.2155, 0.1055, 0)]),
  );
  const brakes = [0.065, -0.065].map((z) => piece(neon(red, 3), [slab(0.006, 0.012, 0.045, -0.2155, 0.094, z)]));
  const brakeLight = glow(red, 0.35, 0.7);
  brakeLight.position.set(-0.25, 0.1, 0);
  car.add(...brakes, brakeLight);

  // Light under the car, and on the road ahead of it.
  const flat = (tint, width, depth, x, opacity) => {
    const mesh = new Mesh(new PlaneGeometry(width, depth).rotateX(-Math.PI / 2), new MeshBasicMaterial({
      map: haloTexture(), color: tint, opacity, transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    mesh.position.set(x, 0.022, 0);
    return mesh;
  };
  const shadow = flat(new Color(0x000000), 0.62, 0.4, 0, 0.75);
  shadow.material.blending = NormalBlending;
  shadow.position.y = 0.012;
  car.add(shadow, flat(value, 0.9, 0.6, 0, 0.3), flat(color('--mist'), 0.9, 0.42, 0.42, 0.4));

  const parts = wheelParts();
  const wheels = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([ahead, way]) => {
    const wheel = new Group(); // its own angle is for the steering
    for (const { geometry, material } of parts) {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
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
