// Rock, for the mountains of every scene and for the stones on the ground.
//   rocky(paint(0xffffff, { vertexColors: true }), { top: color('--mist'), tile: 6 })   cracks and beds, `top` lies on what is flat
//   new InstancedMesh(stones(), stone(), 200)                                           a stone and two pebbles, 1 wide, on the ground
// The shape gives, for each point, a `cover` of two numbers: how much of `top` it can hold (it starts above 0), and how
// open to the sky it is (1 is flat ground, less is a hollow).
import { BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, RepeatWrapping, Vector3, Vector4 } from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, paint } from './scene.js';

const dice = (a, b = 0) => {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

// Cracked rock that repeats on all sides. Red and green: which way it leans, blue: how high it is.
let cracks;
function crackedTexture() {
  if (cracks) return cracks;
  const SIDE = 256;
  const high = new Float32Array(SIDE ** 2);
  for (let [cells, weight] = [4, 0.5]; cells <= 64; cells *= 2, weight *= 0.55) {
    const values = Float32Array.from({ length: cells ** 2 }, (_, n) => dice(n, cells));
    const wide = SIDE / cells;
    const ease = Array.from({ length: wide }, (_, n) => MathUtils.smootherstep(n / wide, 0, 1));
    for (let n = 0; n < high.length; n++) {
      const [x, y] = [n % SIDE, Math.floor(n / SIDE)];
      const [a, b] = [Math.floor(x / wide), Math.floor(y / wide)];
      const [c, d] = [(a + 1) % cells, (b + 1) % cells];
      const [u, v] = [ease[x % wide], ease[y % wide]];
      const value = (values[b * cells + a] * (1 - u) + values[b * cells + c] * u) * (1 - v) + (values[d * cells + a] * (1 - u) + values[d * cells + c] * u) * v;
      high[n] += weight * (1 - Math.abs(2 * value - 1)) ** 2; // sharp edges, like broken rock
    }
  }
  // Bent, or the cracks would all be straight.
  const bent = high.map((_, n) => {
    const [x, y] = [(n % SIDE) / SIDE, Math.floor(n / SIDE) / SIDE].map((value) => value * 2 * Math.PI);
    const across = Math.round((x / 2 / Math.PI) * SIDE + 9 * Math.sin(2 * y + x) + 5 * Math.sin(5 * y - 3 * x + 1));
    const down = Math.round((y / 2 / Math.PI) * SIDE + 9 * Math.sin(2 * x - y + 2) + 5 * Math.sin(4 * x + 3 * y));
    return high[((down + SIDE) % SIDE) * SIDE + ((across + SIDE) % SIDE)];
  });
  const data = new Uint8Array(4 * high.length);
  for (let n = 0; n < high.length; n++) {
    const [x, y] = [n % SIDE, Math.floor(n / SIDE)];
    const at = (dx, dy) => bent[((y + dy + SIDE) % SIDE) * SIDE + ((x + dx + SIDE) % SIDE)];
    data[4 * n] = 128 + MathUtils.clamp((at(1, 0) - at(-1, 0)) * 500, -127, 127);
    data[4 * n + 1] = 128 + MathUtils.clamp((at(0, 1) - at(0, -1)) * 500, -127, 127);
    data[4 * n + 2] = Math.min(255, bent[n] * 255);
    data[4 * n + 3] = 255;
  }
  cracks = new DataTexture(data, SIDE, SIDE);
  return Object.assign(cracks, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
}

// `tile` is the width of the pattern. `depth`: of the cracks. `side`: 1 paints the light that comes from the left, for what is too far
// to get enough of it. `above`: 1 when it is seen from above, 0 from the front. Meshes may move and grow, but must not turn (their instances can).
export function rocky(material, { top, tile, depth = 1, side = 0, above = 1 }) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { cracks: { value: crackedTexture() }, top: { value: top }, rock: { value: new Vector4(1 / tile, depth, side, 0.1 + 0.6 * above) } });
    shader.vertexShader = `attribute vec2 cover;\nvarying vec2 vCover;\nvarying vec3 rockPlace;\nvarying vec3 rockWay;\n${shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vCover = cover;
      rockPlace = position;
      rockWay = normal;
      #ifdef USE_INSTANCING
        rockWay = mat3(instanceMatrix) * normal;
        rockPlace = (instanceMatrix * vec4(position, 1.0)).xyz;
      #endif`)}`;
    shader.fragmentShader = `uniform sampler2D cracks;\nuniform vec3 top;\nuniform vec4 rock;\nvarying vec2 vCover;\nvarying vec3 rockPlace;\nvarying vec3 rockWay;\n${shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
      // Seen from the front or from above, this never stretches the pattern.
      vec2 rockSpot = vec2(rockPlace.x, rockPlace.y - rock.w * rockPlace.z) * rock.x;
      vec3 broad = texture2D(cracks, rockSpot).xyz;
      vec3 fine = texture2D(cracks, rockSpot * 3.0 + 0.37).xyz;
      float bed = texture2D(cracks, vec2(rockSpot.x, rockPlace.y * rock.x * 4.0 + 0.2 * broad.z)).z; // layers of rock, one on another
      float bump = 0.6 * broad.z + 0.4 * fine.z;
      vec2 lean = ((broad.xy - 0.5) * 1.1 + (fine.xy - 0.5) * 0.9) * rock.y;
      vec3 way = normalize(rockWay);
      vec3 rise = vec3(lean.x, lean.y, -rock.w * lean.y);
      vec3 rough = normalize(way - rise + dot(rise, way) * way);
      float hold = min(vCover.x + 0.5 * (0.42 - bump), 4.0 * (way.y - 0.44) + 2.5 * (1.09 - vCover.y) + 0.5 * (0.42 - bump));
      float soft = max(0.13, fwidth(hold));
      float laid = smoothstep(-soft, soft, hold);
      way = normalize(mix(rough, way, 0.55 * laid)); // it fills the cracks
      normal = normalize((viewMatrix * vec4(way, 0.0)).xyz);
      diffuseColor.rgb = mix(diffuseColor.rgb * (0.45 + 0.6 * bump + 0.5 * bed), top, laid);
      diffuseColor.rgb *= vCover.y * mix(1.0, mix(1.35, 0.17, smoothstep(-0.55, 0.45, way.x)), rock.z);
      roughnessFactor = mix(roughnessFactor, 0.8, laid);`)}`;
  };
  material.customProgramCacheKey = () => 'rocky';
  return material;
}

