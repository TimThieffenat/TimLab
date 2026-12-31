// The land, the lakes and the sky of a duel. The rules only know a height every 125 meters: water has dug valleys in it since, and
// nothing visible ever stands above what the rules say. Beyond the land of the rules, mountains go on to the horizon.
import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, MathUtils, Matrix4, Mesh, Vector3 } from 'three';
import { ground } from '../ground.js';
import { carve } from '../relief.js';
import { openness } from '../rocks.js';
import { color, inSlices, paint } from '../scene.js';
import { dice, noise } from '../sky.js';
import { createWater } from '../water.js';
import { LAND } from './game.js';

const { clamp, lerp, smoothstep } = MathUtils;
const FINE = 320; // squares across the land of the rules
const MARGIN = 48; // and on each side of it, wider and wider
const SIDE = FINE + 2 * MARGIN + 1;
const WOODS = 8; // the forests are cut in this many squares each way, and only those in sight are drawn
const WOOD = (LAND * 0.86) / WOODS;
const TREES = 1800; // at most, in each square
const DEEPEST = 20; // meters: how far the visible land may be below the one of the rules

// Where each row and each column of the land stands.
const STEP = LAND / FINE;
const spots = Float64Array.from({ length: SIDE }, (_, n) => {
  const out = Math.max(MARGIN - n, n - MARGIN - FINE, 0);
  return clamp((n - MARGIN) * STEP, 0, LAND) - LAND / 2 + Math.sign(n - SIDE / 2) * STEP * (((1.075 ** out - 1) / 0.075) * 1.2);
});

// And the other way around.
function indexOf(spot) {
  const out = (Math.abs(spot) - LAND / 2) / STEP;
  const n = out > 0 ? FINE / 2 + Math.log(1 + (0.075 * out) / 1.2) / Math.log(1.075) : Math.abs(spot) / STEP;
  return clamp(MARGIN + FINE / 2 + Math.sign(spot) * n, 0, SIDE - 1);
}

export function buildWorld(stage, game) {
  const { scene, camera } = stage;
  Object.assign(camera, { near: 1, far: 30000, fov: 55 });
  camera.updateProjectionMatrix();
  const shape = new BufferGeometry();
  const land = new Mesh(shape);
  const relief = carve(land, { wide: 1600 });
  land.material = ground(color('--mist').multiplyScalar(0.8), relief.texture);
  land.frustumCulled = false;
  const [near, far] = [fir(6, 10), fir(1, 5)];
  const needles = paint(0xffffff, { vertexColors: true, roughness: 1, envMapIntensity: 0.6 });
  const branches = combed(needles.clone());
  const trees = new Group().add(...Array.from({ length: WOODS * WOODS }, () => {
    const wood = new InstancedMesh(far, needles, TREES);
    wood.count = 0;
    wood.setColorAt(0, new Color());
    return wood;
  }));
  let gone = false;
  const ready = inSlices((function* () {
    for (const part of shapeLand(shape, game, stage.air.way, trees)) {
      if (gone) return;
      yield part;
    }
  })());
  const water = createWater(stage, 60000);
  const parts = [land, water, trees];
  for (const part of parts) part.visible = false;
  scene.add(...parts);
  return {
    ready, // a promise: the land takes a second or two
    // The height of what is seen, at most DEEPEST meters below the one of the rules. Known once it is ready.
    high(x, z) {
      const points = shape.getAttribute('position');
      if (!points) return game.ground(x, z);
      const [i, j] = [indexOf(x), indexOf(z)];
      const [a, b] = [Math.min(Math.floor(i), SIDE - 2), Math.min(Math.floor(j), SIDE - 2)];
      const at = b * SIDE + a;
      const [s, t] = [i - a, j - b];
      return Math.max(0, lerp(lerp(points.getY(at), points.getY(at + 1), s), lerp(points.getY(at + SIDE), points.getY(at + SIDE + 1), s), t));
    },
    show() {
      for (const part of parts) part.visible = true;
    },
    update() {
      for (const wood of trees.children) if (wood.boundingSphere) [wood.geometry, wood.material] = wood.boundingSphere.distanceToPoint(camera.position) < 300 ? [near, branches] : [far, needles];
    },
    dispose() {
      gone = true;
      scene.remove(...parts);
      for (const wood of trees.children) wood.dispose();
      for (const part of [land.geometry, land.material, relief, water.geometry, water.material, near, far, needles, branches]) part.dispose();
    },
  };
}

