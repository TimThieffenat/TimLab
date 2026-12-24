// The rocket and all that it meets, each a single shape with its own colors, about 1 lane wide.
//   const { rocket, parachute, plane, satellite } = shapes();     to draw with skin()
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Matrix4, Shape, ShaderMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, metal } from '../scene.js';

export const skin = () => metal(0xffffff, { vertexColors: true, metalness: 0.2, roughness: 0.48, side: DoubleSide });

// A piece of a shape, in its own color, or in the one that paint(x, y, z) gives. All the pieces of a thing are drawn at once.
function tinted(geometry, tint) {
  const part = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(part.attributes)) if (name !== 'position' && name !== 'normal') part.deleteAttribute(name);
  const spots = part.getAttribute('position');
  const colors = [];
  for (let n = 0; n < spots.count; n += 3) { // one color per triangle, so that edges stay sharp
    const middle = [0, 1, 2].map((axis) => (spots.array[3 * n + axis] + spots.array[3 * n + 3 + axis] + spots.array[3 * n + 6 + axis]) / 3);
    const { r, g, b } = tint.isColor ? tint : tint(...middle);
    colors.push(r, g, b, r, g, b, r, g, b);
  }
  return part.setAttribute('color', new Float32BufferAttribute(colors, 3));
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new BoxGeometry(w, h, d).translate(x, y, z);
const lathe = (outline, sides = 40) => new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), sides);

// A thin plate with rounded edges, cut along these points, in the plane of x and y.
function blade(points, thick) {
  const shape = new Shape(points.map(([x, y]) => new Vector2(x, y)));
  const edge = thick * 0.35;
  return new ExtrudeGeometry(shape, { depth: thick - 2 * edge, bevelThickness: edge, bevelSize: edge, bevelOffset: -edge, bevelSegments: 2 }).translate(0, 0, edge - thick / 2);
}

// A bar from one point to another.
function rod(from, to, wide, sides = 5) {
  const [a, b] = [new Vector3(...from), new Vector3(...to)];
  const way = b.clone().sub(a);
  const bar = new CylinderGeometry(wide, wide, way.length(), sides, 1, true);
  bar.lookAt(new Vector3(0, 1, 0)); // along z
  return bar.applyMatrix4(new Matrix4().lookAt(b, a, Math.abs(way.x) + Math.abs(way.z) < 1e-6 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0))).translate(...a.add(b).multiplyScalar(0.5).toArray());
}

