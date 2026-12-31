// The 3D engine of the whole website: games and home page. It knows nothing about any of them.
//   const stage = createStage(10, 512);                  a scene 10 tiles wide with its lights, or null
//   stage.scene.add(new Mesh(geometry, metal(color('--sun'))));
//   stage.look(5, 5, 11, 0.4);                           look at (5, 5), 11 tiles wide, tilted by 0.4 radians
//   stage.render(canvas);                                once per frame, any canvas sized with CSS
// Set stage.scene.background to null to let the page show through.
// createStage(10, 512, { bloom: 0.6, daylight: 0.4 }) dims the lamps and makes neon() spill light around it. It
// costs more to draw. It also shades corners and whatever touches something else (shade: 0.35 for less of it), and softens the
// brightest colors. vignette: 0.3 also darkens its corners. dusk: 1 is the light just after sunset: dark, violet in the shade,
// rose where the sun was, and soft shafts that come down from the top left. mist: 0.5 lays a thin mist on the ground, half
// opaque where it is thick: stage.mist.set(x, z, seconds) opens it around a point, and makes it drift.
// air: { sun: [x, y, z] } is for large landscapes, in meters: a low sun, the sky, haze and clouds, see air.js. The shadows of the
// sun are then only drawn around a point: stage.shade(place, meters). Smoke, flames and lights go in stage.front.
//
// Scenes are drawn in 3D by a single renderer, then copied to the canvas of each one:
// browsers limit how many 3D canvases a page can have.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, DataUtils, DirectionalLight, DepthTexture, DoubleSide, Fog, HalfFloatType, HemisphereLight, MathUtils, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, PointsMaterial, RedFormat, RepeatWrapping, RGFormat, Scene, ShaderChunk, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, UniformsUtils, Vector2, Vector3, WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { calm } from '../calm.js';
import { AirPass, createAir } from './air.js';
import { SpillPass } from './spill.js';

const css = getComputedStyle(document.documentElement);
export const color = (name) => new Color(css.getPropertyValue(name).trim());
// The letters of the titles, to write on a texture: ctx.font = lettering(92).
let written = false; // since the last picture was started
export function lettering(size, weight = 800) {
  written = true;
  return `${weight} ${size}px ${css.getPropertyValue('--display')}`;
}

export const paint = (value, options) => new MeshStandardMaterial({ color: value, roughness: 0.75, ...options });
export const metal = (value, options) => paint(value, { metalness: 0.7, roughness: 0.35, ...options });
// Lit from the inside.
export const neon = (value, power = 1.2) => paint(0x000000, { emissive: value, emissiveIntensity: power });
// Light without a solid: it only adds to what is behind.
export const ray = (options) => new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, ...options });

// What is far away melts into the night, from near to far. For the scenes lit with dusk.
export const haze = (near, far) => new Fog(color('--dusk').lerp(color('--ink'), 0.72), near, far);

// The light of the sky in front of a scene lit with dusk, or the side we see would stay dark.
export function fill(scene, power, from, to = [0, 0, 0]) {
  const lamp = new DirectionalLight(color('--mist').lerp(color('--dusk'), 0.4), power);
  lamp.position.set(...from);
  lamp.target.position.set(...to);
  scene.add(lamp, lamp.target);
}
// The light of every lamp outside: a little warmer than the night.
export const lamplight = () => color('--mist').lerp(color('--ember'), 0.3);

// A picture made with 2D drawing, square unless `high` is given. Drawn again if its letters were not there yet.
export function drawnTexture(size, drawing, high = size) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: size, height: high });
  const ctx = canvas.getContext('2d');
  const texture = Object.assign(new CanvasTexture(canvas), { anisotropy: 8 }); // sharp on floors seen at an angle
  written = false;
  drawing(ctx);
  const letters = written;
  const font = lettering(20);
  if (letters && !document.fonts.check(font)) document.fonts.load(font).then(() => {
    ctx.reset();
    drawing(ctx);
    texture.needsUpdate = true;
  }, () => {}); // no such font today: the letters stay as they are
  return texture;
}

let halo;
export function haloTexture() {
  return (halo ??= drawnTexture(128, (ctx) => {
    const light = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    // Fades slowly at the end, so that the edge of the disc never shows.
    for (let share = 0; share <= 1; share += 0.1) light.addColorStop(share, `rgb(255 255 255 / ${(1 - share) ** 3})`);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 128, 128);
  }));
}

// A soft light around a point, always facing the camera.
export function glow(value, size, opacity = 0.6) {
  const sprite = new Sprite(new SpriteMaterial({
    map: haloTexture(), color: value, opacity, blending: AdditiveBlending, depthWrite: false,
  }));
  sprite.scale.setScalar(size);
  return sprite;
}

// GLSL: bends `normal` as if the surface were `high` tall there, in the units of the scene. high has to come from a texture.
export const BUMP = `vec3 bumped(vec3 normal, float high) {
  vec3 ahead = dFdx(-vViewPosition), aside = dFdy(-vViewPosition);
  vec3 a = cross(aside, normal), b = cross(normal, ahead);
  float turn = dot(ahead, a);
  return normalize(abs(turn) * normal - sign(turn) * (dFdx(high) * a + dFdy(high) * b));
}`;

// GLSL: the same when how steep the surface is comes from a picture. steep: how much it rises along each axis of `place`, which
// changes smoothly over the shape, times the size of `place`. It never shows the squares of four dots that dFdx(high) leaves.
export const TILTED = `vec3 tilted(vec3 normal, vec3 steep, vec3 place) {
  vec3 ahead = dFdx(-vViewPosition), aside = dFdy(-vViewPosition);
  vec3 a = cross(aside, normal), b = cross(normal, ahead);
  float turn = dot(ahead, a);
  return normalize(abs(turn) * normal - sign(turn) * (dot(steep, dFdx(place)) * a + dot(steep, dFdy(place)) * b));
}`;

