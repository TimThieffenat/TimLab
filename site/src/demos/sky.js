// What lies behind the games: the sky of a late sunset, mountains with snow on their tops, and stars.
//   scene.add(sunset({ high: 0.13, side: -0.3 }));   the violet ends at that height; the sun has set on that side, in radians
//   scene.add(mountains({ period: 60, copies: 3, near: 38, far: 56, height: 12, seed: 1 }));   the same shapes come back every `period`
//   scene.add(stars(160, 90, 24, 60));                                                       160 of them, over 90 x 24, 60 away
import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, MathUtils, Matrix4, Mesh, Points, PointsMaterial, ShaderMaterial, SphereGeometry, BackSide } from 'three';
import { daylight, openness, rocky } from './rocks.js';
import { color, driftTexture, haloTexture, paint } from './scene.js';

const { lerp, smoothstep, smootherstep } = MathUtils;
const STEP = 0.24; // between two points of the mountains
const AGES = 40; // steps of the erosion
const WAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

// Always the same mountains, so that nobody gets an ugly range.
export const dice = (a, b) => {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

// Smooth random heights between 0 and 1, the same again after `around` steps along x.
export function noise(x, z, around) {
  const [a, b] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [smootherstep(x - a, 0, 1), smootherstep(z - b, 0, 1)];
  const [left, right] = [a % around, (a + 1) % around];
  return lerp(lerp(dice(left, b), dice(right, b), u), lerp(dice(left, b + 1), dice(right, b + 1), u), v);
}

// Mountains made as nature does: the ground rises, and the rain that runs down digs valleys, deeper where more water
// passes. What is left between them are ridges and summits. lift(column, row) is how fast the ground rises there: water
// leaves where it is 0. The last column is next to the first one. All lengths are in steps, and x and z are where each
// point is. In small steps, with a yield between them so that a page can answer.
export function* erode(columns, rows, seed, lift) {
  const count = columns * rows;
  const [x, z, ground, rise] = [0, 1, 2, 3].map(() => new Float64Array(count));
  for (let n = 0; n < count; n++) {
    const [column, row] = [n % columns, Math.floor(n / columns)];
    x[n] = column + 0.7 * (dice(n, seed) - 0.5); // never in line, or valleys would be too
    z[n] = row + (row % (rows - 1) ? 0.7 * (dice(n, seed + 0.5) - 0.5) : 0);
    rise[n] = lift(column, row);
    ground[n] = rise[n] * (45 + 5 * dice(n, seed + 0.7));
    if (column === 0) yield;
  }
  // The eight neighbors of each point, and one over how far they are: dividing is slow.
  const [next, near] = [new Int32Array(8 * count), new Float64Array(8 * count)];
  for (let n = 0; n < count; n++) {
    const column = n % columns;
    if (column === 0) yield;
    for (let way = 0; way < 8; way++) {
      const other = n - column + WAYS[way][1] * columns + ((column + WAYS[way][0] + columns) % columns);
      next[8 * n + way] = n;
      if (other < 0 || other >= count) continue;
      next[8 * n + way] = other;
      near[8 * n + way] = 1 / Math.hypot(((x[other] - x[n] + 1.5 * columns) % columns) - columns / 2, z[other] - z[n]);
    }
  }
  const [below, gap, water, order] = [new Int32Array(count), new Float64Array(count), new Float64Array(count), new Int32Array(count)];
  const [first, brother] = [new Int32Array(count), new Int32Array(count)]; // who sends its water to each point
  for (let age = 0; age < AGES; age++) {
    yield;
    first.fill(-1);
    water.fill(1);
    let found = 0;
    for (let n = 0; n < count; n++) {
      below[n] = n;
      const high = ground[n];
      let steepest = 0;
      if (rise[n]) {
        for (let k = 8 * n; k < 8 * n + 8; k++) {
          const slope = (high - ground[next[k]]) * near[k];
          if (slope <= steepest) continue;
          steepest = slope;
          below[n] = next[k];
          gap[n] = 1 / near[k];
        }
      }
      if (below[n] === n) order[found++] = n;
      else {
        brother[n] = first[below[n]];
        first[below[n]] = n;
      }
    }
    // From the bottom of the valleys up to the summits.
    for (let n = 0; n < found; n++) for (let from = first[order[n]]; from >= 0; from = brother[from]) order[found++] = from;
    for (let n = count - 1; n >= 0; n--) if (below[order[n]] !== order[n]) water[below[order[n]]] += water[order[n]];
    for (let k = 0; k < count; k++) {
      const n = order[k];
      ground[n] += rise[n];
      if (below[n] === n) continue;
      const low = ground[below[n]];
      const dug = (0.06 * Math.sqrt(Math.max(0, water[n] - 12))) / gap[n]; // a few drops dig nothing
      ground[n] = Math.min((ground[n] + dug * low) / (1 + dug), low + 1.25 * gap[n]); // too steep, it falls down
    }
  }
  return { x, z, ground };
}

export function mountains({ period, copies, near, far, height, seed = 0 }) {
  const columns = Math.round(period / STEP);
  const rows = Math.round((far - near) / STEP) + 1;
  const cells = Math.round(period / 8);
  const work = erode(columns, rows, seed, (column, row) => smoothstep(Math.min(row, rows - 1 - row) / (rows / 2), 0, 1)
    * (0.15 + 2.6 * noise((column / columns) * cells, (row / columns) * cells + 9 * seed, cells) ** 2));
  let step = work.next();
  while (!step.done) step = work.next();
  const { x, z, ground } = step.value;
  // Water makes slopes too smooth: broken rock stands out of them, more on the way up.
  const rough = [84, 210].map((period) => (n) => (1 - Math.abs(2 * noise((x[n] / columns) * period, (z[n] / columns) * period, period) - 1)) ** 2);
  for (let n = 0; n < ground.length; n++) ground[n] += 0.045 * Math.min(ground[n], 12) * (0.5 * rough[0](n) + 0.5 * rough[1](n) - 0.4);
  let top = 0;
  for (const high of ground) top = Math.max(top, high);
  const wide = columns + 1; // the first column comes again at the end
  const from = (n) => n - Math.floor(n / wide) - (n % wide === columns ? columns : 0);
  const points = new Float32Array(3 * wide * rows);
  const faces = [];
  for (let n = 0; n < wide * rows; n++) {
    const at = from(n);
    points[3 * n] = (x[at] + (n % wide === columns ? columns : 0)) * STEP;
    points[3 * n + 1] = (ground[at] / top) * height - 0.3;
    points[3 * n + 2] = -near - z[at] * STEP;
    if (n % wide < columns && n < wide * (rows - 1)) faces.push(n, n + 1, n + wide, n + 1, n + wide + 1, n + wide);
  }
  const land = new BufferGeometry();
  land.setAttribute('position', new BufferAttribute(points, 3));
  land.setIndex(faces);
  land.computeVertexNormals();
  const normals = land.getAttribute('normal');
  for (let end = columns; end < wide * rows; end += wide) { // no seam where the two ends meet
    const start = end - columns;
    const sum = [0, 1, 2].map((axis) => normals.getComponent(end, axis) + normals.getComponent(start, axis));
    const long = Math.hypot(...sum);
    for (const n of [end, start]) normals.setXYZ(n, ...sum.map((v) => v / long));
  }
  const [night, green, steel, snow] = ['--night', '--green', '--steel', '--mist'].map(color);
  const grass = night.clone().lerp(green, 0.2);
  const rock = night.clone().lerp(steel, 0.16);
  const shade = new Color();
  const colors = new Float32Array(points.length);
  const cover = new Float32Array(3 * wide * rows);
  const open = openness(ground, columns, rows, true, 0.12);
  const light = daylight(ground, columns, rows, true, { high: height / top / STEP, low: 0.75 });
  for (let n = 0; n < wide * rows; n++) {
    const at = from(n);
    const [high, grain] = [(ground[at] / top) * height, dice(at, 3) - 0.5];
    shade.copy(grass).lerp(rock, smoothstep(high + grain, 2, 5)).toArray(colors, 3 * n);
    const uneven = noise((x[at] / columns) * 4 * cells, z[at] * 0.09 + 50, 4 * cells) - 0.5;
    cover.set([(high - 6.3) / 3.5 + 0.7 * uneven + 0.8 * (1 - open[at]), open[at], light[at]], 3 * n); // snow starts lower in the hollows
  }
  land.setAttribute('color', new BufferAttribute(colors, 3));
  land.setAttribute('cover', new BufferAttribute(cover, 3));
  const material = rocky(paint(0xffffff, { vertexColors: true, roughness: 1, envMapIntensity: 0.4 }), { top: snow.multiplyScalar(0.85), tile: period / Math.round(period / 6), side: 1, above: 0, depth: 1.4 });
  const range = new InstancedMesh(land, material, copies);
  for (let n = 0; n < copies; n++) range.setMatrixAt(n, new Matrix4().makeTranslation((n - copies / 2) * period, 0, 0));
  range.frustumCulled = false;
  return range;
}

// Drawn after everything solid, only where nothing hides it. It never fades with the distance.
export function sunset({ high, side = 0 }) {
  const dome = new Mesh(new SphereGeometry(1, 32, 24), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: {
      ink: { value: color('--ink') }, violet: { value: color('--dusk') }, rose: { value: color('--ember') },
      high: { value: high }, side: { value: side }, now: { value: 0 }, drift: { value: driftTexture() },
    },
    vertexShader: `varying vec3 way;
      void main() { way = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`,
    fragmentShader: `uniform vec3 ink; uniform vec3 violet; uniform vec3 rose; uniform float high; uniform float side; uniform float now; uniform sampler2D drift;
      varying vec3 way;
      void main() {
        vec3 to = normalize(way);
        float up = to.y / high; // 0 on the horizon, 1 where the night starts
        float turn = atan(to.x, -to.z) - side;
        float near = exp(-turn * turn / 0.3); // to where the sun has set
        vec3 deep = mix(ink, violet, 0.12);
        vec3 light = mix(mix(violet, rose, 0.3 + 0.35 * near) * (0.16 + 0.36 * near), violet * 0.24, smoothstep(0.0, 0.8, up));
        light = mix(light, deep, smoothstep(0.3, 1.25, up));
        light = mix(light, deep * 0.6, smoothstep(0.1, -0.7, up)); // the void below
        light += rose * near * 0.2 * exp(-up * up * (up < 0.0 ? 14.0 : 3.5));
        // Long thin clouds, lit from below by what is left of the sun.
        float cloud = textureLod(drift, vec2(turn * 5.093 + now, up * 5.5) / 8.0, 0.0).r; // four times around the sky, or a seam shows
        cloud = smoothstep(0.44, 0.66, cloud) * smoothstep(-0.05, 0.2, up) * smoothstep(1.5, 0.7, up);
        light = mix(light, mix(violet * 0.2, rose * 0.45, exp(-up * 1.1) * (0.4 + 0.6 * near)), 0.75 * cloud);
        gl_FragColor = vec4(light, 1.0);
      }`,
  }));
  dome.onBeforeRender = () => { dome.material.uniforms.now.value = performance.now() / 60000; };
  dome.frustumCulled = false;
  dome.renderOrder = 1;
  return dome;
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