export function shapes() {
  const [white, gray, dark, black, rose, violet, green] = ['--mist', '--steel', '--night', '--ink', '--ember', '--dusk', '--sun'].map(color);
  const pale = white.clone().multiplyScalar(0.72);

  return { rocket: rocket(), parachute: parachute(), plane: plane(), satellite: satellite() };

  function rocket() {
    const wide = (y) => { // the width of the hull at that height
      const t = (y - 0.05) / (y > 0.05 ? 1.27 : -1.0);
      return y > 0.05 ? 0.34 * Math.max(0, 1 - t ** 2.1) ** 0.85 : 0.34 - 0.13 * t ** 1.8;
    };
    const hull = Array.from({ length: 61 }, (_, n) => { const y = -0.82 + (n / 60) * 2.14; return [Math.max(0, wide(y)), y]; });
    const band = (y, high, tint, out = 0.007) => tinted(lathe(Array.from({ length: 5 }, (_, n) => { const at = y - high / 2 + (n / 4) * high; return [wide(at) + (n % 4 ? out : -0.01), at]; })), tint);
    // Swept back, with a foot to stand on.
    const fin = (turn) => [
      tinted(blade([[0.2, -0.34], [0.33, -0.47], [0.56, -0.86], [0.6, -1.14], [0.5, -1.14], [0.42, -0.98], [0.2, -0.8]], 0.055).rotateY(turn), green),
      tinted(blade([[0.27, -0.5], [0.33, -0.56], [0.5, -0.86], [0.53, -1.0], [0.44, -0.91], [0.27, -0.76]], 0.064).rotateY(turn), green.clone().multiplyScalar(0.55)),
    ];
    const rivets = [0.16, -0.13, -0.33, -0.56].flatMap((y) => Array.from({ length: 20 }, (_, n) => {
      const turn = (n / 20) * 2 * Math.PI;
      return tinted(new SphereGeometry(0.009, 5, 4).translate(Math.cos(turn) * (wide(y) + 0.001), y, Math.sin(turn) * (wide(y) + 0.001)), gray);
    }));
    const seams = Array.from({ length: 8 }, (_, n) => { // between the plates
      const turn = ((n + 0.5) / 8) * 2 * Math.PI;
      const at = (y) => [Math.cos(turn) * (wide(y) - 0.001), y, Math.sin(turn) * (wide(y) - 0.001)];
      return tinted(rod(at(-0.1), at(-0.36), 0.004, 4), gray);
    });
    return mergeGeometries([
      tinted(lathe(hull), (x, y) => (y > 0.88 ? green : y < -0.6 ? pale : white)),
      band(0.88, 0.035, dark), band(0.02, 0.06, dark), band(-0.45, 0.085, green), band(-0.6, 0.03, dark),
      tinted(new CylinderGeometry(0.006, 0.014, 0.2, 8).translate(0, 1.38, 0), gray),
      tinted(new SphereGeometry(0.022, 10, 8).translate(0, 1.48, 0), rose),
      // The porthole, with a light behind the glass.
      ...[0, Math.PI].flatMap((turn) => [
        tinted(new TorusGeometry(0.135, 0.03, 12, 32).rotateX(-0.12).translate(0, 0.43, 0.318).rotateY(turn), gray),
        tinted(new SphereGeometry(0.13, 24, 8, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, 0.35, 1).rotateX(Math.PI / 2 - 0.12).translate(0, 0.43, 0.314).rotateY(turn), (x, y) => black.clone().lerp(violet, 0.25 + 2.2 * Math.max(0, y - 0.42))),
        ...Array.from({ length: 8 }, (_, n) => tinted(new SphereGeometry(0.011, 6, 4).translate(0.135 * Math.cos(n * 0.785), 0.43 + 0.135 * Math.sin(n * 0.785), 0.348 - 0.016 * Math.sin(n * 0.785)).rotateY(turn), dark)),
      ]),
      ...rivets, ...seams,
      // The engine: a bell with rings.
      tinted(lathe([[0.1, -0.8], [0.1, -0.86], [0.15, -0.93], [0.2, -1.02], [0.225, -1.1], [0.205, -1.1], [0.18, -1.02], [0.08, -0.88]]), (x, y) => (y < -1.06 ? rose.clone().multiplyScalar(0.5) : gray.clone().multiplyScalar(0.7))),
      ...[-0.92, -1.0].map((y) => tinted(new TorusGeometry(0.15 + (-0.92 - y) * 0.55, 0.009, 6, 32).rotateX(Math.PI / 2).translate(0, y, 0), dark)),
      ...[0, 1, 2, 3].flatMap((side) => fin((side * Math.PI) / 2)),
    ]);
  }

  // Twelve panels, full of air, one in two of another color, over a crate. One looks at it from the front.
  function parachute() {
    const [panels, rings, steps] = [12, 9, 5];
    const hem = 0.24;
    const at = (turn, share) => { // share: 0 at the top, 1 at the hem
      const inside = ((turn * panels) / (2 * Math.PI)) % 1;
      const puff = 1 + 0.075 * Math.sin(Math.PI * inside) * share; // each panel swells between its seams
      const fall = 0.05 + share * 1.42;
      return [Math.cos(turn) * Math.sin(fall) * puff, Math.cos(fall) * 0.8 + 0.09 * Math.sin(Math.PI * inside) * share ** 6 - 0.06 * share, Math.sin(turn) * Math.sin(fall) * puff];
    };
    const spots = [];
    const tints = [];
    for (let n = 0; n < panels * steps; n++) {
      const [a, b] = [n, n + 1].map((k) => (k / (panels * steps)) * 2 * Math.PI + 1e-6);
      const own = Math.floor(n / steps) % 2 ? rose : white;
      for (let k = 0; k < rings; k++) {
        const [c, d] = [k / rings, (k + 1) / rings];
        spots.push(at(a, c), at(b, d), at(a, d), at(a, c), at(b, c), at(b, d));
        const seam = n % steps === 0 ? 0.8 : 1;
        for (let m = 0; m < 6; m++) tints.push(...own.clone().multiplyScalar(seam * (k === rings - 1 ? 0.6 : k === 5 ? 0.86 : 1)).toArray());
      }
    }
    const canopy = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(spots.flat(), 3));
    canopy.computeVertexNormals();
    // Smooth, though each triangle has its own points.
    const normals = canopy.getAttribute('normal');
    spots.forEach(([x, y, z], n) => normals.setXYZ(n, ...new Vector3(x, (y + 0.1) * 1.3, z).normalize().lerp(new Vector3(normals.getX(n), normals.getY(n), normals.getZ(n)), 0.35).normalize().toArray()));
    canopy.setAttribute('color', new Float32BufferAttribute(tints, 3));

    const ring = -0.78;
    const lines = Array.from({ length: panels }, (_, n) => {
      const turn = (n / panels) * 2 * Math.PI + 1e-6;
      return tinted(rod(at(turn, 1), [0.03 * Math.cos(turn), ring, 0.03 * Math.sin(turn)], 0.0065, 4), pale);
    });
    const crate = [
      tinted(box(0.46, 0.38, 0.46), dark.clone().lerp(gray, 0.45)),
      ...[-0.13, 0, 0.13].flatMap((y) => [box(0.475, 0.1, 0.475, 0, y, 0)]).map((plank) => tinted(plank, gray)),
      ...[-1, 1].flatMap((x) => [-1, 1].map((z) => tinted(box(0.055, 0.42, 0.055, 0.22 * x, 0, 0.22 * z), dark))),
      ...[-0.19, 0.19].flatMap((y) => [-1, 1].flatMap((side) => [box(0.49, 0.05, 0.05, 0, y, 0.225 * side), box(0.05, 0.05, 0.49, 0.225 * side, y, 0)])).map((bar) => tinted(bar, dark)),
      tinted(box(0.075, 0.4, 0.5), green), tinted(box(0.5, 0.4, 0.075), green), // straps
    ].map((part) => part.translate(0, -1.2, 0));
    const slings = [-1, 1].flatMap((x) => [-1, 1].map((z) => tinted(rod([0, ring, 0], [0.22 * x, -0.99, 0.22 * z], 0.011, 5), gray)));
    return mergeGeometries([canopy, ...lines, ...slings, tinted(new SphereGeometry(0.035, 10, 8).translate(0, ring, 0), gray), ...crate]).translate(0, hem, 0);
  }

  // An airliner. Flies toward x.
  function plane() {
    const body = Array.from({ length: 41 }, (_, n) => { // from its tail to its nose
      const x = -1.18 + (n / 40) * 2.36;
      const [tail, nose] = [Math.max(0, -0.42 - x) / 0.76, Math.max(0, x - 0.72) / 0.46];
      return [0.2 * Math.max(0, 1 - tail ** 1.7) ** 0.9 * Math.sqrt(Math.max(0, 1 - nose ** 2.4)) + 0.004, x];
    });
    const hull = lathe(body, 32).rotateZ(-Math.PI / 2);
    const spots = hull.getAttribute('position');
    for (let n = 0; n < spots.count; n++) spots.setY(n, spots.getY(n) + 0.13 * (Math.max(0, -0.42 - spots.getX(n)) / 0.76) ** 1.6 - 0.05 * (Math.max(0, spots.getX(n) - 0.72) / 0.46) ** 2); // the tail rises, the nose drops
    hull.computeVertexNormals();
    const wing = (side) => [
      tinted(blade([[0.36, 0], [0.16, 0.24], [-0.36, 1.26], [-0.52, 1.26], [-0.2, 0.34], [-0.24, 0]], 0.045).rotateX(Math.PI / 2).applyMatrix4(new Matrix4().makeScale(1, 1, side)).applyMatrix4(new Matrix4().makeShear(0, 0, 0, 0, 0, side * 0.09)).translate(0, -0.09, 0), pale),
      tinted(blade([[-0.36, 0], [-0.52, 0], [-0.62, 0.17], [-0.53, 0.17]], 0.025).translate(0, 0.02, side * 1.26), rose), // the tip turns up
      tinted(blade([[-0.78, 0], [-1.0, 0.46], [-1.12, 0.46], [-1.06, 0]], 0.03).rotateX(Math.PI / 2).applyMatrix4(new Matrix4().makeScale(1, 1, side)).translate(0, 0.13, 0), pale),
      // An engine under it.
      ...[
        tinted(lathe([[0.055, -0.22], [0.09, -0.12], [0.112, 0.06], [0.108, 0.16], [0.09, 0.18], [0.08, 0.13], [0.07, 0.05]], 24).rotateZ(-Math.PI / 2), (x) => (x > 0.13 ? gray : white)),
        tinted(new CylinderGeometry(0.082, 0.082, 0.02, 20).rotateZ(Math.PI / 2).translate(0.08, 0, 0), black),
        tinted(new CylinderGeometry(0, 0.03, 0.06, 12).rotateZ(-Math.PI / 2).translate(0.12, 0, 0), gray),
        tinted(new CylinderGeometry(0.02, 0.05, 0.12, 14).rotateZ(Math.PI / 2).translate(-0.25, 0, 0), dark),
        tinted(box(0.24, 0.1, 0.025, -0.02, 0.12, 0), gray),
      ].map((part) => part.translate(0.17, -0.235, side * 0.5)),
      ...Array.from({ length: 17 }, (_, n) => tinted(box(0.034, 0.05, 0.012, -0.5 + n * 0.07, 0.05, side * 0.193), black)), // windows
      tinted(box(0.075, 0.14, 0.01, 0.72, 0.02, side * 0.199), gray), // a door
    ];
    return mergeGeometries([
      tinted(hull, (x, y, z) => (y < -0.1 && x > -0.45 ? gray : x < -0.72 && y > 0.02 ? rose : white)),
      tinted(blade([[-0.6, 0.12], [-0.98, 0.62], [-1.17, 0.62], [-1.1, 0.12]], 0.045), rose),
      tinted(blade([[-0.99, 0.5], [-1.03, 0.56], [-1.16, 0.56], [-1.15, 0.5]], 0.05), white),
      ...[-1, 1].flatMap((side) => [tinted(box(0.1, 0.055, 0.01).rotateX(side * -0.35).rotateY(side * 0.42).translate(0.985, 0.068, side * 0.137), black)]), // the cockpit
      tinted(box(0.012, 0.055, 0.17).rotateZ(0.7).translate(1.06, 0.07, 0), black),
      ...[-1, 1].flatMap(wing),
    ]);
  }

  // A body wrapped in foil, two wings of solar cells and a dish.
  function satellite() {
    const foil = (x, y, z) => rose.clone().lerp(white, 0.25).multiplyScalar(0.62 + 0.5 * Math.abs(Math.sin(x * 91 + y * 57 + z * 73)));
    const cells = (side) => {
      const parts = [tinted(box(0.86, 0.6, 0.02), gray)];
      for (let a = 0; a < 6; a++) for (let b = 0; b < 4; b++) {
        const tone = violet.clone().lerp(black, 0.25 + 0.3 * (((a * 7 + b * 5) % 4) / 3));
        for (const z of [-0.013, 0.013]) parts.push(tinted(box(0.128, 0.132, 0.006, -0.35 + a * 0.14, -0.216 + b * 0.144, z), tone));
      }
      parts.push(tinted(box(0.9, 0.022, 0.035, 0, 0.3, 0), pale), tinted(box(0.9, 0.022, 0.035, 0, -0.3, 0), pale));
      return [...parts.map((part) => part.translate(side * 0.84, 0, 0)), tinted(rod([side * 0.26, 0, 0], [side * 0.42, 0.24, 0], 0.013), gray), tinted(rod([side * 0.26, 0, 0], [side * 0.42, -0.24, 0], 0.013), gray), tinted(rod([side * 0.24, 0, 0], [side * 0.44, 0, 0], 0.02), gray)];
    };
    const corner = [-1, 1].flatMap((x) => [-1, 1].map((z) => tinted(box(0.035, 0.66, 0.035, x * 0.24, 0, z * 0.24), pale)));
    return mergeGeometries([
      tinted(new BoxGeometry(0.48, 0.62, 0.48, 5, 6, 5), foil),
      ...corner,
      ...[-0.31, 0.31].map((y) => tinted(box(0.52, 0.045, 0.52, 0, y, 0), pale)),
      tinted(box(0.22, 0.2, 0.02, -0.06, 0.1, 0.245), dark), tinted(box(0.13, 0.13, 0.02, 0.12, -0.14, 0.245), black), // hatches
      tinted(new CylinderGeometry(0.07, 0.085, 0.1, 16).rotateX(Math.PI / 2).translate(-0.09, -0.14, 0.28), gray), // a telescope
      tinted(new CylinderGeometry(0.055, 0.055, 0.02, 16).rotateX(Math.PI / 2).translate(-0.09, -0.14, 0.325), black),
      ...[-1, 1].flatMap(cells),
      // The dish, with what listens at its middle.
      ...[
        tinted(lathe(Array.from({ length: 9 }, (_, n) => [n * 0.035, 0.09 * (n / 8) ** 2]), 32), white),
        tinted(new TorusGeometry(0.28, 0.01, 6, 36).rotateX(Math.PI / 2).translate(0, 0.09, 0), gray),
        ...[0, 1, 2].map((n) => tinted(rod([0.2 * Math.cos(n * 2.1), 0.05, 0.2 * Math.sin(n * 2.1)], [0, 0.25, 0], 0.007, 4), gray)),
        tinted(new CylinderGeometry(0.02, 0.035, 0.05, 10).translate(0, 0.25, 0), dark),
      ].map((part) => part.rotateX(0.35).translate(0, 0.44, 0)),
      tinted(new CylinderGeometry(0.03, 0.04, 0.12, 10).translate(0, 0.38, 0), gray),
      tinted(rod([0.15, -0.3, 0.1], [0.27, -0.66, 0.16], 0.007, 4), pale), tinted(rod([-0.15, -0.3, 0.1], [-0.27, -0.66, 0.16], 0.007, 4), pale), // antennas
      tinted(lathe([[0.03, -0.32], [0.05, -0.37], [0.08, -0.42]], 14), dark), // its small engine
    ]);
  }
}