function* shapeLand(shape, game, sun, trees) {
  const ground = new Float64Array(SIDE * SIDE);
  const ridge = (x, z, wide) => 1 - Math.abs(2 * noise(x / wide + 500, z / wide + 500, 4096) - 1);
  for (let row = 0; row < SIDE; row++) {
    for (let column = 0; column < SIDE; column++) {
      const [x, z] = [spots[column], spots[row]];
      let high = game.ground(x, z);
      const out = Math.max(Math.abs(x), Math.abs(z)) - LAND / 2;
      if (out > 0) {
        const range = ridge(x, z, 5200) ** 2 * 1500 + ridge(x, z, 1900) ** 2 * 520 + ridge(x, z, 700) ** 2 * 170 * (1 - smoothstep(out, 1500, 4000)) - 420; // the squares get too wide for the small ones
        high = lerp(high, Math.max(0, range), smoothstep(out, 0, 2600));
      }
      ground[row * SIDE + column] = high;
    }
    yield;
  }
  const top = ground.slice();
  yield* dig(ground, top);
  // Broken rock on the steep sides, and lakes that get deeper from their shore.
  const points = new Float32Array(3 * SIDE * SIDE);
  const uv = new Float32Array(2 * SIDE * SIDE);
  for (let n = 0; n < ground.length; n++) {
    if (n % SIDE === 0) yield;
    const [x, z] = [spots[n % SIDE], spots[Math.floor(n / SIDE)]];
    const fine = 1 - smoothstep(Math.max(Math.abs(x), Math.abs(z)), LAND / 2, LAND / 2 + 1200); // further, the squares are too wide for it
    const high = lerp(top[n], ground[n], fine);
    ground[n] = Math.max(top[n] - DEEPEST, high - (0.5 * ridge(x, z, 210) + 0.5 * ridge(x + 900, z, 90)) * fine * Math.min(14, 0.05 * high)) - 7 * (1 - smoothstep(high, 0, 14));
    points.set([x, ground[n], z], 3 * n);
    uv.set([(n % SIDE) / (SIDE - 1), Math.floor(n / SIDE) / (SIDE - 1)], 2 * n);
  }
  const faces = new Uint32Array(6 * (SIDE - 1) ** 2);
  for (let row = 0, at = 0; row < SIDE - 1; row++) {
    for (let column = 0; column < SIDE - 1; column++) {
      const n = row * SIDE + column;
      // Cut along the flatter diagonal, or the long squares far away would make saw teeth of the ridges.
      const flatter = Math.abs(ground[n + 1] - ground[n + SIDE]) < Math.abs(ground[n] - ground[n + SIDE + 1]);
      faces.set(flatter ? [n, n + SIDE, n + 1, n + 1, n + SIDE, n + SIDE + 1] : [n, n + SIDE, n + SIDE + 1, n, n + SIDE + 1, n + 1], at);
      at += 6;
    }
  }
  yield;
  shape.setAttribute('position', new BufferAttribute(points, 3));
  shape.setAttribute('uv', new BufferAttribute(uv, 2));
  shape.setIndex(new BufferAttribute(faces, 1));
  shape.computeVertexNormals();
  yield;
  const normals = shape.getAttribute('normal');
  const open = openness(ground, SIDE, SIDE, false, 0.012);
  yield;
  const [night, green, steel, ember] = ['--night', '--green', '--steel', '--ember'].map(color);
  const forest = green.clone().multiplyScalar(0.23).lerp(night, 0.3);
  const grass = green.clone().multiplyScalar(0.42).lerp(ember, 0.14);
  const rock = steel.clone().multiplyScalar(0.55).lerp(ember, 0.12);
  const shade = new Color();
  const colors = new Float32Array(points.length);
  const cover = new Float32Array(points.length);
  const wooded = new Float32Array(ground.length);
  for (let n = 0; n < ground.length; n++) {
    if (n % SIDE === 0) yield;
    const [x, z] = [points[3 * n], points[3 * n + 2]];
    const [high, steep, uneven] = [ground[n], normals.getY(n), (noise(x / 160 + 500, z / 160 + 500, 4096) - 0.5) * (1 - smoothstep(Math.max(Math.abs(x), Math.abs(z)), LAND / 2, LAND / 2 + 2500))];
    const bare = Math.max(smoothstep(high + 160 * uneven, 330, 620), 1 - smoothstep(steep + 0.15 * uneven, 0.62, 0.8), 1 - smoothstep(high, 1, 7));
    wooded[n] = smoothstep(noise(x / 520 + 900, z / 520 + 900, 4096) + 0.5 * uneven, 0.42, 0.56) * (1 - smoothstep(bare, 0.3, 0.6));
    shade.copy(grass).lerp(forest, wooded[n]).lerp(rock, bare).toArray(colors, 3 * n);
    cover.set([(high - 760) / 260 + 0.5 * uneven + 0.7 * (1 - open[n]), open[n], bare], 3 * n);
  }
  shape.setAttribute('color', new BufferAttribute(colors, 3));
  shape.setAttribute('cover', new BufferAttribute(cover, 3));
  const lit = new Float32Array(ground.length);
  shape.setAttribute('lit', new BufferAttribute(lit, 1));
  const flat = Math.hypot(sun.x, sun.z);
  for (let n = 0; n < ground.length; n++) {
    if (n % SIDE === 0) yield;
    let free = 1; // how far above the land the ray passes, for each meter gone
    for (let far = 50; far < 7000 && free > -0.02; far *= 1.16) {
      const [x, z] = [points[3 * n] + (sun.x / flat) * far, points[3 * n + 2] + (sun.z / flat) * far];
      free = Math.min(free, (ground[n] + 4 + (sun.y / flat) * far - ground[Math.round(indexOf(z)) * SIDE + Math.round(indexOf(x))]) / far);
    }
    lit[n] = smoothstep(free, -0.02, 0.025);
  }
  yield* plant(trees, { ground, wooded, lit, open, forest });
}

