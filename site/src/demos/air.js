// The air of the outdoor scenes: a low sun, a sky that takes its colors from it, haze that hides what is far away, and clouds
// that have a thickness. createStage(size, detail, { air: { sun: [0.6, 0.12, -0.8] } }) does all of it. Everything is in meters.
//   sun: the way to it. haze: 1 for a clear evening. clouds: how much of the sky they take, 0 for none. low, high: between which
//   heights they float. flat: true paints them once and for all on the sky, for a camera that stays on the ground: it costs nothing.
//   The sky has a wide range of light, like an HDRI: createStage lights the scene with it, and it shows in whatever shines.
//   AIR, a piece of GLSL: skyLight(way) is the color of the sky that way, hazed(light, from, way, far) what the air leaves of a
//   light after so many meters. Any shader that has air.uniforms may use it, as water.js does.
import { BackSide, Color, CustomBlending, HalfFloatType, LinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderTarget, ZeroFactor } from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { calm } from '../calm.js';

export const AIR = `
  uniform vec3 sunWay, zenith, above, horizon, gold;
  uniform float haze, meters, abyss; // the haze, how many meters one unit of the scene is, and how dark it is below
  vec3 skyLight(vec3 way) {
    float up = max(way.y, 0.0);
    float side = 0.5 + 0.5 * dot(normalize(way.xz + 1e-5), normalize(sunWay.xz));
    float toward = max(0.0, dot(way, sunWay));
    vec3 light = mix(zenith, above, exp(-up * 2.6));
    light = mix(light, mix(horizon, gold * 0.8, 0.75 * side * side * side), exp(-up * mix(9.0, 5.0, side)));
    return light + gold * (0.22 * pow(toward, 8.0) + 0.55 * pow(toward, 80.0));
  }
  // Where there is no ground, the night rises from below.
  vec3 airLight(vec3 way) {
    vec3 light = skyLight(normalize(vec3(way.x, max(0.02, way.y), way.z)));
    return mix(light, 0.4 * zenith, abyss * smoothstep(0.12, -0.55, way.y));
  }
  // The air is thicker close to the ground.
  vec3 hazed(vec3 light, vec3 from, vec3 way, float far) {
    float climb = way.y * far / 900.0;
    float thick = abs(climb) < 0.001 ? 1.0 : (1.0 - exp(-climb)) / climb;
    float through = exp(-haze * far * (0.000012 + 0.00006 * exp(-max(from.y, 0.0) / 900.0) * thick) - pow(far / 15000.0, 3.0)); // nothing is left of the edge of the world
    return mix(airLight(way) * mix(1.0, 0.62, through), light, through);
  }`;

