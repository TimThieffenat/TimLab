// The moon, for the night skies.
//   scene.add(moon(2.4));     of that radius, in the plane of z = 0, with its light around it
import { CircleGeometry, MathUtils, Mesh, MeshBasicMaterial } from 'three';
import { color, drawnTexture, glow, inSlices } from './scene.js';
import { dice, noise } from './sky.js';

const { smoothstep } = MathUtils;

// Its seas, about where they are on ours: [x, y, radius], the moon being a disc of radius 1.
const SEAS = [[-0.28, 0.45, 0.34], [0.22, 0.42, 0.23], [0.4, 0.14, 0.27], [-0.62, 0.12, 0.36], [-0.2, -0.3, 0.24], [0.74, 0.28, 0.13], [0.63, -0.1, 0.18], [-0.5, -0.38, 0.15]];
const RAYS = [[-0.13, -0.68, 0.055, 1], [-0.34, 0.14, 0.04, 0.5], [-0.62, 0.36, 0.03, 0.45]]; // young craters, with bright dust thrown far around

// The face of the moon: seas, and craters whose rims catch the light. The sun is on its upper left, so its other edge
// melts into the night. Drawn once for all scenes, on a disc, with a yield between small steps.
let face;
function moonFace(size) {
  if (face) return face;
  face = drawnTexture(size, () => {});
  inSlices(drawFace(face, size));
  return face;
}

function* drawFace(texture, size) {
  const rough = (x, y) => { let sum = 0; for (let [scale, weight] = [3, 0.5]; scale < 50; scale *= 2, weight /= 2) sum += weight * noise((x + 2) * scale, (y + 2) * scale, 1e6); return sum; };
  const count = size * size;
  const [ground, dust, sea] = [0, 1, 2].map(() => new Float32Array(count));
  const spot = (n) => [((n % size) + 0.5) / size * 2 - 1, 1 - (Math.floor(n / size) + 0.5) / size * 2];
  for (let n = 0; n < count; n++) {
    if (n % size === 0) yield;
    const [x, y] = spot(n);
    if (x * x + y * y > 1) continue;
    const bent = rough(x, y) - 0.5;
    let deep = 0;
    for (const [a, b, wide] of SEAS) deep = Math.max(deep, 1.15 - Math.hypot(x - a, y - b) / wide + 1.5 * bent);
    sea[n] = smoothstep(deep, 0, 0.5);
    ground[n] = 0.035 * bent * (1 - 0.75 * sea[n]);
  }
  const craters = RAYS.map(([x, y, wide]) => [x, y, wide]);
  for (let n = 0; n < 700; n++) {
    const [far, turn] = [Math.sqrt(dice(n, 1)), 2 * Math.PI * dice(n, 2)];
    craters.push([far * Math.cos(turn), far * Math.sin(turn), Math.min(0.1, 0.011 * dice(n, 3) ** -0.5)]);
  }
  for (const [which, [a, b, wide]] of craters.entries()) {
    if (which % 20 === 0) yield;
    const c = Math.sqrt(Math.max(0, 1 - a * a - b * b));
    const reach = 1.7 * wide;
    const [left, right, top, low] = [a - reach, a + reach, 1 - b - reach, 1 - b + reach].map((v, n) => MathUtils.clamp(Math.floor((n < 2 ? v + 1 : v) / 2 * size), 0, size - 1));
    const middle = MathUtils.clamp(Math.floor((1 - b) / 2 * size), 0, size - 1) * size + MathUtils.clamp(Math.floor((a + 1) / 2 * size), 0, size - 1);
    if (which >= RAYS.length && sea[middle] > 0.5 && dice(which, 4) < 0.8) continue; // seas are younger, and smoother
    for (let row = top; row <= low; row++) for (let column = left; column <= right; column++) {
      const n = row * size + column;
      const [x, y] = spot(n);
      const rest = 1 - x * x - y * y;
      if (rest < 0) continue;
      const out = Math.hypot(x - a, y - b, Math.sqrt(rest) - c) / wide; // along the ball: round craters look flat near its edge
      if (out > 1.7) continue;
      ground[n] += Math.min(1, 4 * Math.sqrt(rest)) * wide * (0.16 * Math.min(0, Math.max(-0.7, out * out - 1)) + 0.07 * Math.exp(-(((out - 1) / 0.2) ** 2)));
    }
  }
  for (let n = 0; n < count; n++) {
    if (n % size === 0) yield;
    const [x, y] = spot(n);
    for (const [a, b, wide, bright] of RAYS) {
      const [far, turn] = [Math.hypot(x - a, y - b), Math.atan2(y - b, x - a)];
      const beam = Math.max(0, noise((turn + 4) * 5, 3 + 40 * wide, 1e6) - 0.45) * 2;
      dust[n] += bright * (0.5 * Math.exp(-((far / (wide * 1.8)) ** 2)) + 0.4 * beam * Math.exp(-far / (wide * 9)));
    }
  }
  const ctx = texture.image.getContext('2d');
  const image = ctx.createImageData(size, size);
  const [sunX, sunY, sunZ] = [-0.56, 0.36, 0.745];
  for (let n = 0; n < count; n++) {
    if (n % size === 0) yield;
    const [x, y] = spot(n);
    const away = Math.hypot(x, y);
    if (away >= 1) continue;
    const [right, down] = [ground[n + 1] - ground[n - 1] || 0, ground[n - size] - ground[n + size] || 0].map((step) => MathUtils.clamp(step * size / 4, -1.2, 1.2));
    const [nx, ny, nz] = [x - right, y - down, Math.sqrt(1 - away * away)];
    const facing = (nx * sunX + ny * sunY + nz * sunZ) / Math.hypot(nx, ny, nz);
    const light = Math.max(0, facing) ** 0.7; // dust sends light back: flatter than a ball
    const shade = light * (0.86 - 0.4 * sea[n] + 0.3 * dust[n] + 0.22 * (rough(x * 2, y * 2) - 0.5));
    const edge = Math.min(1, (1 - away) * size / 3);
    // Seas are a little blue, and what the sun leaves is violet like the sky.
    const cold = 0.05 * sea[n] + 0.1 * (1 - light);
    image.data.set([255 * shade * (1 - cold), 255 * shade * (1 - 1.1 * cold), 255 * shade * (1 + 0.4 * cold), 255 * edge * smoothstep(light, 0, 0.45) * smoothstep(x * sunX + y * sunY + Math.sqrt(1 - away * away) * sunZ, -0.05, 0.12)], 4 * n);
  }
  ctx.putImageData(image, 0, 0);
  texture.needsUpdate = true;
}

export function moon(radius) {
  const disc = new Mesh(new CircleGeometry(radius, 96), new MeshBasicMaterial({ map: moonFace(320), transparent: true, depthWrite: false, fog: false }));
  // A tight light around it, and a wide one that fades in the sky.
  for (const [size, strength, tint] of [[4.6, 0.4, color('--mist')], [12, 0.3, color('--dusk').lerp(color('--mist'), 0.3)]]) {
    const shine = glow(tint, size * radius, strength);
    shine.material.fog = false;
    shine.position.set(-0.12 * radius, 0.08 * radius, -0.5);
    disc.add(shine);
  }
  return disc;
}
