// A fighter plane, nose along -z and roof along +y, in meters: 15 long, 10.6 wide.
//   const plane = buildPlane(n);        0 is dark and green, 1 is pale
//   stage.front.add(plane.lights);      its flames and its lamps, which follow it by themselves
//   plane.gun, plane.jets, plane.tips   where the rounds and the smoke leave it, in its own space
//   plane.burn(throttle, elapsed)       the flames of its engines, 0 to 1
import { BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CubicInterpolant, CylinderGeometry, Group, Mesh, Vector3 } from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, drawnTexture, glow, metal, neon, paint, ray } from '../scene.js';

const AROUND = 28; // points around the body
const AGAINST = { emissive: 0xffffff, emissiveIntensity: 0.16 }; // its color is still seen when the sun is behind it

// A skin over rings of points, closed at both ends. The drawing lies on it seen from above, or from the side.
function skin(rings, crease, side = false) {
  const wide = rings[0].length;
  const points = [...rings.flat(), ...[rings[0], rings.at(-1)].map((ring) => [0, 1, 2].map((k) => ring.reduce((sum, point) => sum + point[k], 0) / wide))];
  const faces = [];
  rings.forEach((_, ring) => {
    for (let n = 0; n < wide; n++) {
      const [a, b] = [ring * wide + n, ring * wide + ((n + 1) % wide)];
      if (ring < rings.length - 1) faces.push(a, b, a + wide, b, b + wide, a + wide);
      else faces.push(a, b, points.length - 1);
      if (!ring) faces.push(b, a, points.length - 2);
    }
  });
  const shape = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(points.flat()), 3));
  shape.setAttribute('uv', new BufferAttribute(new Float32Array(points.flatMap(([x, y, z]) => [side ? y / 12 + 0.55 : x / 12 + 0.5, 0.5 - z / 16])), 2));
  shape.setIndex(faces);
  const done = toCreasedNormals(shape, crease);
  shape.dispose();
  return done;
}

// A body from its nose to its tail: [z, half its width, how high, how low], with a sharp line on each side.
// Three rings out of four are drawn between the cuts, on a curve.
function rounded(cuts) {
  const curve = new CubicInterpolant(cuts.map((_, n) => n), cuts.flat(), 4);
  return Array.from({ length: 4 * cuts.length - 3 }, (_, n) => (n % 4 ? [...curve.evaluate(n / 4)].map((value, k) => (k ? Math.max(0.01, value) : value)) : cuts[n / 4]));
}
const body = (cuts, x = 0, y = 0, sharp = 0.75) => skin(rounded(cuts).map(([z, wide, up, down]) => Array.from({ length: AROUND }, (_, n) => {
  const turn = (n / AROUND) * 2 * Math.PI;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return [x + wide * Math.sign(c) * Math.abs(c) ** sharp, y + (s > 0 ? up : down) * Math.sign(s) * Math.abs(s) ** 1.05, z];
})), 0.7);

// A wing between two edges, each [x, y, z of its front, z of its back], thick at the first one.
function wing(root, tip, thick, side = false) {
  const lean = new Vector3(tip[0] - root[0], tip[1] - root[1], 0).normalize();
  const cut = ([x, y, front, back], high) => [[0, 0], [0.3, 1], [0.7, 0.8], [1, 0], [0.7, -0.8], [0.3, -1]].map(([share, up]) => [x - lean.y * up * high, y + lean.x * up * high, front + share * (back - front)]);
  const rings = [cut(root, thick / 2), cut(tip, thick / 6)];
  return skin(lean.x < 0 || (side && root[0] < 0) ? rings.map((ring) => ring.reverse()) : rings, 0.2, side);
}
const both = (make) => [1, -1].map(make);

