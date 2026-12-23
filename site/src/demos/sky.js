// What lies behind the trees: mountains with snow on their tops, and stars.
//   scene.add(mountains({ period: 24, copies: 5, near: 38, far: 56, height: 9 }));   the same shapes come back every `period`
//   scene.add(stars(160, 90, 24, 60));                                               160 of them, over 90 x 24, 60 away
import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, MathUtils, Matrix4, Points, PointsMaterial } from 'three';
import { color, haloTexture, paint } from './scene.js';

const { lerp, smoothstep, smootherstep } = MathUtils;

// Always the same mountains, so that nobody gets an ugly range.
const dice = (a, b) => {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

// Smooth random heights between 0 and 1, the same again after `around` steps along x.
function noise(x, z, around) {
  const [a, b] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [smootherstep(x - a, 0, 1), smootherstep(z - b, 0, 1)];
  const [left, right] = [a % around, (a + 1) % around];
  return lerp(lerp(dice(left, b), dice(right, b), u), lerp(dice(left, b + 1), dice(right, b + 1), u), v);
}

// Sharp ridges with smaller ones on their sides, but not in the valleys.
function rough(x, z, period) {
  let [sum, share, cells, before] = [0, 0.55, Math.round(period / 8), 1];
  for (let n = 0; n < 6; n++) {
    const ridge = (1 - Math.abs(2 * noise((x / period) * cells, (z / period) * cells + 17 * n, cells) - 1)) ** 2;
    sum += share * ridge * before;
    before = ridge;
    share *= 0.5;
    cells *= 2;
  }
  return sum;
}

export function mountains({ period, copies, near, far, height }) {
  const step = 0.25;
  const across = Math.round(period / step);
  const deep = Math.round((far - near) / step);
  const heights = new Float32Array((across + 1) * (deep + 1));
  const points = [];
  const faces = [];
  for (let row = 0; row <= deep; row++) {
    for (let column = 0; column <= across; column++) {
      const [x, share] = [(column / across) * period, row / deep];
      const n = row * (across + 1) + column;
      heights[n] = height * smoothstep(share, 0, 0.75) * (0.25 + rough(x, row * step, period)) - 0.3;
      points.push(x, heights[n], -near - row * step);
      if (row < deep && column < across) faces.push(n, n + 1, n + across + 1, n + 1, n + across + 2, n + across + 1);
    }
  }
  const land = new BufferGeometry();
  land.setAttribute('position', new Float32BufferAttribute(points, 3));
  land.setIndex(faces);
  land.computeVertexNormals();
  const normals = land.getAttribute('normal');
  const [night, green, steel, snow] = ['--night', '--green', '--steel', '--sky'].map(color);
  const grass = night.clone().lerp(green, 0.3);
  const rock = night.clone().lerp(steel, 0.3);
  snow.multiplyScalar(0.75);
  const shade = new Color();
  const colors = new Float32Array(points.length);
  for (let n = 0; n < heights.length; n++) {
    const flat = normals.getY(n);
    shade.copy(grass).lerp(rock, smoothstep(heights[n] / height, 0.15, 0.4));
    shade.lerp(snow, smoothstep(heights[n] / height + 0.2 * dice(n, 3) - 0.1, 0.62, 0.9) * smoothstep(flat, 0.4, 0.7)); // it slides off the cliffs
    shade.toArray(colors, 3 * n);
  }
  land.setAttribute('color', new BufferAttribute(colors, 3));
  const range = new InstancedMesh(land, paint(0xffffff, { vertexColors: true, roughness: 1, envMapIntensity: 0.4 }), copies);
  for (let n = 0; n < copies; n++) range.setMatrixAt(n, new Matrix4().makeTranslation((n - copies / 2) * period, 0, 0));
  range.frustumCulled = false;
  return range;
}

export function stars(count, wide, high, away) {
  const [places, colors] = [[], []];
  for (let n = 0; n < count; n++) {
    places.push((Math.random() - 0.5) * wide, Math.random() * high, -away);
    const bright = 0.15 + 0.85 * Math.random() ** 3;
    colors.push(bright, bright, bright);
  }
  const sky = new BufferGeometry();
  sky.setAttribute('position', new Float32BufferAttribute(places, 3));
  sky.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return new Points(sky, new PointsMaterial({ map: haloTexture(), color: color('--mist'), vertexColors: true, size: 0.4, transparent: true, depthWrite: false, fog: false }));
}
