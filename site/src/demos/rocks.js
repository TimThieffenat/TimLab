// Rock, for the mountains of every scene and for the stones on the ground.
//   rocky(paint(0xffffff, { vertexColors: true }), { top: color('--mist'), tile: 6 })   cracks and beds, `top` lies on what is flat
//   new InstancedMesh(stones(), stone(), 200)                                           a stone and two pebbles, 1 wide, on the ground
// The shape gives, for each point, a `cover` of three numbers: how much of `top` it can hold (it starts above 0), how open to
// the sky it is close by (1 is flat ground, less is a hollow), and how much light it gets from further away (daylight()).
import { BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, RepeatWrapping, Vector3 } from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, inSlices, paint } from './scene.js';

const dice = (a, b = 0) => {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

// Cracked rock that repeats on all sides. Red and green: which way it leans, blue: how high it is.
let cracks;
export function crackedTexture() {
  if (cracks) return cracks;
  const SIDE = 256;
  const data = new Uint8Array(4 * SIDE ** 2);
  cracks = Object.assign(new DataTexture(data, SIDE, SIDE), { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4 });
  inSlices(drawCracks(data, SIDE));
  return cracks;
}

function* drawCracks(data, SIDE) {
  const high = new Float32Array(SIDE ** 2);
  for (let [cells, weight] = [4, 0.5]; cells <= 64; cells *= 2, weight *= 0.55) {
    const values = Float32Array.from({ length: cells ** 2 }, (_, n) => dice(n, cells));
    const wide = SIDE / cells;
    const ease = Array.from({ length: wide }, (_, n) => MathUtils.smootherstep(n / wide, 0, 1));
    for (let n = 0; n < high.length; n++) {
      if (n % (8 * SIDE) === 0) yield;
      const [x, y] = [n % SIDE, Math.floor(n / SIDE)];
      const [a, b] = [Math.floor(x / wide), Math.floor(y / wide)];
      const [c, d] = [(a + 1) % cells, (b + 1) % cells];
      const [u, v] = [ease[x % wide], ease[y % wide]];
      const value = (values[b * cells + a] * (1 - u) + values[b * cells + c] * u) * (1 - v) + (values[d * cells + a] * (1 - u) + values[d * cells + c] * u) * v;
      high[n] += weight * (1 - Math.abs(2 * value - 1)) ** 2; // sharp edges, like broken rock
    }
  }
  // Bent, or the cracks would all be straight.
  const bent = new Float32Array(high.length);
  for (let n = 0; n < high.length; n++) {
    if (n % (8 * SIDE) === 0) yield;
    const [x, y] = [(n % SIDE) / SIDE, Math.floor(n / SIDE) / SIDE].map((value) => value * 2 * Math.PI);
    const across = Math.round((x / 2 / Math.PI) * SIDE + 9 * Math.sin(2 * y + x) + 5 * Math.sin(5 * y - 3 * x + 1));
    const down = Math.round((y / 2 / Math.PI) * SIDE + 9 * Math.sin(2 * x - y + 2) + 5 * Math.sin(4 * x + 3 * y));
    bent[n] = high[((down + SIDE) % SIDE) * SIDE + ((across + SIDE) % SIDE)];
  }
  for (let n = 0; n < high.length; n++) {
    if (n % (8 * SIDE) === 0) yield;
    const [x, y] = [n % SIDE, Math.floor(n / SIDE)];
    const at = (dx, dy) => bent[((y + dy + SIDE) % SIDE) * SIDE + ((x + dx + SIDE) % SIDE)];
    data[4 * n] = 128 + MathUtils.clamp((at(1, 0) - at(-1, 0)) * 500, -127, 127);
    data[4 * n + 1] = 128 + MathUtils.clamp((at(0, 1) - at(0, -1)) * 500, -127, 127);
    data[4 * n + 2] = Math.min(255, bent[n] * 255);
    data[4 * n + 3] = 255;
  }
  cracks.needsUpdate = true;
}

// Snow lets some of the light in: past the edge of the shadow it still glows, a little red, and where the sun does not reach it is
// cold. Goes after <lights_fragment_end>. laid: how much snow there is, lit: how much of the sun gets there.
export const snowLight = (laid, lit) => `
      #if NUM_DIR_LIGHTS > 0
        float turnedTo = dot(normal, directionalLights[0].direction);
        reflectedLight.directDiffuse += ${laid} * ${lit} * max(0.0, 0.55 * smoothstep(-0.5, 0.35, turnedTo) - max(0.0, turnedTo)) * vec3(1.0, 0.66, 0.55) * directionalLights[0].color * BRDF_Lambert(diffuseColor.rgb);
      #endif
      reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.88, 0.96, 1.1), ${laid});`;

// `tile` is the width of the pattern. `depth`: of the cracks. `side`: 1 paints the light that comes from the left, for what is too far
// to get enough of it. Meshes may move and grow, but must not turn (their instances can).
// `around`: for a ground that is seen from inside, with cliffs that face every way; the closer to 1, the more their layers differ in color.
// `snow`: `top` lets the light in, as snow does. `relief`: ravines, see relief.js; the shape then needs `uv`.
export function rocky(material, { top, tile, depth = 1, side = 0, around = false, snow = true, relief = null }) {
  const look = (spot, times) => `textureGrad(cracks, ${spot}, alongX * ${times.toFixed(1)}, alongY * ${times.toFixed(1)})`;
  crackedTexture();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { ravines: { value: relief }, cracks: { value: cracks }, top: { value: top }, rock: { value: new Vector3(1 / tile, depth, side) } });
    shader.vertexShader = `attribute vec3 cover;\nvarying vec3 vCover;\nvarying vec3 rockPlace;\nvarying vec3 rockWay;\nvarying vec2 rockUv;\n${shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vCover = cover;
      rockPlace = position;
      rockWay = normal;
      rockUv = uv;
      #ifdef USE_INSTANCING
        rockWay = mat3(instanceMatrix) * normal;
        rockPlace = (instanceMatrix * vec4(position, 1.0)).xyz;
      #endif`)}`;
    shader.fragmentShader = `uniform sampler2D cracks;\nuniform vec3 top;\nuniform vec3 rock;\nvarying vec3 vCover;\nvarying vec3 rockPlace;\nvarying vec3 rockWay;\nvarying vec2 rockUv;\nuniform sampler2D ravines;\n${shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
      // The pattern is laid from the side that the rock faces, or it would be stretched. Where two sides meet, the edge is ragged.
      ${relief ? 'vec4 carved = texture2D(ravines, rockUv);\n      vec3 way = normalize(carved.xyz * 2.0 - 1.0);' : 'vec3 way = normalize(rockWay);'}
      vec3 facing = abs(way);
      vec3 across = vec3(1.0, 0.0, 0.0), upward = vec3(0.0, 1.0, 0.0);
      float ragged = 0.5 * texture2D(cracks, 0.7 * rock.x * rockPlace.xz).z - 0.2;
      if (facing.y + ragged > 1.15 * max(facing.x, facing.z)) upward = vec3(0.0, 0.0, 1.0);
      else if (facing.x > facing.z + ragged) across = vec3(0.0, 0.0, 1.0);
      vec3 place = rockPlace * rock.x, stepX = dFdx(place), stepY = dFdy(place);
      vec2 alongX = vec2(dot(stepX, across), dot(stepX, upward)), alongY = vec2(dot(stepY, across), dot(stepY, upward));
      vec2 rockSpot = vec2(dot(place, across), dot(place, upward));
      vec3 broad = ${look('rockSpot', 1)}.xyz;
      vec3 fine = ${look('rockSpot * 3.0 + 0.37', 3)}.xyz;
      float bed = textureGrad(cracks, vec2(rockSpot.x, place.y * 4.0 + 0.2 * broad.z), vec2(alongX.x, 4.0 * stepX.y), vec2(alongY.x, 4.0 * stepY.y)).z; // layers of rock, one on another
      float patches = ${look('rockSpot * 0.2 + 0.6', 0.2)}.z; // wide ones, or it looks the same everywhere
      float bump = 0.6 * broad.z + 0.4 * fine.z;
      vec2 lean = ((broad.xy - 0.5) * 1.1 + (fine.xy - 0.5) * 0.9) * rock.y;
      ${around ? `// Seen from close by, it still has grains and small cracks.
      if (vViewPosition.z < 14.0) {
        float close = 1.0 - smoothstep(8.0, 14.0, vViewPosition.z);
        vec3 grit = ${look('rockSpot * 11.0 + 0.7 * broad.xy', 11)}.xyz;
        lean += close * (grit.xy - 0.5) * 0.8 * rock.y;
        bump += close * 0.55 * (grit.z - 0.4);
      }` : ''}
      vec3 rise = lean.x * across + lean.y * upward;
      vec3 rough = normalize(way - rise + dot(rise, way) * way);
      float hold = min(vCover.x + 0.5 * (0.42 - bump) + 0.35 * (0.4 - patches), 4.0 * (way.y - 0.44) + 2.5 * (1.09 - vCover.y) + 0.5 * (0.42 - bump));
      ${relief ? 'hold += 0.5 * (0.5 - carved.a); // it lies longer in the ravines' : ''}
      float soft = max(0.13, fwidth(hold));
      float laid = smoothstep(-soft, soft, hold);
      way = normalize(mix(rough, way, 0.55 * laid)); // it fills the cracks
      normal = normalize((viewMatrix * vec4(way, 0.0)).xyz);
      diffuseColor.rgb = mix(diffuseColor.rgb * (0.3 + 0.6 * bump + 0.6 * bed + 0.5 * patches), top * (0.88 + 0.3 * fine.z), laid);
      ${around ? `// Wide layers, darker or paler, that follow one another up the cliffs.
      float layer = textureGrad(cracks, vec2(rockSpot.x * 0.06, place.y * 0.9 + 0.12 * broad.z), vec2(0.06 * alongX.x, 0.9 * stepX.y), vec2(0.06 * alongY.x, 0.9 * stepY.y)).z;
      diffuseColor.rgb *= mix((0.45 + 1.1 * layer) * mix(vec3(1.0), mix(vec3(1.2, 0.97, 0.78), vec3(0.86, 0.98, 1.12), smoothstep(0.3, 0.62, layer + 0.3 * (patches - 0.4))), ${(+around).toFixed(2)}), vec3(1.0) + 0.35 * (patches - 0.4) * mix(vec3(0.6), vec3(1.0, 0.2, -0.6), ${(+around).toFixed(2)}), max(laid, smoothstep(0.7, 0.9, way.y))); // not on flat ground` : ''}
      diffuseColor.rgb *= ${relief ? '(0.55 + 0.75 * carved.a) * ' : ''}vCover.y * vCover.z * mix(1.0, mix(1.35, 0.17, smoothstep(-0.55, 0.45, way.x)), rock.z);
      // Worn rock shines a little on its edges, never in its cracks.
      roughnessFactor = mix(roughnessFactor * (1.0 - 0.28 * smoothstep(0.3, 0.65, bump)), ${snow ? '0.62' : '0.8'}, laid);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${snow ? snowLight('laid', 'vCover.z') : ''}`)}`;
  };
  material.customProgramCacheKey = () => `rocky ${around} ${snow} ${!!relief}`;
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