// The panels, their edges, soot and a few marks. Drawn twice for each plane: seen from above, and its fins from the side.
function livery(base, mark, line, fins) {
  return drawnTexture(1024, (ctx) => {
    const [across, along] = [1024 / 12, 1024 / 16];
    ctx.fillStyle = base.getStyle();
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.translate(512, 512);
    for (let n = 0; n < 240; n++) { // no two panels were painted on the same day
      const [x, z, wide, long] = [(Math.random() - 0.5) * 12, (Math.random() - 0.5) * 16, 0.4 + 1.4 * Math.random(), 0.4 + 1.8 * Math.random()];
      ctx.fillStyle = `rgb(${Math.random() < 0.6 ? '0 0 0' : '255 255 255'} / ${0.07 * Math.random()})`;
      for (const side of [1, -1]) ctx.fillRect(side * x * across, z * along, side * wide * across, long * along);
    }
    ctx.strokeStyle = line;
    ctx.lineWidth = 1.6;
    const path = (...spots) => { for (const side of [1, -1]) { ctx.beginPath(); spots.forEach(([x, z]) => ctx.lineTo(side * x * across, z * along)); ctx.stroke(); } };
    if (fins) {
      ctx.translate(0.6 * across, 0); // x is now the height
      path([0.5, 5.6], [2.7, 6.5]); // rudder
      path([1.1, 3.6], [1.1, 7]);
      path([1.9, 4], [1.9, 7]);
      path([0.4, 4.6], [2.6, 6]);
      ctx.fillStyle = mark.getStyle();
      ctx.fillRect(2.2 * across, 3 * along, 0.28 * across, 5 * along);
      ctx.fillRect(2.56 * across, 3 * along, 0.08 * across, 5 * along);
      return;
    }
    for (const z of [-6.4, -5.3, -1.4, 0.2, 1.9, 3.4, 5]) path([0, z], [1.7, z]);
    path([0.45, -1.2], [0.45, 6.2]);
    path([1.05, -3], [1.05, 6.2]);
    path([1.6, 3.2], [5.1, 3.35]); // flaps
    path([3.2, 3.3], [3.2, 4.2]);
    path([2.2, -0.4], [5, 2.6]);
    path([2.4, 0.2], [2.4, 4]);
    path([3.8, 1.4], [3.8, 4]);
    path([2.4, 1.8], [4.9, 2.7]);
    ctx.fillStyle = mark.getStyle();
    for (const side of [1, -1]) { // one band across each wing
      ctx.beginPath();
      [[4.15, 1.2], [4.5, 1.5], [4.5, 4.2], [4.15, 4.2]].forEach(([x, z]) => ctx.lineTo(side * x * across, z * along));
      ctx.fill();
    }
    const soot = ctx.createLinearGradient(0, 4.4 * along, 0, 7 * along);
    soot.addColorStop(0, 'rgb(0 0 0 / 0)');
    soot.addColorStop(1, 'rgb(0 0 0 / 0.6)');
    ctx.fillStyle = soot;
    ctx.fillRect(-1.5 * across, 4.4 * along, 3 * across, 4 * along);
  });
}

// Bright by the engine, with the rings that a fast jet draws, then nothing.
let flame;
const flameTexture = () => (flame ??= drawnTexture(64, (ctx) => {
  for (let y = 0; y < 64; y++) { // the tip is at the top
    const far = 1 - y / 64;
    ctx.fillStyle = `hsl(${22 + 12 * far} 90% ${100 * (1 - far) ** 1.6 * (0.62 + 0.38 * Math.cos(far * 26) ** 2)}%)`;
    ctx.fillRect(0, y, 64, 1);
  }
}));