// Fire: white at the engine, then rose, then nothing, in waves that run down. The shape is a cone that points down from y = 0.
export function fireMaterial() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { rose: { value: color('--ember') }, violet: { value: color('--dusk') }, mist: { value: color('--mist') }, now: { value: 0 } },
    vertexShader: `uniform float now; varying float down; varying float edge;
      void main() {
        vec3 at = position;
        down = -position.y;
        at.xz *= 1.0 + 0.13 * sin(down * 13.0 - now * 38.0) * down + 0.05 * sin(now * 61.0);
        vec4 seen = modelViewMatrix * vec4(at, 1.0);
        edge = abs(dot(normalize(normalMatrix * normal), normalize(seen.xyz)));
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: `uniform vec3 rose; uniform vec3 violet; uniform vec3 mist; uniform float now; varying float down; varying float edge;
      void main() {
        float heat = max(0.0, 1.0 - down) * edge * edge;
        float beat = 0.8 + 0.2 * sin(down * 22.0 - now * 45.0); // shock diamonds
        vec3 light = mix(violet, rose, smoothstep(0.0, 0.35, heat)) * heat * 1.9 + mist * 2.6 * pow(heat, 2.2) * beat;
        gl_FragColor = vec4(light, 1.0);
      }`,
  });
}