// How much light each point of a ground gets, once and for all: less where the land around hides the sky, and in the soft shadow
// of what stands to the left. Shadows get softer further away. high turns the ground into points; low is how high the light is,
// and slant how many rows it crosses for each column.
export function daylight(ground, columns, rows, round, { high = 1, low = 0, slant = 0.25 }) {
  const light = new Float32Array(ground.length);
  const at = (column, row) => high * ground[MathUtils.clamp(row, 0, rows - 1) * columns + (round ? (column + columns) % columns : MathUtils.clamp(column, 0, columns - 1))];
  for (let n = 0; n < light.length; n++) {
    const [column, row] = [n % columns, Math.floor(n / columns)];
    const here = high * ground[n];
    let hidden = 0;
    for (let way = 0; way < 8; way++) {
      const [dx, dy] = [(way % 4 ? 1 : 0) * (way < 4 ? 1 : -1), ((way + 2) % 4 ? 1 : 0) * (way > 1 && way < 6 ? 1 : -1)];
      let rise = 0;
      for (const far of [3, 6, 12, 20]) rise = Math.max(rise, (at(column + dx * far, row + dy * far) - here) / (dx && dy ? far * 1.41 : far));
      hidden += (rise * rise) / (1 + rise * rise) / 8;
    }
    let over = -1;
    if (low) for (let far = 2; far < 60; far += 1 + (far >> 3)) over = Math.max(over, (at(column - far, row + Math.trunc(far * slant)) - here) / far - low);
    light[n] = (1.15 - 0.9 * hidden) * (1 - 0.6 * MathUtils.smoothstep(over, -0.12, 0.22));
  }
  return light;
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
  const cover = new Float32Array(3 * shape.getAttribute('position').count);
  for (let n = 0; n < cover.length; n += 3) {
    cover[n] = -0.03;
    cover[n + 1] = MathUtils.clamp(0.5 + 2.5 * shape.getAttribute('position').getY(n / 3), 0.4, 1.1); // darker by the ground
    cover[n + 2] = 1;
  }
  shape.setAttribute('cover', new BufferAttribute(cover, 3));
  return shape;
}

// Moss lies on top. Give each instance its own gray with setColorAt().
export const stone = () => rocky(paint(0xffffff, { roughness: 0.9 }), { top: color('--night').lerp(color('--green'), 0.28), tile: 0.8, snow: false });