// A square of smooth random values around 0, which comes back forever: patches at several sizes, from `cells` a side to `finest`.
function patches(side, cells, finest, less = 0.55) {
  const values = new Float32Array(side ** 2);
  for (let weight = 0.5; cells <= finest; cells *= 2, weight *= less) {
    const dice = Float32Array.from({ length: cells ** 2 }, () => Math.random() - 0.5);
    const ease = Array.from({ length: side / cells }, (_, n) => MathUtils.smootherstep((n * cells) / side, 0, 1));
    for (let y = 0; y < side; y++) {
      const [b, v] = [Math.floor((y * cells) / side), ease[y % ease.length]];
      const [here, next] = [b * cells, ((b + 1) % cells) * cells];
      for (let x = 0; x < side; x++) {
        const [a, u] = [Math.floor((x * cells) / side), ease[x % ease.length]];
        const c = (a + 1) % cells;
        values[y * side + x] += weight * ((dice[here + a] * (1 - u) + dice[here + c] * u) * (1 - v) + (dice[next + a] * (1 - u) + dice[next + c] * u) * v);
      }
    }
  }
  return values;
}

// Large pieces of metal or stone are never the same everywhere: stains, duller spots, small hollows and a few scratches, on
// whatever is drawn with this material. size is the width of the pattern, in the units of the shape;
// relief is how deep the hollows are, for a pattern 1 wide.
// It is a normal map and a roughness map in one picture, worked out once. red, green: how steep it is along x and y;
// blue: how dull; alpha: the finest noise.
const STEEP = 24; // what a full red is worth
let wear;
function wearTexture() {
  if (wear) return wear;
  const SIDE = 512;
  const [low, fine, dull] = [patches(SIDE, 8, 32), patches(SIDE, 64, 256, 0.7), patches(SIDE, 4, 64, 0.7)];
  const cuts = new Float32Array(SIDE ** 2);
  for (let n = 0; n < 70; n++) { // scratches, thin and hardly bent
    let [x, y, turn] = [Math.random() * SIDE, Math.random() * SIDE, Math.random() * 7];
    const [long, deep, bend] = [20 + 130 * Math.random() ** 2, 0.25 + 0.75 * Math.random() ** 2, (Math.random() - 0.5) * 0.004];
    for (let step = 0; step < long; step += 0.5) {
      const spot = (Math.floor(y) & (SIDE - 1)) * SIDE + (Math.floor(x) & (SIDE - 1));
      cuts[spot] = Math.max(cuts[spot], deep * Math.sin((step / long) * Math.PI));
      [x, y, turn] = [x + 0.5 * Math.cos(turn), y + 0.5 * Math.sin(turn), turn + bend];
    }
  }
  const high = low.map((value, n) => 0.9 * value + 0.1 * fine[n] - 0.05 * cuts[n]);
  const data = new Uint8Array(4 * SIDE ** 2);
  const byte = (value) => MathUtils.clamp(Math.round(value * 255), 0, 255);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const n = y * SIDE + x;
    const slope = (after, before) => byte(0.5 + ((high[after] - high[before]) * SIDE) / 2 / (2 * STEEP));
    data[4 * n] = slope(y * SIDE + ((x + 1) & (SIDE - 1)), y * SIDE + ((x - 1) & (SIDE - 1)));
    data[4 * n + 1] = slope(((y + 1) & (SIDE - 1)) * SIDE + x, ((y - 1) & (SIDE - 1)) * SIDE + x);
    data[4 * n + 2] = byte(0.5 + 0.9 * dull[n] + 0.22 * cuts[n]);
    data[4 * n + 3] = byte(0.5 + 0.8 * fine[n]);
  }
  wear = new DataTexture(data, SIDE, SIDE);
  return Object.assign(wear, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
}
export function worn(material, size, relief = 0.0012) {
  const { onBeforeCompile } = material;
  material.onBeforeCompile = (shader) => {
    onBeforeCompile(shader);
    shader.uniforms.wear = { value: wearTexture() };
    shader.uniforms.drift = { value: driftTexture() };
    shader.vertexShader = `varying vec3 wornPlace, wornWay;\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      wornPlace = position / ${size.toFixed(2)};
      wornWay = normal;
      #ifdef USE_INSTANCING
        wornPlace += fract(float(gl_InstanceID) * vec3(0.618, 0.414, 0.273));
      #endif`)}`;
    shader.fragmentShader = `uniform sampler2D wear, drift;\nvarying vec3 wornPlace, wornWay;\n${shader.fragmentShader
      .replace('void main() {', `${BUMP}\n${TILTED}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // The picture comes from the three sides, each point takes most of the one that it faces: no seam on what is round.
        vec3 sides = abs(normalize(wornWay));
        vec2 stainSpot = sides.x > max(sides.y, sides.z) ? wornPlace.zy : sides.y > sides.z ? wornPlace.xz : wornPlace.xy;
        sides *= sides * sides;
        sides *= sides;
        sides /= sides.x + sides.y + sides.z;
        vec4 fromX = texture2D(wear, wornPlace.zy) - 0.5, fromY = texture2D(wear, wornPlace.xz) - 0.5, fromZ = texture2D(wear, wornPlace.xy) - 0.5;
        vec4 worn = sides.x * fromX + sides.y * fromY + sides.z * fromZ;
        vec3 steep = sides.x * vec3(0.0, fromX.gr) + sides.y * vec3(fromY.r, 0.0, fromY.g) + sides.z * vec3(fromZ.rg, 0.0);
        float broad = texture2D(drift, 0.31 * (sides.x * wornPlace.zy + sides.y * wornPlace.xz + sides.z * wornPlace.xy)).r; // far wider: hides that the picture comes back
        float small = 0.5 + worn.b;
        float stain = 0.5 + 0.6 * worn.b + 0.1 * worn.a + 0.55 * (broad - 0.5);
        diffuseColor.rgb *= 0.5 + stain;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = tilted(normal, ${(2 * STEEP * size * relief).toFixed(5)} * steep, wornPlace);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + 0.8 * (0.5 - stain), 0.1, 1.0);')}`;
  };
  material.customProgramCacheKey = () => `worn ${size} ${relief} ${onBeforeCompile}`;
  return material;
}

