// What Rocket flies through: dusk over a sea of clouds, then the black of space, and the Earth below.
//   const dome = flightSky();      dome.fly(height, out);     every picture. out: 0 in the air, 1 in space
//   const far = deepStars(700);    far.material.uniforms.shine.value = 0 to 1
//   const puff = cloudBank();      a sprite. Move it, its size is about 1 by 0.5
//   const earth = buildEarth();    a ball of 60
import {
  AdditiveBlending, BackSide, BufferGeometry, Float32BufferAttribute, Group, MathUtils, Mesh, Points, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial,
} from 'three';
import { color, drawnTexture, driftTexture, inSlices } from '../scene.js';
import { dice, noise } from '../sky.js';
import { SPACE } from './game.js';

const { smoothstep } = MathUtils;
const SEA = 34; // height of the clouds one flies above
const LAYERS = 9; // sheets of cloud, one above another: together they look thick

export function flightSky() {
  const uniforms = {
    ink: { value: color('--ink') }, violet: { value: color('--dusk') }, rose: { value: color('--ember') }, mist: { value: color('--mist') },
    drift: { value: driftTexture() }, height: { value: 0 }, space: { value: 0 }, now: { value: 0 },
  };
  const dome = new Mesh(new SphereGeometry(1, 32, 24), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: `varying vec3 way;
      void main() { way = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`,
    fragmentShader: `uniform vec3 ink; uniform vec3 violet; uniform vec3 rose; uniform vec3 mist; uniform sampler2D drift; uniform float height; uniform float space; uniform float now;
      varying vec3 way;
      float cloudy(vec2 at) { return 0.55 * texture2D(drift, at).r + 0.3 * texture2D(drift, at.yx * 2.7 + 0.3).r + 0.15 * texture2D(drift, at * 7.3).r; }
      void main() {
        vec3 to = normalize(way);
        float turn = atan(to.x, -to.z);
        float near = exp(-(turn + 0.14) * (turn + 0.14) / 0.05); // to where the sun has set
        float climb = clamp(height / ${SPACE.toFixed(1)}, 0.0, 1.0);
        // The higher, the thinner the air: its colors shrink to a line on the horizon.
        float up = to.y / mix(0.3, 0.075, climb);
        vec3 night = mix(mix(ink, violet, 0.16), vec3(0.0015, 0.001, 0.003), space);
        vec3 light = mix(mix(violet, rose, 0.25 + 0.5 * near) * (0.2 + 0.36 * near), violet * 0.25, smoothstep(0.0, 0.75, up));
        light = mix(light, night, smoothstep(0.35, mix(1.5, 2.4, climb), up));
        light = mix(light, night * 0.7 + violet * 0.05 * (1.0 - space), smoothstep(0.0, -0.8, up));
        light += (rose + 0.25 * mist) * near * 0.22 * exp(-up * up * (up < 0.0 ? 30.0 : 9.0));
        light = mix(light, vec3(0.0015, 0.001, 0.003), space);
        // Thin clouds, high above.
        float veil = smoothstep(0.47, 0.66, texture2D(drift, vec2(turn * 4.0 + now, to.y * 22.0) / 8.0).r) * smoothstep(0.02, 0.09, to.y) * (1.0 - climb);
        light = mix(light, mix(violet * 0.3, rose * 0.62, exp(-up * 0.9) * (0.35 + 0.65 * near)), 0.55 * veil);

        // The sea of clouds, from above or from below, nearest sheet first.
        float left = 1.0 - space;
        vec3 sea = vec3(0.0);
        bool over = height > ${SEA.toFixed(1)};
        for (int n = 0; n < ${LAYERS}; n++) {
          float level = float(over ? ${LAYERS - 1} - n : n) / ${(LAYERS - 1).toFixed(1)};
          float gap = ${SEA.toFixed(1)} + 5.0 * level - height;
          float far = gap / to.y;
          if (far < 0.0 || far > 900.0) continue;
          vec2 at = (to.xz * far + vec2(now * 90.0, 0.0)) / 150.0;
          float thick = smoothstep(0.0, 0.09, cloudy(at) - 0.43 - 0.13 * level) * exp(-far / 210.0) * smoothstep(0.0, 6.0, abs(gap)); // none right on the camera
          vec3 top = mix(violet, rose, 0.3 + 0.45 * near) * (0.3 + 0.55 * near) + 0.1 * mist;
          vec3 tone = mix(violet * 0.12 + ink * 0.5, top, level * level * 0.85 + 0.08);
          tone = mix(light, tone, exp(-far / 260.0));
          sea += left * thick * tone;
          left *= 1.0 - thick;
        }
        light = light * mix(1.0, left, 1.0 - space) + sea;

        // The Milky Way.
        float across = to.y * 0.8 - turn * 0.75 - 0.12;
        float dust = texture2D(drift, vec2(turn, to.y) * 1.1 + 0.2).r * 0.6 + texture2D(drift, vec2(to.y, turn) * 3.7).r * 0.4;
        float band = exp(-across * across / 0.014) * smoothstep(0.3, 0.75, dust);
        float lane = smoothstep(0.42, 0.6, texture2D(drift, vec2(turn, to.y) * 2.3 + 0.6).r) * exp(-across * across / 0.003); // dark dust in its middle
        light += space * (mix(violet, rose, dust) * 0.2 + mist * 0.05) * band * (1.0 - 0.8 * lane);
        gl_FragColor = vec4(light, 1.0);
      }`,
  }));
  dome.frustumCulled = false;
  dome.renderOrder = 1; // drawn after everything solid, only where nothing hides it
  dome.fly = (height, out) => {
    uniforms.height.value = height;
    uniforms.space.value = out;
    uniforms.now.value = performance.now() / 60000;
  };
  return dome;
}

