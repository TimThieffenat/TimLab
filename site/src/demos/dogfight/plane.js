// A fighter plane, nose along -z and roof along +y, in meters: 15 long, 10.6 wide.
// It shares its lacquer, its stripes, its glass and its engines with the car and the rocket: bodywork.js.
//   const plane = buildPlane(n);        0 is green, 1 is pale
//   stage.front.add(plane.lights);      its flames and its lamps, which follow it by themselves
//   plane.gun, plane.jets, plane.tips   where the rounds and the smoke leave it, in its own space
//   plane.burn(throttle, elapsed)       the flames of its engines, 0 to 1
import { BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CubicInterpolant, Group, Mesh, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { finishes, graphite, lacquer, nozzle } from '../bodywork.js';
import { merged } from '../parts.js';
import { color, drawnTexture, glow, neon, paint, ray } from '../scene.js';

const AROUND = 40; // points around the body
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

// A wing through cuts from its root to its tip, each [x, y, z of its front, z of its back], thick at the first one. It is round
// in front, sharp behind, and its tip is rounded off.
const SLICE = [[0, 0], [0.015, 0.36], [0.06, 0.68], [0.18, 0.95], [0.38, 1], [0.7, 0.6], [1, 0.06], [1, -0.06], [0.7, -0.6], [0.38, -1], [0.18, -0.95], [0.06, -0.68], [0.015, -0.36]];
function wing(cuts, thick, side = false) {
  const [root, tip] = [cuts[0], cuts.at(-1)];
  const lean = new Vector3(tip[0] - root[0], tip[1] - root[1], 0).normalize();
  const cut = ([x, y, front, back], high) => SLICE.map(([share, up]) => [x - lean.y * up * high, y + lean.x * up * high, front + share * (back - front)]);
  const [x, y, front, back] = tip;
  const rings = cuts.map((place, n) => cut(place, (thick / 2) * (1 - (0.7 * n) / (cuts.length - 1))));
  for (const [out, less] of [[0.05, 0.06], [0.085, 0.16], [0.1, 0.32]]) rings.push(cut([x + lean.x * out, y + lean.y * out, front + (back - front) * less, back - (back - front) * less * 0.4], thick * 0.13 * (1 - 2 * less)));
  return skin(lean.x < 0 || (side && root[0] < 0) ? rings.map((ring) => ring.reverse()) : rings, 0.6, side);
}
const both = (make) => [1, -1].map(make);

// The paint: one color, graphite where the air or the engines are hard on it, the edges of a few panels, and two stripes.
// Drawn twice for each plane: seen from above, and its fins from the side.
function livery(base, mark, dark, line, fins) {
  const picture = drawnTexture(2048, (ctx) => {
    const [across, along] = [2048 / 12, 2048 / 16];
    ctx.fillStyle = base.getStyle();
    ctx.fillRect(0, 0, 2048, 2048);
    ctx.translate(1024, 1024);
    ctx.lineWidth = 2.6;
    const shape = (spots, tint) => { for (const side of fins ? [1] : [1, -1]) {
      ctx.beginPath();
      spots.forEach(([x, z]) => ctx.lineTo(side * x * across, z * along));
      if (tint) { ctx.fillStyle = tint.getStyle(); ctx.fill(); } else { ctx.strokeStyle = line; ctx.stroke(); }
    } };
    if (fins) {
      ctx.translate(0.6 * across, 0); // x is now the height, and the front is at the top
      shape([[0.3, 5.95], [2.9, 6.55], [2.9, 8], [0.3, 8]], base.clone().multiplyScalar(0.82)); // rudder
      shape([[0.5, 6], [2.55, 6.47]]);
      shape([[1.05, 3.6], [1.05, 7]]);
      shape([[1.72, 3], [2.08, 3], [2.08, 8], [1.72, 8]], mark);
      shape([[2.18, 3], [2.28, 3], [2.28, 8], [2.18, 8]], mark);
      shape([[2.52, 3], [3.2, 3], [3.2, 8], [2.52, 8]], dark);
      return;
    }
    shape([[0, -8], [1, -8], [1, -6.15], [0, -6.35]], dark); // the radar in the nose
    shape([[0, -5.9], [0.36, -5.5], [0.4, -5], [0, -5]], dark); // no glare for the pilot
    shape([[1.85, -3], [5.6, 1], [5.6, 2.95], [1.85, -0.75]], dark); // the front edges
    for (const z of [-4.75, -1.35, 1.2, 3.2]) shape([[0, z], [1.08, z]]);
    shape([[0.5, -0.9], [0.5, 4.9]]);
    shape([[1.1, -1.2], [1.1, 5.2]]);
    shape([[1.3, 3.1], [3.3, 3.2], [3.3, 5], [1.3, 5]], base.clone().multiplyScalar(0.86)); // flaps
    shape([[1.5, 4.5], [1.5, 3.12], [3.3, 3.2], [3.3, 4.4]]);
    shape([[3.38, 4.4], [3.38, 3.05], [3.85, 3.1]]);
    shape([[1.7, 0.5], [3.7, 2.35]]);
    shape([[2.4, 1.15], [2.4, 3.12]]);
    shape([[3.92, -1], [4.38, -1], [4.38, 5], [3.92, 5]], mark); // one wide stripe, one thin
    shape([[4.5, -1], [4.62, -1], [4.62, 5], [4.5, 5]], mark);
    shape([[2.7, 6], [2.95, 6], [2.95, 8], [2.7, 8]], mark);
    const soot = ctx.createLinearGradient(0, 4.7 * along, 0, 6.2 * along);
    soot.addColorStop(0, `rgb(${dark.getStyle().match(/[\d.]+/g).slice(0, 3).join(' ')} / 0)`);
    soot.addColorStop(1, dark.getStyle());
    ctx.fillStyle = soot;
    ctx.fillRect(-0.98 * across, 4.7 * along, 1.96 * across, 4 * along);
  });
  return Object.assign(picture, { colorSpace: SRGBColorSpace });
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
  const [night, ink, sun, mist, red] = ['--night', '--ink', '--sun', '--mist', '--red'].map(color);
  const base = n ? mist.clone().multiplyScalar(0.75) : sun.clone().lerp(ink, 0.2);
  const add = (shapes, material) => {
    const mesh = new Mesh(merged(shapes), material);
    mesh.castShadow = mesh.receiveShadow = true;
    plane.add(mesh);
    return mesh;
  };
  const bare = (shapes) => shapes.map((shape) => shape.deleteAttribute('uv'));
  const { trim, glass, steel: bright } = finishes(base);
  const [skinned, finned] = [false, true].map((fins) => livery(base, n ? night : mist.clone().multiplyScalar(0.85), graphite(), 'rgb(0 0 0 / 0.5)', fins));
  add([
    body([[-7.5, 0.03, 0.02, 0.02], [-7, 0.17, 0.14, 0.12], [-6.2, 0.38, 0.31, 0.26], [-5.2, 0.6, 0.47, 0.38], [-3.8, 0.82, 0.61, 0.48], [-2.2, 1.05, 0.74, 0.58], [-0.4, 1.3, 0.8, 0.64], [2, 1.4, 0.74, 0.62], [4.4, 1.3, 0.6, 0.54], [6.3, 1.08, 0.46, 0.44]]),
    ...both((side) => body([[-2.6, 0.36, 0.4, 0.42], [-1.4, 0.46, 0.48, 0.46], [1, 0.5, 0.48, 0.44], [3.2, 0.42, 0.38, 0.36], [5.2, 0.16, 0.16, 0.16]], side * 1.3, -0.12, 0.5)), // air for the engines
    ...both((side) => wing([[side * 1.1, 0.08, -2.3, 4.5], [side * 1.9, 0.07, -0.95, 4.42], [side * 3.6, 0, 0.75, 4.2], [side * 5.2, -0.08, 2.3, 3.98]], 0.34)),
    ...both((side) => wing([[side * 0.55, 0.12, -5.1, -0.5], [side * 0.95, 0.12, -4.1, -0.5], [side * 1.35, 0.1, -2.9, -0.5], [side * 1.75, 0.08, -1.2, -0.5]], 0.14)), // from the cockpit to the wings
    ...both((side) => wing([[side * 0.95, 0, 4.9, 7.05], [side * 2, -0.05, 5.6, 7.2], [side * 3.35, -0.12, 6.5, 7.5]], 0.18)),
  ], lacquer(0xffffff, { map: skinned, emissiveMap: skinned, ...AGAINST }));
  add(both((side) => wing([[side * 1.1, 0.35, 3.4, 6.5], [side * 1.55, 1.5, 4.5, 6.7], [side * 2.05, 2.75, 5.55, 6.95]], 0.19, true)), lacquer(0xffffff, { map: finned, emissiveMap: finned, ...AGAINST }));
  add(bare([body([[-5.7, 0.03, 0.02, 0.1], [-5.2, 0.24, 0.3, 0.1], [-4.4, 0.36, 0.56, 0.1], [-3.5, 0.39, 0.64, 0.1], [-2.4, 0.34, 0.54, 0.1], [-1.2, 0.2, 0.3, 0.1], [-0.1, 0.03, 0.05, 0.1]], 0, 0.42, 1)]), glass);
  add(bare([
    ...[[-4.45, 0.355, 0.55], [-2.3, 0.332, 0.525]].map(([z, wide, up]) => body([[z, wide + 0.02, up + 0.02, 0.1], [z + 0.1, wide + 0.024, up + 0.026, 0.1]], 0, 0.42, 1)), // the frame of the canopy
    ...both((side) => body([[-2.78, 0.35, 0.39, 0.41], [-2.7, 0.39, 0.43, 0.45], [-2.6, 0.41, 0.45, 0.47], [-2.5, 0.41, 0.45, 0.47]], side * 1.3, -0.12, 0.5)), // the lips of the intakes
    ...both((side) => body([[1.9, 0.02, 0.02, 0.02], [2.2, 0.075, 0.075, 0.075], [4.1, 0.075, 0.075, 0.075], [4.5, 0.03, 0.03, 0.03]], side * 5.3, -0.08, 1)), // a slim pod at the end of each wing
    ...both((side) => nozzle(0.52, 0.95, 16).rotateX(-Math.PI / 2).translate(side * 0.58, 0, 6.25)),
  ]), Object.assign(trim, { side: 2 }));
  add(bare([body([[-8.3, 0.012, 0.012, 0.012], [-7.4, 0.03, 0.03, 0.03]]), ...both((side) => new TorusGeometry(0.535, 0.022, 8, 32).translate(side * 0.58, 0, 6.27))]), bright);
  add(bare(both((side) => body([[-2.8, 0.31, 0.35, 0.37], [-2.79, 0.31, 0.35, 0.37]], side * 1.3, -0.12, 0.5))), paint(0x000000, { roughness: 1 }));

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