// Wax, ivory, fruit: light goes in, spreads and comes out a little farther, tinted. The shade starts softly, and the thin edges
// glow when a lamp stands behind them. inside: the color it takes on the way; deep: how far it goes, 0 to 1.
export function waxy(material, inside, deep = 0.5) {
  const { onBeforeCompile } = material;
  const tint = inside.toArray().map((value) => value.toFixed(3));
  material.onBeforeCompile = (shader) => {
    onBeforeCompile(shader);
    shader.fragmentShader = `vec3 lampLight; // before the shadows: what goes through a thing is in its own shadow\n${shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', ShaderChunk.lights_physical_pars_fragment.replace('directSpecular += glint(', `directDiffuse += lampLight * vec3(${tint}) * BRDF_Lambert(material.diffuseColor)
        * (saturate((dot(geometryNormal, directLight.direction) + ${deep.toFixed(2)}) / ${(1 + deep).toFixed(2)}) - saturate(dot(geometryNormal, directLight.direction))
        + 1.5 * pow(saturate(-dot(geometryViewDir, directLight.direction)), 3.0) * (1.0 - abs(dot(geometryNormal, geometryViewDir))));
      reflectedLight.$&`))
      .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace(/get\w+LightInfo\([^;]*;/g, '$& lampLight = directLight.color;'))}`;
  };
  material.customProgramCacheKey = () => `waxy ${tint} ${deep} ${onBeforeCompile}`;
  return material;
}

// Small lights thrown by a hit. burst() throws them all from a point, in the [x, z] direction or everywhere without one.
export function createSparks(scene, count) {
  const geometry = new SphereGeometry(0.06, 6, 4);
  const sparks = Array.from({ length: count }, () => {
    const spark = new Mesh(geometry, new MeshBasicMaterial({ transparent: true }));
    spark.visible = false;
    scene.add(spark);
    return Object.assign(spark, { speed: [0, 0, 0] });
  });
  let left = 0; // 1 just after a burst, 0 once they are out
  let life = 500; // ms
  const up = new Vector3(0, 1, 0);
  const way = new Vector3();
  return {
    burst({ x, z }, value, [dx, dz] = [0, 0], power = 1, lasting = 500) {
      for (const spark of sparks) {
        const spread = () => (Math.random() - 0.5) * 9 * power;
        const push = (2 + Math.random() * 6) * power;
        const all = dx || dz ? 0 : 1;
        spark.position.set(x, 0.5, z);
        spark.speed = [dx * push + (dz || all) * spread(), 2 + Math.random() * 4, dz * push + (dx || all) * spread()];
        spark.material.color.copy(value).multiplyScalar(0.4 + Math.random() * 0.8);
      }
      left = 1;
      life = lasting;
    },
    update(elapsed) {
      left = Math.max(0, left - elapsed / life);
      for (const spark of sparks) {
        spark.visible = left > 0;
        spark.position.addScaledVector({ x: spark.speed[0], y: spark.speed[1], z: spark.speed[2] }, elapsed / 1000);
        spark.speed[1] -= (14 * elapsed) / 1000;
        if (spark.position.y < 0.06) spark.speed[1] = Math.abs(spark.speed[1]) * 0.5;
        spark.material.opacity = left;
        // Stretched along its way, like a real spark.
        way.fromArray(spark.speed);
        spark.scale.set(1, 1 + way.length() * 0.35 * left, 1);
        spark.quaternion.setFromUnitVectors(up, way.normalize());
      }
    },
  };
}

// Specks of light that float over a square of `size` tiles. Call the function it returns at every frame.
export function floatingLights(scene, size, count, value, width, opacity = 0.5) {
  const seeds = Array.from({ length: count }, () => [Math.random() * size, 0.2 + Math.random() * 1.2, Math.random() * size, Math.random() * 7]);
  const places = new BufferAttribute(new Float32Array(count * 3), 3);
  const points = new Points(new BufferGeometry().setAttribute('position', places), new PointsMaterial({
    map: haloTexture(), color: value, size: width, opacity, transparent: true, blending: AdditiveBlending, depthWrite: false,
  }));
  points.frustumCulled = false;
  scene.add(points);
  return () => {
    const now = calm ? 0 : performance.now() / 1000;
    seeds.forEach(([x, y, z, turn], n) => {
      places.setXYZ(n, x + Math.sin(now * 0.31 + turn) * 0.6, y + Math.sin(now * 0.7 + turn * 3) * 0.15, z + Math.cos(now * 0.23 + turn * 2) * 0.6);
    });
    places.needsUpdate = true;
  };
}