// Cuts the edge of each branch in needles, which cost no triangle.
function combed(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec2 branch;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nbranch = uv;')}`;
    shader.fragmentShader = `varying vec2 branch;\n${shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float twig = branch.y / max(0.001, branch.x) * 4.0; // around the trunk
      float tooth = abs(fract(twig) - 0.5) * 2.0, small = abs(fract(twig * 3.0 + branch.x * 5.0) - 0.5) * 2.0;
      if (branch.x > 1.0 - 0.38 * tooth - 0.14 * small) discard;
      diffuseColor.rgb *= (1.6 - 0.65 * tooth - 0.3 * small) * (0.55 + 0.75 * branch.x);`)}`;
  };
  material.customProgramCacheKey = () => 'combed';
  return material;
}

// A fir one meter high: branches in tiers, longer and shorter in turn, lighter at their tips.
function fir(tiers, sides) {
  const points = [];
  const colors = [];
  const uv = []; // from the trunk to the tip, and the same times the place around it
  for (let tier = 0; tier < tiers; tier++) {
    const low = 0.72 * (1 - (tier + 1) / tiers) + (tiers > 1 ? 0.06 : 0);
    const top = tier ? low + 0.26 : 1;
    const wide = (0.05 + 0.18 * ((tier + 1) / tiers)) * (tiers > 1 ? 1.2 : 1); // the needles are cut out of it
    const tip = (n) => {
      const [angle, long] = [(2 * Math.PI * n) / sides + tier, wide * (tiers > 1 && n % 2 ? 0.6 : 1)];
      return [Math.cos(angle) * long, low + (n % 2 ? 0.04 : 0), Math.sin(angle) * long];
    };
    for (let n = 0; n < sides; n++) {
      points.push(0, top, 0, ...tip(n + 1), ...tip(n));
      uv.push(0, 0, 1, n + 1, 1, n);
      const lights = tiers > 1 ? [0.55, (n + 1) % 2 ? 0.8 : 1.5, n % 2 ? 0.8 : 1.5] : [0.9, 1, 1];
      colors.push(...lights.flatMap((light) => [light, light, light]));
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  shape.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  shape.computeVertexNormals();
  // Between the sides of each branch and a round tree, or the light would show the triangles.
  const [normals, way, out] = [shape.getAttribute('normal'), new Vector3(), new Vector3()];
  for (let n = 0; n < normals.count; n++) {
    out.set(points[3 * n], 0.12, points[3 * n + 2]).normalize();
    way.fromBufferAttribute(normals, n).multiplyScalar(0.55).add(out).normalize();
    normals.setXYZ(n, way.x, way.y, way.z);
  }
  return shape;
}

// Firs, where the ground is painted as a forest. Those in the shade of a mountain are darker.
function* plant(trees, { ground, wooded, lit, open, forest }) {
  const [place, shade] = [new Matrix4(), new Color()];
  for (const [k, wood] of trees.children.entries()) {
    yield;
    let count = 0;
    for (let n = 9000 * k; n < 9000 * k + 9000 && count < TREES; n++) {
      const x = (k % WOODS - WOODS / 2 + dice(n, 1)) * WOOD;
      const z = (Math.floor(k / WOODS) - WOODS / 2 + dice(n, 2)) * WOOD;
      const [i, j] = [indexOf(x), indexOf(z)];
      const [a, b] = [Math.floor(i), Math.floor(j)];
      const at = b * SIDE + a;
      if (wooded[at] < 0.35 + 0.6 * dice(n, 3)) continue;
      const [s, t] = [i - a, j - b];
      const high = lerp(lerp(ground[at], ground[at + 1], s), lerp(ground[at + SIDE], ground[at + SIDE + 1], s), t);
      if (high < 6) continue;
      const tall = 9 + 11 * dice(n, 4);
      place.makeRotationY(7 * dice(n, 6)).scale(new Vector3(tall, tall, tall)).setPosition(x, high - 1, z);
      wood.setMatrixAt(count, place);
      wood.setColorAt(count++, shade.copy(forest).multiplyScalar((0.8 + 0.9 * dice(n, 5)) * open[at] * (0.45 + 0.75 * lit[at])));
    }
    wood.count = count;
    wood.instanceMatrix.needsUpdate = wood.instanceColor.needsUpdate = true;
    wood.computeBoundingSphere();
  }
}

// Rain runs down and digs, a little at each age. Only downward.
function* dig(ground, top) {
  const count = ground.length;
  const [below, water] = [new Int32Array(count), new Float32Array(count)];
  const order = Uint32Array.from({ length: count }, (_, n) => n);
  for (let age = 0; age < 5; age++) {
    yield;
    order.sort((a, b) => ground[b] - ground[a]); // from the summits down
    yield;
    water.fill(1);
    for (const n of order) {
      const [column, row] = [n % SIDE, Math.floor(n / SIDE)];
      below[n] = n;
      if (column === 0 || row === 0 || column === SIDE - 1 || row === SIDE - 1) continue;
      let steepest = 0;
      for (const [dx, dy, near] of AROUND) {
        const slope = (ground[n] - ground[n + dy * SIDE + dx]) * near;
        if (slope > steepest) [steepest, below[n]] = [slope, n + dy * SIDE + dx];
      }
      water[below[n]] += below[n] === n ? 0 : water[n];
    }
    yield;
    for (let k = count - 1; k >= 0; k--) {
      const n = order[k];
      if (below[n] === n) continue;
      const dug = 0.035 * Math.sqrt(Math.max(0, water[n] - 4));
      ground[n] = Math.max(top[n] - DEEPEST, (ground[n] + dug * ground[below[n]]) / (1 + dug));
    }
  }
}
const AROUND = [[1, 0, 1], [1, 1, 0.71], [0, 1, 1], [-1, 1, 0.71], [-1, 0, 1], [-1, -1, 0.71], [0, -1, 1], [1, -1, 0.71]];