const sheet = 'varying vec2 spot; void main() { spot = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const CLOUDS = `
  uniform sampler2D drift;
  uniform vec3 slab; // from what height to what height, then how much of the sky they take
  uniform float now;
  ${AIR}
  // Three dimensions out of a flat picture: a pile of its pieces, each blended with the next one.
  float pile(vec3 at) {
    float level = floor(at.y);
    vec2 a = at.xz + level * vec2(0.37, 0.71);
    return mix(textureLod(drift, a, 0.0).r, textureLod(drift, a + vec2(0.37, 0.71), 0.0).r, smoothstep(0.0, 1.0, at.y - level));
  }
  float cloud(vec3 at, bool fine) {
    float high = (at.y - slab.x) / (slab.y - slab.x);
    if (high < 0.0 || high > 1.0) return 0.0;
    at.xz += now * vec2(9.0, 4.0);
    float field = 0.62 * textureLod(drift, at.xz / 26000.0, 0.0).r + 0.38 * textureLod(drift, at.zx / 8300.0 + 0.4, 0.0).r;
    float body = smoothstep(0.0, 0.12, high) * smoothstep(1.0, 0.25, high); // flat below, round above
    float thick = field - mix(0.72, 0.36, slab.z) - 0.16 * (1.0 - body);
    if (thick < -0.17) return 0.0;
    thick += 0.34 * (pile(at / vec3(5200.0, 260.0, 5200.0)) - 0.5);
    thick -= fine ? 0.13 * pile(at / vec3(1300.0, 90.0, 1300.0)) : 0.065;
    return clamp(thick * 7.0, 0.0, 1.0) * body;
  }
  // From a point, up to something solid. start: between 0 and 1, where the first step begins.
  vec4 walk(vec3 from, vec3 way, float solid, float start) {
    float a = (slab.x - from.y) / way.y, b = (slab.y - from.y) / way.y;
    float first = from.y > slab.x && from.y < slab.y ? 0.0 : min(a, b);
    float last = min(solid, max(a, b));
    if (first < 0.0 || last <= first) return vec4(0.0);
    last = min(last, first + 14000.0);
    float part = (last - first) / float(STEPS);
    float toward = max(0.0, dot(way, sunWay));
    float ahead = 0.5 + 1.2 * pow(toward, 6.0) + 2.5 * pow(toward, 40.0); // the edges shine in front of the sun
    vec3 light = vec3(0.0);
    float left = 1.0, middle = 0.0, seen = 0.0;
    for (int n = 0; n < STEPS; n++) {
      float far = first + (float(n) + start) * part;
      vec3 at = from + way * far;
      float thick = cloud(at, far < 9000.0);
      if (thick <= 0.0) continue;
      float hides = cloud(at + sunWay * 130.0, false) + 1.7 * cloud(at + sunWay * 380.0, false);
      float high = (at.y - slab.x) / (slab.y - slab.x);
      vec3 lit = gold * ahead * (0.9 * exp(-hides * 1.7) + 0.16 * exp(-hides * 0.5)) + mix(horizon, above, high) * (0.45 + 0.55 * high);
      float hidden = 1.0 - exp(-thick * min(part, 600.0) * 0.006);
      light += left * hidden * lit;
      middle += left * hidden * far;
      seen += left * hidden;
      left *= 1.0 - hidden;
      if (left < 0.02) break;
    }
    if (seen <= 0.001) return vec4(0.0);
    middle /= seen;
    float faint = seen * (1.0 - smoothstep(16000.0, 28000.0, middle));
    return vec4(hazed(light / seen, from, way, middle) * faint, faint);
  }`;


// Walks through them, at half size.
const WALK = `
  uniform sampler2D depths;
  uniform mat4 unlens, eye;
  varying vec2 spot;
  ${CLOUDS}
  void main() {
    vec4 point = unlens * vec4(vec3(spot, texture2D(depths, spot).r) * 2.0 - 1.0, 1.0);
    vec3 way = (eye * vec4(point.xyz / point.w, 0.0)).xyz;
    float solid = length(way);
    way /= solid;
    solid *= meters;
    // 16 different starts, in squares of 4 dots that the next pass blends.
    vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
    float start = (mod(cell.x * 5.0 + cell.y * 7.0 + cell.x * cell.y * 2.0, 16.0) + 0.5) / 16.0;
    gl_FragColor = walk(eye[3].xyz * meters, way, solid > 15000.0 || texture2D(depths, spot).r == 1.0 ? 30000.0 : solid, start);
  }`;

// The same clouds all around, seen from the ground: x turns, y goes up, with more dots close to the horizon.
const PAINT = `
  varying vec2 spot;
  ${CLOUDS}
  void main() {
    float turn = spot.x * 6.2831853, up = spot.y * spot.y * 1.5707963;
    gl_FragColor = walk(vec3(0.0, 100.0, 0.0), vec3(cos(turn) * cos(up), sin(up) + 0.001, sin(turn) * cos(up)), 30000.0, 0.5);
  }`;

// What the air adds in front of each dot, and how much of the picture it hides.
const VEIL = `
  uniform sampler2D depths, clouds;
  uniform mat4 unlens, eye;
  uniform bool cloudy;
  varying vec2 spot;
  ${AIR}
  void main() {
    float depth = texture2D(depths, spot).r;
    vec4 point = unlens * vec4(vec3(spot, depth) * 2.0 - 1.0, 1.0);
    vec3 way = (eye * vec4(point.xyz / point.w, 0.0)).xyz;
    float far = length(way);
    way /= far;
    far *= meters;
    vec3 added = vec3(0.0);
    float through = 1.0;
    if (depth < 1.0) {
      added = hazed(vec3(0.0), eye[3].xyz * meters, way, far);
      through = hazed(vec3(1.0), eye[3].xyz * meters, way, far).g - added.g;
    }
    if (cloudy) {
      vec2 dot1 = 1.0 / vec2(textureSize(clouds, 0));
      vec4 cloud = vec4(0.0);
      for (int n = 0; n < 16; n++) cloud += texture2D(clouds, spot + (vec2(n % 4, n / 4) - 1.5) * dot1);
      cloud /= 16.0;
      added = cloud.rgb + (1.0 - cloud.a) * added;
      through *= 1.0 - cloud.a;
    }
    gl_FragColor = vec4(added, 1.0 - through);
  }`;

// violet and rose: the colors of the evening on the website. drift: a picture of smooth random values.
export function createAir({ sun = [0.6, 0.12, -0.8], haze = 1, clouds = 0.5, low = 2500, high = 3400, flat = false, meters = 1, power = 1, abyss = 0 }, violet, rose, drift) {
  const light = new Color(1, 0.5, 0.2).lerp(rose, 0.12);
  const uniforms = {
    sunWay: { value: new Vector3(...sun).normalize() },
    zenith: { value: violet.clone().lerp(new Color(0.02, 0.06, 0.18), 0.6).multiplyScalar(0.42) },
    above: { value: violet.clone().lerp(rose, 0.25).multiplyScalar(0.62) },
    horizon: { value: rose.clone().lerp(new Color(0.9, 0.42, 0.24), 0.35).multiplyScalar(0.72) },
    gold: { value: light.clone().multiplyScalar(1.25) },
    haze: { value: haze }, meters: { value: meters }, abyss: { value: abyss },
  };
  for (const name of ['zenith', 'above', 'horizon', 'gold']) uniforms[name].value.multiplyScalar(power);
  const dome = new Mesh(new SphereGeometry(1, 32, 24), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: { ...uniforms, drift: { value: drift }, painted: { value: null }, cover: { value: +flat } },
    vertexShader: `varying vec3 way;
      void main() { way = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w * 0.9999999; }`,
    fragmentShader: `varying vec3 way;
      uniform sampler2D painted, drift;
      uniform float cover; // 0 when the painted clouds do not show
      ${AIR}
      void main() {
        vec3 to = normalize(way);
        float disc = dot(to, sunWay) > 0.0 ? smoothstep(0.0155, 0.0135, length(cross(to, sunWay))) : 0.0;
        vec3 light = airLight(to) + gold * vec3(1.0, 1.1, 1.3) * 9.0 * disc;
        if (to.y > 0.0) {
          // Thin ice clouds, very high, combed by the wind.
          vec2 at = to.xz / (to.y + 0.12) * 0.045;
          at = vec2(at.x + 0.6 * at.y, at.y - 0.6 * at.x);
          float bend = textureLod(drift, at * 0.7, 0.0).r;
          float veil = 0.6 * textureLod(drift, at * vec2(0.8, 3.4) + 0.5 * bend, 0.0).r + 0.4 * textureLod(drift, at * vec2(2.6, 13.0) + bend, 0.0).r;
          veil = smoothstep(0.47, 0.72, veil) * smoothstep(0.4, 0.62, bend) * smoothstep(0.02, 0.2, to.y);
          light += 0.6 * veil * (0.45 * horizon + gold * (0.12 + 0.5 * pow(max(0.0, dot(to, sunWay)), 6.0)));
          vec4 cloud = cover * textureLod(painted, vec2(atan(to.z, to.x) / 6.2831853, sqrt(asin(min(1.0, to.y)) / 1.5707963)), 0.0);
          light = light * (1.0 - cloud.a) + cloud.rgb;
        }
        gl_FragColor = vec4(light, 1.0);
      }`,
  }));
  dome.frustumCulled = false;
  dome.renderOrder = 1; // after everything solid
  const { painted, cover } = dome.material.uniforms;
  const slab = clouds && { slab: { value: new Vector3(low, high, clouds) }, drift: { value: drift }, now: { value: 0 } };
  // Piece by piece, or it would freeze the page.
  async function paint(renderer, wide = 4096) {
    if (!clouds || abyss) return;
    const picture = new WebGLRenderTarget(wide, wide / 4, { type: HalfFloatType, wrapS: RepeatWrapping, minFilter: LinearFilter, depthBuffer: false });
    const sheet_ = new FullScreenQuad(new ShaderMaterial({ uniforms: { ...uniforms, ...slab }, vertexShader: sheet, fragmentShader: PAINT, defines: { STEPS: 40 }, depthTest: false, depthWrite: false }));
    picture.scissorTest = true;
    for (let n = 0; n < 16; n++) {
      picture.scissor.set((n * wide) / 16, 0, wide / 16, wide / 4);
      renderer.setRenderTarget(picture);
      sheet_.render(renderer);
      renderer.setRenderTarget(null);
      await new Promise((done) => setTimeout(done));
    }
    sheet_.material.dispose();
    sheet_.dispose();
    painted.value = picture.texture;
    dome.material.addEventListener('dispose', () => picture.dispose());
  }
  return { meters, power, way: uniforms.sunWay.value, light, uniforms, dome, paint, cover, flat: +flat, clouds: !flat && slab };
}

// Draws the haze and the clouds over a picture, whose depth is in `depths`.
export class AirPass extends Pass {
  constructor(air, camera, depths) {
    super();
    this.needsSwap = false;
    this.air = air;
    this.coarse = 2; // the clouds are that many times smaller than the picture
    this.target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    const shared = { ...air.uniforms, depths: { value: depths }, unlens: { value: camera.projectionMatrixInverse }, eye: { value: camera.matrixWorld } };
    const flat = { vertexShader: sheet, depthTest: false, depthWrite: false };
    this.walk = new ShaderMaterial({ ...flat, uniforms: { ...shared, ...air.clouds }, fragmentShader: WALK, defines: { STEPS: 30 } });
    this.veil = new ShaderMaterial({
      ...flat, uniforms: { ...shared, clouds: { value: this.target.texture }, cloudy: { value: !!air.clouds } }, fragmentShader: VEIL,
      transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    });
    this.sheet = new FullScreenQuad();
  }
  setSize(width, height) {
    this.target.setSize(Math.ceil(width / this.coarse), Math.ceil(height / this.coarse));
  }
  render(renderer, _, picture) {
    const { autoClear } = renderer;
    renderer.autoClear = false;
    if (this.air.clouds) {
      if (!calm) this.air.clouds.now.value = performance.now() / 1000;
      this.sheet.material = this.walk;
      renderer.setRenderTarget(this.target);
      this.sheet.render(renderer);
    }
    this.sheet.material = this.veil;
    renderer.setRenderTarget(picture);
    this.sheet.render(renderer);
    renderer.autoClear = autoClear;
  }
  dispose() {
    for (const part of [this.target, this.walk, this.veil, this.sheet]) part.dispose();
  }
}