// Smooth random values around 0.5 for whatever drifts: clouds, mist. The picture is 8 patches wide, comes back forever,
// and is worked out once: reading it costs far less than working it out for each dot.
let drift;
export function driftTexture() {
  if (drift) return drift;
  const SIDE = 256;
  const values = patches(SIDE, 8, 64);
  drift = new DataTexture(Uint16Array.from(values, (value) => DataUtils.toHalfFloat(value + 0.5)), SIDE, SIDE, RedFormat, HalfFloatType);
  Object.assign(drift, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  return drift;
}

const vertexShader = 'varying vec2 spot; void main() { spot = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// Light hardly reaches corners, nor what lies under something: looks around each point for what hides the sky from it.
// Drawn at half size: how open the point is, and how far it is from the camera.
const CORNERS = {
  uniforms: { depths: { value: null }, lens: { value: null }, unlens: { value: null }, reach: { value: 1 } },
  vertexShader,
  fragmentShader: `
    uniform sampler2D depths;
    uniform mat4 lens; // from the space in front of the camera to the picture
    uniform mat4 unlens;
    uniform float reach; // how far to look, in tiles
    varying vec2 spot;
    vec2 size;
    vec3 place(vec2 at) {
      at = (floor(at * size + 0.25) + 0.5) / size; // the middle of a dot, and never two of them at once
      vec4 point = unlens * vec4(vec3(at, texture2D(depths, at).r) * 2.0 - 1.0, 1.0);
      return point.xyz / point.w;
    }
    vec3 shorter(vec3 a, vec3 b) { return dot(a, a) < dot(b, b) ? a : b; }
    void main() {
      size = vec2(textureSize(depths, 0));
      vec2 dot1 = 1.0 / size;
      vec3 here = place(spot);
      vec3 across = shorter(place(spot + vec2(dot1.x, 0.0)) - here, here - place(spot - vec2(dot1.x, 0.0)));
      vec3 along = shorter(place(spot + vec2(0.0, dot1.y)) - here, here - place(spot - vec2(0.0, dot1.y)));
      vec3 facing = normalize(cross(across, along) + 1e-9);
      // Looks close first, then farther and farther: small gaps and large hollows are both dark.
      vec2 round = 0.5 * reach * vec2(lens[0][0], lens[1][1]) / -here.z;
      // 16 different turns, in squares of 4 dots that the next pass blends.
      vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
      float turn = mod(cell.x * 5.0 + cell.y * 7.0 + cell.x * cell.y * 2.0, 16.0) * 0.3927;
      float hidden = 0.0;
      for (int n = 0; n < 12; n++) {
        float far = pow((float(n) + 0.5) / 12.0, 1.5);
        float angle = turn + float(n) * 2.4;
        vec3 way = place(spot + round * far * vec2(cos(angle), sin(angle))) - here;
        float gap = dot(way, way);
        hidden += max(0.0, dot(way, facing) - 0.02 * reach) / (gap + 0.008 * reach * reach) * max(0.0, 1.0 - gap / (reach * reach));
      }
      hidden *= 1.0 - smoothstep(40.0, 60.0, -here.z); // mountains bring their own shade
      gl_FragColor = vec4(max(0.0, 1.0 - hidden * reach * 0.13), -here.z, 0.0, 1.0);
    }`,
};
const BLEND = {
  uniforms: { corners: { value: null }, reach: { value: 1 } },
  vertexShader,
  fragmentShader: `
    uniform sampler2D corners;
    uniform float reach;
    varying vec2 spot;
    void main() {
      vec2 dot1 = 1.0 / vec2(textureSize(corners, 0));
      float away = texture2D(corners, spot).g;
      vec2 sum = vec2(0.0);
      for (int n = 0; n < 16; n++) {
        vec2 near = texture2D(corners, spot + (vec2(n % 4, n / 4) - 1.5) * dot1).rg;
        sum += vec2(near.r, 1.0) * max(0.001, 1.0 - abs(near.g - away) / (0.3 * reach)); // not across the edge of something
      }
      gl_FragColor = vec4(sum.x / sum.y, away, 0.0, 1.0);
    }`,
};

// Last touch on the picture: the shade of the corners, mist on the ground, colors above white that fade to white like on film, darker
// edges, and a noise too fine to see that hides the steps of dark gradients.
const FINISH = {
  uniforms: { tDiffuse: { value: null }, corners: { value: null }, depth: { value: 1 }, vignette: { value: 0 }, grade: { value: new Vector2() }, shafts: { value: new Color(0) },
    mist: { value: 0 }, haze: { value: new Color(0) }, open: { value: new Vector3() }, depths: { value: null }, drift: { value: null }, unlens: { value: new Matrix4() }, eye: { value: new Matrix4() },
  },
  vertexShader,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D corners;
    uniform float depth;
    uniform float vignette;
    uniform vec2 grade; // how much contrast, how much violet and gold
    uniform vec3 shafts;
    uniform float mist;
    uniform vec3 haze;
    uniform vec3 open; // x and z of the point it opens around, then the time
    uniform sampler2D depths;
    uniform sampler2D drift;
    uniform mat4 unlens; // from the picture to the space in front of the camera
    uniform mat4 eye; // and from there to the world
    varying vec2 spot;
    void main() {
      vec4 drawn = texture2D(tDiffuse, spot);
      float solid = clamp(drawn.a, 0.0, 1.0); // less than 1 where the page shows through
      vec3 light = max(drawn.rgb, 0.0) / max(solid, 0.001);
      float peak = max(light.r, max(light.g, light.b));
      if (depth > 0.0) {
        // The shade is drawn at half size: each dot takes it from its neighbors on the same thing, not across an edge.
        vec2 many = vec2(textureSize(corners, 0)), from = floor(spot * many - 0.5), part = spot * many - 0.5 - from;
        vec4 point = unlens * vec4(vec3(spot, texture2D(depths, spot).r) * 2.0 - 1.0, 1.0);
        float away = -point.z / point.w;
        vec2 sum = vec2(0.0);
        for (int n = 0; n < 4; n++) {
          vec2 side = vec2(n % 2, n / 2), share = mix(1.0 - part, part, side);
          vec2 near = texture2D(corners, (from + side + 0.5) / many).rg;
          sum += vec2(near.r, 1.0) * (share.x * share.y + 0.001) / (0.002 * away + abs(near.g - away));
        }
        float open_ = pow(sum.x / sum.y, 1.9);
        // Light bounces in the corners and takes the color of what is there: the shade of something bright is never black.
        vec3 tint = clamp(light / max(open_, 0.3), 0.0, 0.8);
        vec3 shade = max(vec3(open_), ((open_ * (2.0404 * tint - 0.3324) + 0.6417 - 4.7951 * tint) * open_ + 2.7552 * tint + 0.6903) * open_);
        light *= mix(vec3(1.0), shade, depth * (1.0 - smoothstep(0.6, 1.2, peak))); // lamps have no shade
      }
      peak = max(light.r, max(light.g, light.b));
      if (mist > 0.0) {
        vec4 point = unlens * vec4(vec3(spot, texture2D(depths, spot).r) * 2.0 - 1.0, 1.0);
        vec3 here = (eye * vec4(point.xyz / point.w, 1.0)).xyz;
        vec3 way = here - eye[3].xyz;
        vec2 at = here.xz + way.xz / way.y * (0.15 - here.y); // where the look goes through the mist, whatever stands there
        float slow = 0.52 * texture2D(drift, at * 0.034 + open.z * vec2(0.0021, 0.0008)).r + 0.33 * texture2D(drift, at.yx * 0.093 + open.z * vec2(-0.0019, 0.0043)).r
          + 0.15 * texture2D(drift, at * 0.29 + open.z * vec2(0.006, -0.004)).r;
        float thick = mist * smoothstep(0.38, 0.62, slow) * exp(-max(0.0, here.y) * 3.2) * (0.3 + 0.7 * smoothstep(0.3, 1.6, distance(at, open.xy)));
        light = mix(light, haze + light * 0.45, thick * (1.0 - smoothstep(0.5, 1.2, peak))); // what shines goes through, and lights it
      }
      if (shafts.b > 0.0) {
        vec2 way = spot - vec2(-0.12, 1.3);
        float turn = atan(way.x, -way.y);
        float shaft = 0.5 + 0.22 * sin(turn * 17.0 + 0.6) + 0.17 * sin(turn * 31.0 + 2.0) + 0.11 * sin(turn * 53.0);
        light += shafts * smoothstep(1.5, 0.25, length(way)) * (0.08 + 1.1 * shaft * shaft);
        light *= mix(vec3(0.5, 0.48, 0.64), vec3(1.0), smoothstep(0.05, 0.8, peak)); // the night hides what no lamp lights
      }
      if (peak > 0.7) {
        float soft = 1.0 - 0.09 / (peak - 0.4);
        light = mix(vec3(soft), light * soft / peak, 1.0 / (0.12 * (peak - soft) + 1.0));
      }
      gl_FragColor = sRGBTransferOETF(vec4(light, 1.0));
      // The colors of the film: more contrast and, outside, violet in the shade, warm in the light. The black of the pages stays as it is.
      vec3 film = gl_FragColor.rgb;
      float bright = dot(film, vec3(0.3, 0.59, 0.11));
      film = mix(film, film * film * (3.0 - 2.0 * film), 0.24);
      film = mix(vec3(dot(film, vec3(0.3, 0.59, 0.11))), film, 1.08);
      film += grade.y * mix(vec3(0.0, -0.012, 0.03), vec3(0.028, 0.008, -0.03), smoothstep(0.15, 0.7, bright));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, clamp(film, 0.0, 1.0), grade.x * smoothstep(0.07, 0.22, bright));
      gl_FragColor.rgb *= 1.0 - vignette * smoothstep(0.35, 0.75, distance(spot, vec2(0.5)));
      gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 128.0;
      gl_FragColor = vec4(gl_FragColor.rgb * solid, solid);
    }`,
};

// depths is what the picture writes its depth in.
class CornersPass extends Pass {
  constructor(camera, depths) {
    super();
    this.needsSwap = false;
    this.camera = camera;
    this.targets = [0, 1].map(() => new WebGLRenderTarget(1, 1, { type: HalfFloatType, format: RGFormat, depthBuffer: false }));
    this.look = new ShaderMaterial({ ...CORNERS, uniforms: UniformsUtils.clone(CORNERS.uniforms) });
    this.blend = new ShaderMaterial({ ...BLEND, uniforms: UniformsUtils.clone(BLEND.uniforms) });
    this.look.uniforms.depths.value = depths;
    this.look.uniforms.lens.value = camera.projectionMatrix;
    this.look.uniforms.unlens.value = camera.projectionMatrixInverse;
    this.blend.uniforms.corners.value = this.targets[0].texture;
    this.sheet = new FullScreenQuad();
  }
  setSize(width, height) {
    for (const target of this.targets) target.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
  }
  set reach(value) {
    this.look.uniforms.reach.value = this.blend.uniforms.reach.value = value;
  }
  render(renderer) {
    for (const [n, material] of [this.look, this.blend].entries()) {
      this.sheet.material = material;
      renderer.setRenderTarget(this.targets[n]);
      this.sheet.render(renderer);
    }
  }
  dispose() {
    for (const part of [...this.targets, this.look, this.blend, this.sheet]) part.dispose();
  }
}

// The farther something is above the ground, the softer the edge of its shadow, as under a real lamp: a few looks around each
// point tell whether what hides the light is near or far, then the edge is drawn that wide. shadow.radius says how many dots
// of the shadow a tile takes: all of them for the sun, whose shadow is 40 tiles deep; one tile away from it for a spotlight,
// see softSpot(). A spotlight with a small radius keeps the shadow of Three.js.
ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment
  .replace('float shadow = 1.0;', 'float shadow = 1.0;\nfloat away = shadowCoord.w;')
  .replace(/shadow = \([^;]*0, 5, phi[^;]*;/, (plain) => `bool sunny = abs(away - 1.0) < 1e-5;
  if (sunny || shadowRadius > 100.0) {
    float tile = shadowRadius * texelSize.x / away;
    float deep = sunny ? 0.025 : (1.07 - shadowCoord.z) / away; // what a tile is worth in z
    vec2 far = vec2(0.0);
    for (int n = 0; n < 3; n++) {
      vec2 at = shadowCoord.xy + vogelDiskSample(n, 3, phi) * 0.2 * tile;
      far += vec2(texture(shadowMap, vec3(at, shadowCoord.z - 0.6 * deep)), texture(shadowMap, vec3(at, shadowCoord.z - 2.4 * deep)));
    }
    float wide = 0.02 + dot(1.0 - far / 3.0, vec2(0.05, 0.13)); // half of the edge, in tiles
    shadow = 0.0;
    for (int n = 0; n < 8; n++) {
      vec2 at = vogelDiskSample(n, 8, phi) * wide;
      shadow += texture(shadowMap, vec3(shadowCoord.xy + at * tile, shadowCoord.z - 0.8 * length(at) * deep));
    }
    shadow /= 8.0;
  }
  #if NUM_SPOT_LIGHT_SHADOWS > 0 // Windows computes both sides of an if: under the sun alone, this one cost a third of the picture
  else { ${plain} }
  #endif`);
// Glints stay near three times white, however smooth the varnish: the light they spill would hide the whole object.
ShaderChunk.lights_physical_pars_fragment = `vec3 glint(vec3 light) { return light / (1.0 + max(light.r, max(light.g, light.b)) / 3.0); }
${ShaderChunk.lights_physical_pars_fragment
  .replace(/clearcoatSpecularDirect \+= (ccIrradiance [^;]*);/, 'clearcoatSpecularDirect += glint($1);')
  .replace(/directSpecular \+= (irradiance [^;]*);/, 'directSpecular += glint($1);')}`;

export const softSpot = (light) => (light.shadow.radius = light.shadow.mapSize.x / (2 * Math.tan(light.angle)));

// Drawings in 2D over the picture of a canvas: overlays.set(canvas, [(ctx, camera) => ...]). They are called after each picture.
export const overlays = new WeakMap();

// Long work for a scene, in a generator that yields every few milliseconds: the page answers in between. It may also yield
// a promise. Scenes wait for what they asked for before their first picture.
let slices = Promise.resolve();
export function inSlices(work) {
  return (slices = slices.then(async () => {
    let since = performance.now();
    let slice = 8;
    for (const waiting of work) {
      await waiting;
      const now = performance.now();
      if (now - since < slice) continue;
      await new Promise((resolve) => setTimeout(resolve));
      since = performance.now();
      slice = Math.min(50, Math.max(8, since - now)); // as long as the page took, or a slow computer would never finish
    }
  }).catch(console.error));
}

let renderer;
let reflections;
let warming = Promise.resolve(); // scenes get ready one after another

// The graphics card needs up to several seconds to learn how to draw something for the first time. This lets it learn
// in the background, so that the page never freezes. target is where the scene will be drawn, null for the screen.
function learn(scene, camera, target) {
  renderer.setRenderTarget(target); // colors are not written the same way in all of them
  const learned = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  return learned;
}

// Three.js forgets how to draw a material as soon as nothing uses it. A new track or a new walker throws away the old one
// first, and would freeze the page while everything is learned again: one more use, never given back, prevents it.
const kept = new WeakSet();
function keepPrograms() {
  for (const program of renderer.info.programs) {
    if (kept.has(program) || program.type === 'ShaderMaterial') continue; // those are never found again: keeping them only takes memory
    kept.add(program);
    program.usedTimes++;
  }
}

// What shines on metal in the scenes without a sky of their own: the same evening sky, painted small, behind the lamps of a studio.
async function drawReflections() {
  const room = new Scene();
  const air = createAir({ sun: [0.7, 0.3, -0.6], clouds: 0.6, power: 0.9 }, color('--dusk').lerp(color('--steel'), 0.7), color('--ember').lerp(color('--steel'), 0.8), driftTexture()); // paler: the grays of the boards stay gray
  await air.paint(renderer, 1024);
  air.cover.value = 1;
  const lamps = [[0, 6, 0, 7, 1.6, 7], [-7, 3.5, 2, 3, 3, 6], [4, 2, 6, 6, 1.7, 5], [0, -4, 0, 12, 0.18, 0]].map(([x, y, z, wide, power, long]) => {
    const lamp = new Mesh(new PlaneGeometry(wide, long || wide), new MeshBasicMaterial({ color: new Color(1, 1, 1).multiplyScalar(power), side: DoubleSide }));
    lamp.position.set(x, y, z);
    lamp.lookAt(0, 0, 0);
    return lamp;
  });
  room.add(air.dome, ...lamps);
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  await learn(room, new PerspectiveCamera(), target);
  // The generator has its own shaders, which would freeze the page for a quarter of a second: a dry run lists what it
  // draws, to learn it too.
  const generator = new PMREMGenerator(renderer);
  const sheets = new Scene();
  const { render } = renderer;
  renderer.render = (part) => part.material && sheets.add(part.clone());
  generator.fromScene(room, 0.04).dispose();
  renderer.render = render;
  await learn(sheets, new PerspectiveCamera(), target);
  target.dispose();
  const { texture } = generator.fromScene(room, 0.02);
  for (const part of room.children) part.geometry.dispose(), part.material.dispose();
  return texture;
}

// The same for a scene that has its own sky, with its clouds, and the dark ground under it.
function skyAround({ dome, cover, flat, uniforms }) {
  const around = new Scene();
  const ground = new Mesh(new PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: uniforms.horizon.value.clone().multiplyScalar(0.2) }));
  ground.position.y = -1;
  around.add(dome.clone(), ground);
  const generator = new PMREMGenerator(renderer);
  cover.value = 1;
  const target = generator.fromScene(around);
  cover.value = flat;
  ground.geometry.dispose();
  ground.material.dispose();
  generator.dispose();
  return target;
}