// How open to the sky each point of a ground is. reach is in points.
export function openness(ground, columns, rows, round, strength) {
  const open = new Float32Array(ground.length);
  for (let n = 0; n < open.length; n++) {
    const [column, row] = [n % columns, Math.floor(n / columns)];
    let above = 0;
    for (const reach of [2, 6]) {
      for (let way = 0; way < 4; way++) {
        const x = column + (way === 0 ? reach : way === 1 ? -reach : 0);
        const y = MathUtils.clamp(row + (way === 2 ? reach : way === 3 ? -reach : 0), 0, rows - 1);
        above += (ground[y * columns + (round ? (x + columns) % columns : MathUtils.clamp(x, 0, columns - 1))] - ground[n]) / reach;
      }
    }
    open[n] = MathUtils.clamp(1 - strength * above, 0.45, 1.2);
  }
  return open;
}

// Broken stones have flat sides: the shell around a few points.
function lump(seed, size, x, z) {
  const points = Array.from({ length: 16 }, (_, n) => {
    const [turn, up] = [dice(n, seed) * 2 * Math.PI, dice(n, seed + 1) * 1.5 - 0.5];
    const out = Math.sqrt(1 - up * up) * (0.85 + 0.15 * dice(n, seed + 2));
    return new Vector3(Math.cos(turn) * out, 0.62 * up, Math.sin(turn) * out * 0.78).multiplyScalar(size / 2);
  });
  return new ConvexGeometry(points).translate(x, 0.1 * size, z);
}

export function stones() {
  const shape = mergeGeometries([lump(3, 0.72, -0.12, 0), lump(9, 0.34, 0.33, 0.16), lump(14, 0.2, 0.2, -0.3)]);
  const cover = new Float32Array(2 * shape.getAttribute('position').count);
  for (let n = 0; n < cover.length; n += 2) {
    cover[n] = -0.03;
    cover[n + 1] = MathUtils.clamp(0.5 + 2.5 * shape.getAttribute('position').getY(n / 2), 0.4, 1.1); // darker by the ground
  }
  shape.setAttribute('cover', new BufferAttribute(cover, 2));
  return shape;
}

// Moss lies on top. Give each instance its own gray with setColorAt().
export const stone = () => rocky(paint(0xffffff, { roughness: 0.9 }), { top: color('--night').lerp(color('--green'), 0.28), tile: 0.8 });