// A few bright ones, many faint ones, hardly tinted, that twinkle through the air only.
export function deepStars(count, wide, high, away) {
  const [places, looks, tints] = [[], [], []];
  const [mist, violet, rose] = ['--mist', '--dusk', '--ember'].map(color);
  for (let n = 0; n < count; n++) {
    places.push((Math.random() - 0.5) * wide, (Math.random() - 0.35) * high, -away);
    const bright = Math.random() ** 14;
    looks.push(1.3 + 4.2 * bright, 0.25 + 0.75 * Math.random() ** 2 + bright, Math.random() * 7);
    const tint = mist.clone().lerp(Math.random() < 0.5 ? violet : rose, 0.4 * Math.random());
    tints.push(tint.r, tint.g, tint.b);
  }
  const sky = new BufferGeometry();
  sky.setAttribute('position', new Float32BufferAttribute(places, 3));
  sky.setAttribute('look', new Float32BufferAttribute(looks, 3));
  sky.setAttribute('tint', new Float32BufferAttribute(tints, 3));
  const points = new Points(sky, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { shine: { value: 0 }, air: { value: 1 }, now: { value: 0 }, dots: { value: 1 } },
    vertexShader: `attribute vec3 look; attribute vec3 tint; uniform float shine; uniform float air; uniform float now; uniform float dots; varying vec3 tone;
      void main() {
        tone = tint * look.y * shine * (1.0 - 0.45 * air * (0.5 + 0.5 * sin(now * 3.0 + look.z)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = look.x * 2.2 * dots;
      }`,
    fragmentShader: `varying vec3 tone;
      void main() { vec2 at = gl_PointCoord - 0.5; float away = length(at) * 2.0; gl_FragColor = vec4(tone * (exp(-away * away * 14.0) * 1.6 + 0.12 * max(0.0, 1.0 - away)), 1.0); }`,
  }));
  points.frustumCulled = false;
  return points;
}

// Heaps of cloud with a flat foot, bright on top, on the side of the sunset. Four of them are drawn once.
const banks = [];
const SIDE = 192;
function bankTexture(n) {
  if (!banks[n]) inSlices(drawBank(banks[n] = drawnTexture(SIDE, () => {}), n));
  return banks[n];
}