export function buildPlane(n) {
  const plane = new Group();
  const [night, ink, sun, mist, steel, red] = ['--night', '--ink', '--sun', '--mist', '--steel', '--red'].map(color);
  const base = n ? mist.clone().lerp(steel, 0.35) : night.clone().lerp(sun, 0.16);
  const add = (shapes, material) => {
    const mesh = new Mesh(shapes.length > 1 ? mergeGeometries(shapes) : shapes[0], material);
    mesh.castShadow = mesh.receiveShadow = true;
    plane.add(mesh);
    return mesh;
  };
  const [skinned, finned] = [false, true].map((fins) => livery(base, n ? night : sun.clone().multiplyScalar(0.8), n ? 'rgb(0 0 0 / 0.34)' : 'rgb(0 0 0 / 0.6)', fins));
  add([
    body([[-7.5, 0.03, 0.02, 0.02], [-7, 0.17, 0.14, 0.12], [-6.2, 0.38, 0.32, 0.26], [-5.2, 0.6, 0.48, 0.38], [-3.8, 0.82, 0.62, 0.48], [-2.2, 1.05, 0.76, 0.6], [-0.4, 1.35, 0.82, 0.68], [2, 1.45, 0.76, 0.66], [4.4, 1.35, 0.6, 0.54], [6.3, 1.1, 0.42, 0.42]]),
    ...both((side) => body([[-2.5, 0.3, 0.42, 0.42], [-1.4, 0.42, 0.5, 0.46], [1, 0.5, 0.5, 0.44], [4.6, 0.3, 0.3, 0.3]], side * 1.28, -0.12, 0.45)), // air for the engines
    ...both((side) => wing([side * 1.2, 0.08, -1.9, 4.5], [side * 5.3, -0.08, 2.35, 3.95], 0.3)),
    ...both((side) => wing([side * 0.55, 0.12, -4.9, -0.5], [side * 1.75, 0.08, -1.3, -0.5], 0.12)),
    ...both((side) => wing([side * 1, 0, 4.9, 7], [side * 3.4, -0.12, 6.5, 7.5], 0.18)),
  ], metal(0xffffff, { map: skinned, emissiveMap: skinned, ...AGAINST, metalness: 0.35, roughness: 0.48 }));
  add(both((side) => wing([side * 1.15, 0.35, 3.4, 6.5], [side * 2.05, 2.75, 5.5, 6.9], 0.17, true)), metal(0xffffff, { map: finned, emissiveMap: finned, ...AGAINST, metalness: 0.35, roughness: 0.48 }));
  add([body([[-5.6, 0.04, 0.02, 0.1], [-5, 0.27, 0.36, 0.1], [-4, 0.38, 0.62, 0.1], [-3, 0.38, 0.62, 0.1], [-1.6, 0.26, 0.38, 0.1], [-0.2, 0.05, 0.08, 0.1]], 0, 0.42, 1)], metal(mist.clone().multiplyScalar(0.3), { metalness: 1, roughness: 0.06, envMapIntensity: 1.6 }));
  add([[-4.35, 0.375, 0.56], [-1.95, 0.31, 0.45]].map(([z, wide, up]) => body([[z, wide + 0.015, up + 0.015, 0.1], [z + 0.09, wide + 0.02, up + 0.02, 0.1]], 0, 0.42, 1)).concat(body([[-8.3, 0.012, 0.012, 0.012], [-7.4, 0.03, 0.03, 0.03]])), metal(steel.clone().multiplyScalar(0.5)));
  add(both((side) => body([[-2.53, 0.24, 0.36, 0.36], [-2.51, 0.24, 0.36, 0.36]], side * 1.28, -0.12, 0.45)), paint(0x000000, { roughness: 1 }));
  add(both((side) => new CylinderGeometry(0.5, 0.42, 1.2, 20, 1, true).rotateX(-Math.PI / 2).translate(side * 0.58, 0, 6.8)), metal(ink.clone().lerp(steel, 0.2), { side: 2 }));

  const heat = neon(new Color(1, 0.5, 0.25), 2.5);
  add(both((side) => new CircleGeometry(0.4, 20).translate(side * 0.58, 0, 6.5)), heat).castShadow = false;
  const flames = add(both((side) => new ConeGeometry(0.4, 1, 16, 1, true).rotateX(Math.PI / 2).translate(side * 0.58, 0, 0.5)), ray({ color: new Color(2, 0.9, 0.6), map: flameTexture(), side: 2 }));
  flames.castShadow = flames.receiveShadow = false;
  flames.position.z = 7.1;
  const shine = both((side) => glow(new Color(1, 0.5, 0.3), 2.2, 0.5));
  shine.forEach((light, k) => light.position.set(k ? -0.58 : 0.58, 0, 7.5));
  const lamps = [[5.3, sun], [-5.3, red]].map(([x, value]) => Object.assign(glow(value, 1.1, 0.9), { x }));
  lamps.forEach((lamp) => lamp.position.set(lamp.x, -0.08, 3.1));
  plane.lights = new Group().add(flames, ...shine, ...lamps);
  Object.assign(plane.lights, { matrix: plane.matrixWorld, matrixAutoUpdate: false });

  let power = 0.5;
  plane.gun = new Vector3(0.62, 0.42, -4.6);
  plane.jets = both((side) => new Vector3(side * 0.58, 0, 7.4));
  plane.tips = [-5.3, 5.3].map((x) => new Vector3(x, -0.08, 3.4));
  plane.burn = (throttle, elapsed) => {
    power += (throttle - power) * (1 - Math.exp(-elapsed / 250));
    const flicker = 0.92 + 0.16 * Math.random();
    flames.scale.z = 0.5 + 5.5 * power ** 2 * flicker;
    flames.material.opacity = 0.1 + 0.6 * power;
    heat.emissiveIntensity = 0.8 + 3 * power;
    for (const light of shine) light.material.opacity = (0.15 + 0.5 * power) * flicker;
  };
  return plane;
}