// A square field of `size` tiles, x to the right and z down, lit from the top left. All colors come from the
// variables of global.css. null without 3D support.
export function createStage(size, shadowDetail, { bloom = 0, daylight = 1, vignette = 0, dusk = 0, mist = 0, shade = 1, air: weather } = {}) {
  try {
    renderer ??= new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = color('--ink');
  scene.environmentIntensity = 0.45 * daylight;
  const [violet, rose] = ['--dusk', '--ember'].map(color);
  const sky = new HemisphereLight(new Color(1, 1, 1).lerp(violet, 0.6 * dusk), color('--night').lerp(violet, 0.35 * dusk), 0.8 * daylight * (1 - 0.1 * dusk));
  scene.add(sky);
  // At dusk it is the moon: pale, and strong enough for one side of everything to stand out from the other.
  const sun = new DirectionalLight(new Color(1, 1, 1).lerp(violet, 0.3 * dusk).lerp(rose, 0.2 * dusk), 2.4 * daylight * (1 + 0.25 * dusk));
  sun.position.set(size * 0.5 - 6, 12, size * 0.5 - 5);
  sun.target.position.set(size / 2, 0, size / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowDetail, shadowDetail);
  sun.shadow.normalBias = 0.03;
  sun.shadow.camera.near = 0.1;
  sun.shadow.camera.far = 40;
  scene.add(sun, sun.target);
  const front = new Scene(); // with air: smoke and lights, drawn after the haze and the clouds, which only know what is solid
  const air = weather && createAir(weather, color('--dusk'), color('--ember'), driftTexture());
  if (air) {
    sun.color.copy(air.light);
    sun.intensity = 6.5 * daylight * air.power;
    sky.color.copy(air.uniforms.above.value).lerp(air.uniforms.zenith.value, 0.4);
    sky.groundColor.copy(air.uniforms.horizon.value).multiplyScalar(0.35);
    sky.intensity = 3.8 * daylight;
    if (air.meters > 1) { // seen up close: leaves stay green, and the light comes from a little higher than what is seen, or trees would hide it
      sun.color.lerp(new Color(1, 1, 1), 0.45);
      sky.color.lerp(new Color(1, 1, 1).multiplyScalar(0.3 * air.power), 0.3);
      sun.position.copy(sun.target.position).addScaledVector(new Vector3(air.way.x, Math.max(air.way.y, 0.45), air.way.z).normalize(), 20);
    }
    scene.add(air.dome);
  }
  function lightAround(place, reach) {
    if (covered !== reach) {
      covered = reach;
      Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.radius = shadowDetail / (2 * reach);
    }
    sun.target.position.copy(place);
    sun.position.copy(place).addScaledVector(air.way, 20);
  }

  // Shadows cover the whole field, or only what a camera close to it sees from above: they are sharper then.
  let covered = 0;
  const [across, along, middle] = [new Vector3(), new Vector3(), new Vector3()];
  function cover([x, z, width, tilt]) {
    const close = tilt < 0.6 && width < size * 0.6;
    const reach = size * (close ? 0.42 : 0.75);
    if (covered !== reach) {
      covered = reach;
      Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.radius = shadowDetail / (2 * reach);
    }
    if (!close && !moved) return;
    // By whole dots of the shadow, or its edges would tremble.
    const step = (2 * reach) / shadowDetail;
    middle.subVectors(sun.position, sun.target.position); // toward the sun
    along.set(0, 1, 0).cross(middle).normalize();
    across.crossVectors(middle, along).normalize();
    const [wx, wz] = close ? [x, z] : [size / 2, size / 2];
    const [a, b] = [along.x * wx + along.z * wz, across.x * wx + across.z * wz].map((value) => Math.round(value / step) * step);
    sun.target.position.set(0, 0, 0).addScaledVector(along, a).addScaledVector(across, b);
    sun.position.copy(sun.target.position).add(middle);
    moved = close;
  }
  let moved = false;

  const camera = new PerspectiveCamera(28, 1, 0.1, 100);
  let view = [size / 2, size / 2, size, 0];
  // Looks at a point from the south, `width` tiles wide. tilt is in radians, 0 being from straight above.
  function look(...wanted) {
    view = wanted;
    aim();
  }

  const aimed = new Vector3();
  function aim() {
    const [x, z, width, tilt] = view;
    if (corners) corners.reach = air?.meters === 1 ? 2.5 : width * 0.08;
    if (air?.meters === 1) lightAround(new Vector3(x, 0, z), 15);
    else cover(view);
    camera.up.set(0, tilt ? 1 : 0, tilt ? 0 : -1); // straight down, the vertical is no guide
    const distance = width / 2 / camera.aspect / Math.tan(MathUtils.degToRad(camera.fov / 2));
    camera.position.set(x, distance * Math.cos(tilt), z + distance * Math.sin(tilt));
    camera.lookAt(x, 0, z);
    aimed.copy(camera.position);
  }

  // Only what is brighter than white spills light.
  let composer;
  let corners;
  let veil;
  let spill;
  let finish;
  const touches = new Scene(); // one sheet per material of the touches on the picture, to get them ready too
  if (bloom) {
    composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
    composer.renderTarget2.depthTexture = new DepthTexture(1, 1); // the one that the scene is drawn in
    composer.addPass(new RenderPass(scene, camera));
    corners = new CornersPass(camera, composer.renderTarget2.depthTexture);
    composer.addPass(corners);
    if (air) composer.addPass((veil = new AirPass(air, camera, composer.renderTarget2.depthTexture)));
    if (air) composer.addPass(Object.assign(new RenderPass(front, camera), { clear: false }));
    spill = new SpillPass(bloom);
    composer.addPass(spill);
    finish = new ShaderPass(FINISH);
    finish.needsSwap = false; // or every other picture would get the shade of the one before
    finish.uniforms.corners.value = corners.targets[1].texture;
    finish.uniforms.vignette.value = vignette;
    finish.uniforms.depth.value = shade;
    finish.uniforms.grade.value.set(air ? 1 : 0.6, air ? 1 : 0.7 * dusk);
    finish.uniforms.shafts.value = violet.lerp(rose, 0.3).multiplyScalar(0.09 * dusk * !air);
    finish.uniforms.mist.value = mist;
    finish.uniforms.depths.value = composer.renderTarget2.depthTexture;
    finish.uniforms.unlens.value = camera.projectionMatrixInverse;
    if (mist) {
      finish.uniforms.haze.value = violet.clone().lerp(color('--mist'), 0.1).multiplyScalar(0.95);
      finish.uniforms.drift.value = driftTexture();
      finish.uniforms.eye.value = camera.matrixWorld;
    }
    composer.addPass(finish);
    for (const material of [corners.look, corners.blend, ...(air ? [veil.walk, veil.veil] : []), ...spill.materials]) {
      touches.add(new Mesh(new PlaneGeometry().deleteAttribute('normal'), material));
    }
  }
  let drawn = '';

  // When drawing cannot keep up, the picture loses its finest touches, then gets less sharp, rather than jerky.
  let fine = true;
  let effort = 1;
  let gap = 16; // usual time between two frames, in ms
  let last = 0;
  function pace() {
    const now = performance.now();
    if (now - last < 200) gap += (Math.min(50, now - last) - gap) * 0.03; // longer: it was hidden. A few hiccups are not enough
    last = now;
    if (fine && gap > 22) {
      fine = false;
      gap = 16;
      if (composer) corners.enabled = false;
      if (composer) finish.uniforms.depth.value = 0;
      if (veil) [veil.coarse, drawn] = [3, ''];
    }
    if (gap < 40 || effort < 0.7) return; // some screens stay at 30 images per second to save power
    effort -= 0.15;
    gap = 16;
  }

  // Nothing is drawn until the graphics card is ready for it.
  let ready = false;
  let gone = false;
  let warmed;
  function warm() {
    return (warmed ??= (async () => {
      await slices;
      scene.environment = await (reflections ??= drawReflections());
      await air?.paint(renderer);
      if (air) scene.environment = (ownSky = skyAround(air)).texture;
      const target = composer?.renderTarget2 ?? null;
      await Promise.all([learn(scene, camera, target), learn(front, camera, target), learn(touches, camera, target)]);
      if (gone) return;
      // A first picture of one pixel sends the shapes and textures now, not when the visitor scrolls to the scene.
      renderer.setViewport(0, 0, 1, 1);
      draw();
      keepPrograms(); // after this picture: shadows have programs too
      ready = true;
    })());
  }
  setTimeout(() => (warming = warming.then(warm)));

  let ownSky; // what shines on metal out there
  const draw = () => (composer ? composer.render() : renderer.render(scene, camera));

  function render(canvas) {
    if (!ready) return void warm();
    pace();
    // On ordinary screens, more dots than the screen has make the edges smoother.
    const sharpness = Math.min(Math.max(devicePixelRatio, fine ? 1.5 : 1), 2) * effort;
    const width = Math.round(canvas.clientWidth * sharpness);
    const height = Math.round(canvas.clientHeight * sharpness);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    if (Math.abs(camera.aspect - width / height) > 0.001) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (camera.position.equals(aimed)) aim(); // or the scene moves the camera by itself
    }
    // All scenes share the corner of one drawing area: giving it another size for each of them is slow.
    const area = renderer.domElement;
    if (area.width < width || area.height < height) {
      renderer.setSize(Math.max(area.width, width), Math.max(area.height, height), false);
    }
    renderer.setViewport(0, 0, width, height);
    renderer.setScissor(0, 0, width, height);
    renderer.setScissorTest(true);
    if (composer && drawn !== (drawn = `${width} ${height}`)) {
      const { depthTexture } = composer.renderTarget2; // does not follow by itself
      depthTexture.dispose();
      Object.assign(depthTexture.image, { width, height });
      composer.setSize(width, height);
      spill.setSize(canvas.clientWidth, canvas.clientHeight); // the same light on every screen
    }
    draw();
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(area, 0, area.height - height, width, height, 0, 0, width, height);
    overlays.get(canvas)?.forEach((draw) => draw(ctx, camera));
  }

  // Frees the memory of a scene that will not be drawn again.
  function dispose() {
    gone = true;
    for (const root of [scene, front]) root.traverse((part) => {
      part.geometry?.dispose();
      part.shadow?.dispose();
      if (part.material?.map !== halo) part.material?.map?.dispose();
      part.material?.dispose();
      if (part.isInstancedMesh) part.dispose();
    });
    ownSky?.dispose();
    for (const pass of composer?.passes ?? []) pass.dispose();
    composer?.dispose();
  }

  look(...view);
  return { scene, front, camera, sun, sky, mist: finish?.uniforms.open.value, shafts: finish?.uniforms.shafts.value, air, shade: lightAround, look, render, dispose };
}

// Skips the drawing of canvases that are off screen.
export function watchVisible(canvases, margin = '0%') {
  const visible = new Set();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) visible[isIntersecting ? 'add' : 'delete'](target);
  }, { rootMargin: `${margin} 0%` });
  for (const canvas of canvases) observer.observe(canvas);
  return visible;
}