function* drawBank(texture, n) {
  const balls = Array.from({ length: 9 }, (_, k) => {
    const x = (k + 0.5) / 4.5 - 1;
    return [x * 0.68, -0.3 + (1 - x * x) * 0.55 * dice(k, n), 0.2 + 0.2 * (1 - x * x) * (0.6 + 0.4 * dice(k, n + 9))];
  });
  const thick = new Float32Array(SIDE ** 2);
  for (let at = 0; at < thick.length; at++) {
    if (at % SIDE === 0) yield;
    const [x, y] = [((at % SIDE) / SIDE) * 2 - 1, 1 - (Math.floor(at / SIDE) / SIDE) * 2];
    let field = 0;
    for (const [a, b, wide] of balls) field += Math.exp(-((x - a) ** 2 + (y - b) ** 2) / (wide * wide * 0.7));
    let rough = 0;
    for (let [scale, weight] = [3, 0.5]; scale < 50; scale *= 2, weight *= 0.55) rough += weight * noise((x + 2) * scale + n * 31, (y + 2) * scale, 1e6);
    thick[at] = Math.max(0, Math.min(1.1, field) + 1.3 * (rough - 0.5) - 0.4) * smoothstep(y, -0.55, -0.2) * smoothstep(1 - Math.abs(x), 0, 0.2) * smoothstep(1 - y, 0, 0.2);
  }
  const [violet, rose, mist] = ['--dusk', '--ember', '--mist'].map(color);
  const [dark, bright] = [violet.clone().multiplyScalar(0.2), rose.clone().lerp(mist, 0.2).multiplyScalar(0.44)];
  const ctx = texture.image.getContext('2d');
  const image = ctx.createImageData(SIDE, SIDE);
  const tone = dark.clone();
  for (let at = 0; at < thick.length; at++) {
    if (at % SIDE === 0) yield;
    const x = at % SIDE;
    // Light comes from the upper left: what stands between it and here takes it away.
    let above = 0;
    for (let step = 1; step < 9; step++) above += thick[Math.max(0, at - step * 4 * SIDE - Math.min(x, step * 2))] ?? 0;
    const lump = thick[at] - (thick[Math.max(0, at - 5 * SIDE - 4)] ?? 0) + 0.6 * (thick[at] - (thick[Math.max(0, at - 2 * SIDE - 1)] ?? 0)); // faces the light
    tone.copy(dark).lerp(bright, Math.min(1, Math.max(0, Math.exp(-above * 0.36) * 0.85 + 0.5 * lump + 0.06)));
    image.data.set([...tone.clone().convertLinearToSRGB().toArray().map((value) => value * 255), 255 * smoothstep(thick[at], 0, 0.42)], at * 4);
  }
  ctx.putImageData(image, 0, 0);
  texture.needsUpdate = true;
}
// One puff of smoke, lit from the upper left.
let smoke;
export function smokeTexture() {
  return (smoke ??= drawnTexture(96, (ctx) => {
    const image = ctx.createImageData(96, 96);
    for (let at = 0; at < 96 * 96; at++) {
      const [x, y] = [((at % 96) / 48) - 1, 1 - Math.floor(at / 96) / 48];
      const rough = 0.6 * noise((x + 2) * 3, (y + 2) * 3, 1e6) + 0.4 * noise((x + 2) * 8, (y + 2) * 8, 1e6);
      const tone = 150 + 70 * (y - x) * 0.7 + 90 * (rough - 0.5);
      image.data.set([tone, tone, tone + 6, 255 * smoothstep(0.95 - Math.hypot(x, y) + 0.7 * (rough - 0.5), 0, 0.6)], at * 4);
    }
    ctx.putImageData(image, 0, 0);
  }));
}

export function cloudBank(n, opacity) {
  return new Sprite(new SpriteMaterial({ map: bankTexture(n % 4), transparent: true, opacity, depthWrite: false, fog: false }));
}

// The Earth from above, at the end of the day: cities light up on its dark side. One looks at its top.
export function buildEarth() {
  const earth = new Group();
  const uniforms = {
    night: { value: color('--night') }, green: { value: color('--green') }, violet: { value: color('--dusk') }, rose: { value: color('--ember') }, mist: { value: color('--mist') },
    drift: { value: driftTexture() }, now: { value: 0 },
  };
  const vertexShader = `varying vec3 spot; varying vec3 facing; varying vec3 toward;
    void main() { spot = position; vec4 at = modelViewMatrix * vec4(position, 1.0); facing = normalMatrix * normal; toward = -at.xyz; gl_Position = projectionMatrix * at; }`;
  const land = new Mesh(new SphereGeometry(60, 160, 96), new ShaderMaterial({
    uniforms, vertexShader,
    fragmentShader: `uniform vec3 night; uniform vec3 green; uniform vec3 violet; uniform vec3 rose; uniform vec3 mist; uniform sampler2D drift; uniform float now;
      varying vec3 spot; varying vec3 facing; varying vec3 toward;
      float at(vec2 where) { return texture2D(drift, where).r; }
      float clouds(vec2 p) { vec2 bend = 0.12 * vec2(at(p * 1.7), at(p.yx * 1.7 + 0.4)); return 0.5 * at(p * vec2(1.1, 2.0) + bend + now) + 0.32 * at(p * 4.1 + bend * 2.0 + now) + 0.18 * at(p * 13.0 - bend); }
      void main() {
        vec3 n = normalize(facing);
        vec3 eye = normalize(toward);
        vec2 p = spot.xz / 60.0 * 0.8 + 0.31;
        float high = 0.55 * at(p) + 0.27 * at(p * 2.9 + 0.2) + 0.12 * at(p * 8.3) + 0.06 * at(p * 23.0);
        float ground = smoothstep(0.485, 0.497, high);
        float day = smoothstep(-0.35, 0.75, dot(n, normalize(vec3(-0.75, 0.5, 0.1)))); // the sun is low on the left
        vec3 sea = mix(violet * 0.035, violet * 0.13 + night * 0.7, day);
        sea += rose * 0.4 * pow(max(0.0, dot(reflect(-eye, n), normalize(vec3(-0.6, 0.55, -0.6)))), 9.0);
        sea += violet * 0.12 * smoothstep(0.45, 0.485, high); // shallow water
        vec3 soil = mix(green * 0.2 + night * 0.55, night * 0.9 + mist * 0.12, smoothstep(0.53, 0.64, high)) * (0.18 + 0.95 * day) * (0.75 + 0.6 * at(p * 31.0));
        vec3 light = mix(sea, soil, ground);
        float town = ground * smoothstep(0.6, 0.7, at(p * 17.0 + 0.5)) * smoothstep(0.52, 0.68, at(p * 61.0)) * smoothstep(0.62, 0.3, day);
        float cover = smoothstep(0.51, 0.64, clouds(p));
        float shade = smoothstep(0.51, 0.64, clouds(p + vec2(0.006, 0.003))); // of the clouds, on the ground
        light *= 1.0 - 0.45 * shade;
        light = mix(light, mix(violet * 0.2, mist * 0.75 + rose * 0.12, day), 0.88 * cover);
        light += (mist * 0.55 + green * 0.7) * 1.7 * town * (1.0 - cover);
        float rim = 1.0 - max(0.0, dot(n, eye));
        light = mix(light, mix(violet, rose, 0.35 + 0.4 * day) * (0.4 + 0.6 * day), 0.8 * pow(rim, 5.0)); // air, thicker toward the edge
        gl_FragColor = vec4(light, 1.0);
      }`,
  }));
  const air = new Mesh(new SphereGeometry(63.2, 128, 96), new ShaderMaterial({
    side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms, vertexShader,
    fragmentShader: `uniform vec3 violet; uniform vec3 rose; uniform vec3 mist; varying vec3 facing; varying vec3 toward;
      void main() {
        vec3 n = normalize(facing);
        float deep = clamp(-dot(n, normalize(toward)) / 0.315, 0.0, 1.0); // 0 at the edge of the air, 1 on the ground
        float day = smoothstep(0.5, -0.6, n.x);
        vec3 tone = mix(violet, mix(rose, mist, 0.35 * day), pow(deep, 3.0));
        gl_FragColor = vec4(tone * (0.1 * deep + 1.1 * pow(deep, 5.0)) * (0.35 + 0.8 * day), 1.0);
      }`,
  }));
  earth.add(land, air);
  earth.turn = (seconds) => { uniforms.now.value = seconds * 0.0006; };
  return earth;
}
