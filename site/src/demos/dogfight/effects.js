// What a duel throws in the air: tracers, hits, the smoke of a damaged plane, vapor at the tips of the wings in a hard turn,
// the explosion of a plane, its wreck that falls and burns, dust on the land and spray on the water.
//   const effects = createEffects(stage, models);   a stage with air; models: the two planes of plane.js, for .gun, .jets and .tips
//   effects.step(game, world.high);                  after each step of the rules; world.high(x, z): the height of the land that is seen
//   effects.update(elapsed, planes);                 at every picture, in ms, planes from blend()
//   effects.gone[n]                                  this plane blew up: its model must not be drawn anymore
//   effects.clear();                                 a new duel
// Everything is made at the start, and used again and again: four things to draw, whatever happens.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Object3D,
  OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, PointLight, ShaderMaterial, Vector2, Vector3,
} from 'three';
import { calm } from '../../calm.js';
import { AIR } from '../air.js';
import { crowd } from '../parts.js';
import { color, driftTexture, metal } from '../scene.js';
import { FX, HEALTH, HEALTH_FULL, UX, VX, X, Y, Z, load } from './game.js';

const [PUFFS, STREAKS, PIECES, RINGS] = [1500, 420, 36, 12];
const BULLET = 1100; // meters per second, more than the plane that fires it
const REACH = 0.75; // seconds of flight of a tracer
const [POINTS, APART, LASTS] = [90, 5, 1.7]; // of a vapor trail: points, meters between them, seconds
const HARD = 4.5; // g from which the wings leave a trail
const LOW = 28; // meters above a lake where a plane leaves a wake
const NOWHERE = -1e5;

const { random, hypot, min, max, exp, PI } = Math;
const some = (reach) => (random() - 0.5) * 2 * reach;

// GLSL: the color of a flame from its heat, 0 to 1: black, dark red, orange, then almost white.
const FLAME = `vec3 flame(float heat) {
  return vec3(0.95, 0.13, 0.012) * smoothstep(0.08, 0.5, heat) + vec3(0.95, 0.5, 0.06) * smoothstep(0.42, 0.85, heat) + vec3(1.2, 1.3, 0.7) * smoothstep(0.85, 1.25, heat);
}`;

// Smoke, fire, dust and spray are all balls eaten by a noise, lit by the sun. The colors are already multiplied by their
// opacity: what glows only adds to the picture and what is thick hides it, in a single drawing.
const cloud = (air) => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  uniforms: { ...air.uniforms, drift: { value: driftTexture() }, light: { value: new Vector3() }, bright: { value: new Color() }, shade: { value: new Color() }, fireAt: { value: new Vector3() }, glow: { value: new Color() }, lean: { value: new Vector2() } },
  vertexShader: `
    uniform vec2 lean; // how many meters the land climbs per meter, where the plane fell
    attribute vec4 place; // and its size
    attribute vec4 look; // age from 0 to 1, chance, opacity, roll
    attribute vec4 tint; // and its heat
    attribute vec4 flow; // how far it is stretched, and the height of the ground there
    varying vec2 spot;
    varying vec4 puff;
    varying vec4 dye;
    varying vec2 close; // to the camera, to the ground: 0 where it must not be seen anymore
    varying vec3 where;
    void main() {
      spot = position.xy;
      puff = look;
      dye = tint;
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      vec2 way = vec2(dot(flow.xyz, right), dot(flow.xyz, up));
      float far = length(way);
      vec2 along = way / max(far, 0.001);
      vec2 corner = position.xy * place.w + along * dot(position.xy, along) * far;
      vec3 at = place.xyz + right * corner.x + up * corner.y;
      vec4 seen = viewMatrix * vec4(at, 1.0);
      close = vec2((-seen.z - 0.7 * place.w) / (15.0 + place.w), (at.y - flow.w - dot(lean, at.xz - place.xz)) / place.w);
      where = at;
      gl_Position = projectionMatrix * seen;
    }`,
  fragmentShader: `
    uniform sampler2D drift;
    uniform vec3 light; // where the sun is, seen from the camera
    uniform vec3 bright;
    uniform vec3 shade;
    uniform vec3 fireAt; // the biggest fire around, and its light
    uniform vec3 glow;
    varying vec2 spot;
    varying vec4 puff;
    varying vec4 dye;
    varying vec2 close;
    varying vec3 where;
    ${AIR}
    ${FLAME}
    mat2 roll;
    vec2 curl;
    float thick(vec2 p) {
      vec2 at = roll * p + curl;
      float noise = 0.72 * texture2D(drift, at, 0.8).r + 0.28 * texture2D(drift, at * 2.7 + 0.31, 0.8).r - 0.5;
      return sqrt(max(0.0, 1.0 - dot(p, p))) + noise * (1.5 + 1.2 * puff.x);
    }
    void main() {
      float edge = 1.0 - dot(spot, spot);
      if (edge <= 0.0) discard;
      roll = 0.13 * mat2(cos(puff.w), sin(puff.w), -sin(puff.w), cos(puff.w));
      curl = puff.y * vec2(7.3, 3.1);
      vec2 q = 0.7 * (roll * spot + curl);
      curl += 0.12 * (vec2(texture2D(drift, q + puff.x * 0.05).r, texture2D(drift, q + 0.37 - puff.x * 0.04).r) - 0.5);
      float here = thick(spot);
      float worn = 0.1 + 0.6 * puff.x;
      float dense = smoothstep(worn, worn + 0.7, here) * smoothstep(0.0, 0.85, edge); // soft, or a trail would look like beads
      float alpha = dense * puff.z * smoothstep(0.0, 0.5, close.y) * smoothstep(0.2, 1.4, close.x);
      if (alpha < 0.003) discard;
      vec2 slope = vec2(thick(spot + vec2(0.08, 0.0)), thick(spot + vec2(0.0, 0.08))) - here;
      vec3 normal = normalize(vec3(-slope * 2.6, 1.0));
      float day = clamp(dot(normal, light) * 0.65 + 0.35, 0.0, 1.0);
      float through = pow(max(0.0, -light.z), 4.0) * (1.0 - dense); // in front of the sun, thin edges shine
      vec3 lit = dye.rgb * (shade + bright * (day * day + 0.35 * through));
      vec3 to = (viewMatrix * vec4(fireAt - where, 0.0)).xyz;
      float apart = length(to);
      lit += dye.rgb * glow * (0.55 + 0.45 * dot(normal, to / max(apart, 0.01))) * pow(max(apart, 14.0), -1.2);
      vec3 way = where - cameraPosition;
      lit = hazed(lit, cameraPosition, normalize(way), length(way));
      float folds = texture2D(drift, 2.1 * (roll * spot + curl) + puff.x * 0.3, -1.0).r; // the fire shows between folds of soot
      vec3 fire = flame(dye.a * (0.1 + 0.55 * clamp(here, 0.0, 1.3) + 1.9 * (folds - 0.42)));
      gl_FragColor = vec4((lit + fire) * alpha, alpha * (1.0 - 0.3 * clamp(dye.a, 0.0, 1.0)));
    }`,
});

// Tracers, sparks and burning crumbs: a bright head and the line it leaves on the eye. Never thinner than a dot of the screen.
const streak = () => new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  vertexShader: `
    attribute vec4 head; // and its width
    attribute vec3 tail;
    attribute vec3 value;
    varying vec2 spot;
    varying vec3 light;
    void main() {
      spot = vec2(position.x, position.y * 0.5 + 0.5);
      vec4 a = viewMatrix * vec4(tail, 1.0), b = viewMatrix * vec4(head.xyz, 1.0);
      vec4 seen = mix(a, b, spot.y);
      vec3 way = normalize(b.xyz - a.xyz + vec3(0.0, 1e-4, 0.0));
      vec3 side = cross(way, normalize(seen.xyz));
      float slant = length(side); // seen from the end, it is a round light
      side = slant > 0.02 ? side / slant : vec3(1.0, 0.0, 0.0);
      float wide = max(head.w, 0.0011 * -seen.z);
      seen.xyz += side * position.x * wide + normalize(cross(side, seen.xyz)) * -position.y * wide * (1.0 - slant);
      light = value * min(1.0, 0.35 + 0.65 * head.w / wide);
      gl_Position = projectionMatrix * seen;
    }`,
  fragmentShader: `
    varying vec2 spot;
    varying vec3 light;
    void main() {
      float across = 1.0 - spot.x * spot.x;
      float along = pow(spot.y, 2.2) * smoothstep(1.0, 0.94, spot.y);
      gl_FragColor = vec4(light * across * across * along, min(1.0, 1.6 * across * along * min(1.0, max(light.r, max(light.g, light.b))))); // it hides a bright sky, or its color would be lost
    }`,
});

// The water that turns to mist behind the tips of the wings: two edges per point, always facing the camera.
const ribbon = (air) => new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide,
  uniforms: { ...air.uniforms, drift: { value: driftTexture() }, tone: { value: new Color() } },
  vertexShader: `
    attribute vec3 way;
    attribute vec4 look; // side, age from 0 to 1, opacity, meters since the start
    varying vec4 seen;
    varying vec3 where;
    varying float close;
    void main() {
      seen = look;
      where = position;
      vec4 mvPosition = viewMatrix * vec4(position, 1.0);
      vec3 side = normalize(cross((viewMatrix * vec4(way, 0.0)).xyz, mvPosition.xyz) + 1e-5);
      float wide = 0.05 + 0.6 * sqrt(look.y);
      float least = 0.0011 * -mvPosition.z;
      seen.z *= min(1.0, wide / least);
      mvPosition.xyz += side * look.x * max(wide, least);
      close = -mvPosition.z;
      gl_Position = projectionMatrix * mvPosition;
    }`,
  fragmentShader: `
    uniform sampler2D drift;
    uniform vec3 tone;
    varying vec4 seen;
    varying vec3 where;
    varying float close;
    ${AIR}
    void main() {
      float noise = texture2D(drift, vec2(seen.w * 0.011, seen.x * 0.05 + 0.3)).r;
      float across = 1.0 - seen.x * seen.x;
      float alpha = seen.z * across * across * smoothstep(0.25 + 0.4 * seen.y, 0.75, noise + 0.35 * (1.0 - seen.y)) * smoothstep(5.0, 32.0, close); // thin where it passes the camera
      if (alpha < 0.003) discard;
      vec3 way = where - cameraPosition;
      gl_FragColor = vec4(hazed(tone, cameraPosition, normalize(way), length(way)), alpha);
    }`,
});

// Foam that runs away on the water around a crash.
const foam = () => new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  uniforms: { drift: { value: driftTexture() }, tone: { value: new Color() } },
  vertexShader: `
    attribute vec4 place; // and its size
    attribute vec2 look; // age from 0 to 1, chance
    varying vec2 spot;
    varying vec2 age;
    void main() {
      spot = position.xy;
      age = look;
      gl_Position = projectionMatrix * viewMatrix * vec4(place.xyz + vec3(position.x, 0.0, position.y) * place.w, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D drift;
    uniform vec3 tone;
    varying vec2 spot;
    varying vec2 age;
    void main() {
      float far = length(spot) * (0.86 + 0.3 * texture2D(drift, spot * 0.16 + age.y * 2.0).r);
      if (far > 1.0) discard;
      float noise = texture2D(drift, spot * 0.24 + age.y * 5.0).r * 0.6 + texture2D(drift, spot * 0.7 - age.y * 3.0).r * 0.4;
      float ring = smoothstep(0.35, 0.86, far + 0.4 * (noise - 0.5)) * smoothstep(1.0, 0.88, far);
      float inside = smoothstep(0.42 + 0.25 * age.x, 0.7, noise) * smoothstep(1.0, 0.7, far);
      float alpha = (0.6 * ring * smoothstep(0.3, 0.6, noise) + 0.5 * inside) * pow(1.0 - age.x, 1.5);
      if (alpha < 0.004) discard;
      gl_FragColor = vec4(tone, alpha);
    }`,
});

// Shapes drawn many times in one go, each with its own numbers.
function swarm(scene, material, count, sizes, order, always = false) {
  const geometry = new InstancedBufferGeometry().copy(new PlaneGeometry(2, 2));
  const values = Object.fromEntries(Object.entries(sizes).map(([name, size]) => {
    const row = new InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, row);
    return [name, row];
  }));
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  scene.add(mesh);
  return {
    mesh, values,
    show(drawn) {
      geometry.instanceCount = drawn;
      mesh.visible = drawn > 0 || always;
      for (const row of Object.values(values)) {
        row.clearUpdateRanges();
        row.addUpdateRange(0, drawn * row.itemSize);
        row.needsUpdate = true;
      }
    },
  };
}

export function createEffects({ scene, front = scene, camera, sun, sky, air }, models = []) {
  const [pale, steel, green, ink] = ['--mist', '--steel', '--sun', '--ink'].map(color);
  const hot = new Color(1, 0.55, 0.2);
  const shots = [green.clone().lerp(pale, 0.15).multiplyScalar(5), hot.clone().multiplyScalar(6)]; // each plane has its tracers
  const skins = [ink.clone().lerp(green, 0.22), ink.clone().lerp(pale, 0.3)]; // and its pieces their color, under the soot
  const TONES = {
    soot: ink.clone().lerp(steel, 0.3), // burning fuel
    gray: steel.clone().lerp(pale, 0.35), // oil and steam, the first hits
    dust: pale.clone().lerp(new Color(0x8a6f55), 0.6),
    spray: pale.clone().multiplyScalar(1.1),
  };

  const clouds = swarm(front, cloud(air), PUFFS, { place: 4, look: 4, tint: 4, flow: 4 }, 6, true);
  const lines = swarm(front, streak(), STREAKS, { head: 4, tail: 3, value: 3 }, 7);
  const rings = swarm(scene, foam(), RINGS, { place: 4, look: 2 }, 4);
  const shard = new BoxGeometry(1, 1, 1); // a torn plate: every corner is pulled in by its own share
  const corner = shard.getAttribute('position');
  for (let n = 0; n < corner.count; n++) {
    const [x, y, z] = [corner.getX(n), corner.getY(n), corner.getZ(n)];
    const which = (x > 0 ? 1 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 4 : 0);
    corner.setXYZ(n, x * [1, 0.35, 0.8, 0.5, 0.2, 0.9, 0.45, 0.7][which], y, z * [0.6, 1, 0.75, 0.9, 1, 0.45, 0.8, 0.55][which]);
  }
  shard.computeVertexNormals();
  const pieces = crowd(scene, shard, metal(0xffffff, { roughness: 0.6 }), PIECES, { tint: steel });
  pieces.frustumCulled = false;

  // Whatever burns lights the land, the planes and the smoke around it: one light, for the biggest fire of the moment.
  const lamp = new PointLight(new Color(1, 0.36, 0.09), 0, 900, 1.2);
  scene.add(lamp);
  function shine(blaze) {
    let power = 0;
    at.set(0, 0, 0);
    if (blaze) {
      for (const one of puffs) {
        if (!one.shines || hypot(one.x - blaze.x, one.y - blaze.y, one.z - blaze.z) > 60) continue;
        power += one.shines;
        at.x += one.x * one.shines;
        at.y += one.y * one.shines;
        at.z += one.z * one.shines;
      }
      lamp.position.copy(at.divideScalar(power));
      lamp.position.y = max(at.y, blaze.floor + 6);
    }
    lamp.intensity = 4.5 * power ** 0.65 * (calm ? 1 : 0.85 + 0.15 * random()); // a fire is never still
    const { fireAt, glow } = clouds.mesh.material.uniforms;
    fireAt.value.copy(lamp.position);
    glow.value.copy(lamp.color).multiplyScalar(0.11 * lamp.intensity);
  }

  // The camera that draws, for what hides what: known from the picture before, close enough. So the clouds are always drawn, even without any.
  const eye = { at: new Vector3(), way: new Vector3(0, 0, -1) };
  clouds.mesh.onBeforeRender = (_, __, seer) => {
    const { light, bright, shade } = clouds.mesh.material.uniforms;
    light.value.copy(air.way).transformDirection(seer.matrixWorldInverse);
    bright.value.copy(sun.color).multiplyScalar(0.4 * sun.intensity);
    shade.value.copy(sky.color).multiplyScalar(0.7 * sky.intensity);
    if (seer !== camera) return; // the reflection in the water
    eye.at.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(eye.way);
  };

  // One vapor trail per wing tip.
  const trails = [0, 1].flatMap((n) => [-1, 1].map((side) => ({ n, side, points: [], far: 0 })));
  const strip = new BufferGeometry();
  const corners = trails.length * (POINTS + 1) * 2;
  const row = (name, size) => {
    const values = new BufferAttribute(new Float32Array(corners * size), size).setUsage(DynamicDrawUsage);
    strip.setAttribute(name, values);
    return values;
  };
  const [stripAt, stripWay, stripLook] = [row('position', 3), row('way', 3), row('look', 4)];
  strip.setIndex(trails.flatMap((_, t) => Array.from({ length: POINTS }, (__, n) => {
    const a = (t * (POINTS + 1) + n) * 2;
    return [a, a + 1, a + 2, a + 2, a + 1, a + 3];
  }).flat()));
  const vapor = new Mesh(strip, ribbon(air));
  vapor.frustumCulled = false;
  vapor.renderOrder = 5;
  vapor.material.uniforms.tone.value.copy(pale).lerp(sun.color, 0.25);
  rings.mesh.material.uniforms.tone.value.copy(pale).lerp(color('--dusk'), 0.4).multiplyScalar(0.8);
  front.add(vapor);

  const gone = [false, false];
  let puffs = [];
  let streaks = [];
  let chunks = []; // the pieces of a plane
  let circles = [];
  let last = [null, null]; // where each plane was at the picture before
  let owed = [0, 0]; // meters of smoke still to lay
  let lifted = [0, 0]; // the same for the water behind it
  let misty = [0, 0]; // the share of a puff still to come above its wings
  let ground = () => NOWHERE;
  const lean = clouds.mesh.material.uniforms.lean.value;
  const spot = new Object3D();
  const [at, nose, roof, wing] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];

  // A point of a plane, from its own space to the world.
  function placeOn(plane, [x, y, z], out = at) {
    nose.fromArray(plane, FX);
    roof.fromArray(plane, UX);
    wing.crossVectors(nose, roof);
    return out.fromArray(plane, X).addScaledVector(wing, x).addScaledVector(roof, y).addScaledVector(nose, -z);
  }
  const gunOf = (n) => models[n]?.gun?.toArray() ?? [0, 0, -7.5];
  const jetsOf = (n) => models[n]?.jets?.map((jet) => jet.toArray()) ?? [[0, 0, 7.5]];
  const tipOf = (n, side) => models[n]?.tips?.[side < 0 ? 0 : 1].toArray() ?? [side * 5.4, 0, 3.5];

  // drag: how fast the air stops it. rise: meters per second it ends up climbing. heat: how much it glows at first, cools: in
  // which share of its life. stretch: seconds of its way it covers at once. on: the plane it stays with, and where on it.
  function puff(from, v, { life, size, grows, tone, thick = 0.6, heat = 0, cools = 0.3, drag = 2, rise = 1, heavy = 0, stretch = 0, floor = NOWHERE, on = null }) {
    if (puffs.length >= PUFFS) puffs.shift();
    puffs.push({ x: from.x, y: from.y, z: from.z, vx: v[0], vy: v[1], vz: v[2], age: 0, life, size, grows, tone, thick, heat, cools, drag, rise, heavy, stretch, floor, on, chance: random(), roll: random() * 6.3, spin: some(0.7), far: 0 });
  }
  function line(from, v, { life, value, wide = 0.12, long = 0.03, heavy = 9.8, drag = 0.6, shot = null }) {
    if (streaks.length >= STREAKS) streaks.shift();
    streaks.push({ x: from.x, y: from.y, z: from.z, vx: v[0], vy: v[1], vz: v[2], age: 0, life, value, wide, long, heavy, drag, shot, run: 0 });
  }
  const around = (reach) => { // anywhere in a ball
    const v = [some(1), some(1), some(1)];
    const far = hypot(...v) || 1;
    const push = reach * (0.35 + 0.65 * random());
    return v.map((one) => (one / far) * push);
  };

  function fire(game, n) {
    const plane = game.planes[n];
    const from = placeOn(plane, gunOf(n)).clone();
    const v = [0, 1, 2].map((k) => plane[FX + k] * BULLET + plane[VX + k] + some(4));
    let shot = { n, target: null };
    if (game.hit[n]) { // it ends on the other plane, where it will be by then
      const rival = game.planes[1 - n];
      const time = hypot(rival[X] - from.x, rival[Y] - from.y, rival[Z] - from.z) / BULLET;
      [from.x, from.y, from.z].forEach((one, k) => { v[k] = (rival[X + k] + rival[VX + k] * time - one) / time; });
      shot = { n, target: 1 - n, time };
    }
    line(from, v, { life: shot.time ?? REACH, value: shots[n], wide: 0.2, long: 0.034, heavy: 0, drag: 0, shot });
    if (calm) return;
    puff(from, [plane[VX], plane[VX + 1], plane[VX + 2]], { life: 0.07, size: 0.5, grows: 0.7, tone: TONES.gray, thick: 1, heat: 1.7, cools: 1, drag: 0, rise: 0 });
  }

  // A round on the metal: sparks, a crumb or two, a short puff.
  function strike(n, plane, back) {
    const from = placeOn(plane, [some(2.5), some(0.6), some(5)]).clone();
    const v = [plane[VX], plane[VX + 1], plane[VX + 2]];
    for (let k = 0; k < 16; k++) {
      const push = around(38);
      line(from, v.map((one, i) => one * 0.8 + push[i] - back[i] * 14), { life: 0.18 + 0.4 * random(), value: hot.clone().multiplyScalar(2 + 5 * random()), wide: 0.05 + 0.05 * random(), long: 0.02 });
    }
    if (!calm) puff(from, v, { life: 0.12, size: 1, grows: 1.8, tone: TONES.gray, thick: 0.9, heat: 1.15, cools: 1, drag: 0, rise: 0 });
    for (let k = 0; k < 4; k++) puff(from, v.map((one) => one * 0.75 + some(5)), { life: 0.5 + 0.5 * random(), size: 0.7, grows: 2.6, tone: TONES.gray, thick: 0.4, stretch: 0.02 });
    piece(from, v.map((one) => one * 0.8 + some(14)), [0.5, 0.05, 0.4], n, 2);
  }

  function piece(from, v, size, n, life, burns = 0) {
    if (chunks.length >= PIECES) chunks.shift();
    chunks.push({ x: from.x, y: from.y, z: from.z, vx: v[0], vy: v[1], vz: v[2], size, n, age: 0, life, burns, owed: 0, turn: [some(3), some(3), some(3)], spin: [some(7), some(7), some(4)] });
  }

  function fireball(from, v, power, floor = NOWHERE) {
    for (let k = 0; k < 34 * power; k++) { // the fire, that turns to black smoke
      const push = around(26 * power);
      const into = push[1] - push[0] * lean.x - push[2] * lean.y;
      if (floor > NOWHERE) push[1] += (into < 0 ? -2 * into : 0) + 4 * power; // the land sends it back
      const big = random();
      puff(from, v.map((one, i) => one + push[i]), { life: 2.6 + 2.6 * random(), size: 2.2 + 2.2 * big, grows: (8 + 8 * big) * power ** 0.5, tone: TONES.soot, thick: 0.92, heat: 0.75 + 0.5 * random(), cools: 0.16 + 0.2 * random(), drag: 2.4, rise: 5, floor });
    }
    if (!calm) puff(from, v, { life: 0.22, size: 9 * power, grows: 16 * power, tone: pale, thick: 0.95, heat: 1.6, cools: 1, drag: 2, rise: 0, floor }); // the flash
    for (let k = 0; k < 70 * power; k++) {
      const push = around(95 * power);
      line(from, v.map((one, i) => one + push[i]), { life: 0.5 + 1.3 * random(), value: hot.clone().multiplyScalar(2 + 6 * random()), wide: 0.1 + 0.1 * random(), long: 0.045, drag: 0.9 });
    }
  }

  // Shot down in the air: the fire goes on along the way of the plane, and what is left falls, burning.
  function explode(n, plane) {
    const from = at.fromArray(plane, X).clone();
    const v = [plane[VX], plane[VX + 1], plane[VX + 2]];
    fireball(from, v.map((one) => one * 0.55), 1);
    const parts = [[1.1, 0.7, 3.4, 1], [3.4, 0.16, 2.4, 1], [3, 0.16, 2.2, 0.8], [1.9, 0.12, 1.5, 0.7], [0.14, 1.9, 1.7, 0.6]]; // body, wings, tail, fin
    for (const [x, y, z, burns] of parts) piece(from, v.map((one) => one * (0.75 + 0.2 * random()) + some(15)), [x, y, z], n, 14, burns);
    for (let k = 0; k < 14; k++) piece(from, v.map((one) => one * 0.6 + some(38)), [0.3 + random(), 0.1, 0.3 + 1.2 * random()], n, 6);
  }

  function splash(from, power) {
    const floor = from.y;
    circles.push({ x: from.x, y: floor + 0.4, z: from.z, age: 0, life: 5 * power ** 0.5, size: 6 * power, grows: 58 * power, chance: random() });
    if (circles.length > RINGS) circles.shift();
    const jets = Array.from({ length: 13 }, (_, n) => ({ turn: (n + random()) * 0.483, out: 9 + 12 * random(), up: 14 + 26 * random() }));
    for (let k = 0; k < 150 * power; k++) { // jets that open like a crown, a column in the middle, and the mist they leave
      const column = k % 3 === 0;
      const jet = column ? { turn: random() * 6.3, out: 5 * random() ** 2, up: 40 + 26 * random() } : jets[k % jets.length];
      const share = 0.25 + 0.75 * random();
      const [turn, out] = [jet.turn + some(0.1), jet.out * (0.5 + 0.5 * share) * power];
      const small = random() ** 2;
      puff({ x: from.x + Math.cos(turn) * out * 0.3, y: floor, z: from.z + Math.sin(turn) * out * 0.3 }, [Math.cos(turn) * out, jet.up * share * power ** 0.6, Math.sin(turn) * out],
        { life: 1.3 + 2.2 * random(), size: (0.5 + 0.9 * small) * power, grows: (1.6 + 5 * small) * power, tone: TONES.spray, thick: 0.85 - 0.4 * small, drag: 0.35 + small, rise: 0, heavy: 17, stretch: 0.16, floor });
    }
  }

  function dust(from, power, floor) { // it runs along the slope
    for (let k = 0; k < 60 * power; k++) {
      const turn = random() * 2 * PI;
      const out = (20 + 38 * random()) * power;
      puff({ x: from.x, y: floor + 1, z: from.z }, [Math.cos(turn) * out, (3 + 12 * random()) * power + (Math.cos(turn) * lean.x + Math.sin(turn) * lean.y) * out, Math.sin(turn) * out], { life: 3 + 3 * random(), size: 2.5 * power, grows: (9 + 7 * random()) * power, tone: TONES.dust, thick: 0.6, drag: 1.7, rise: 1.2, stretch: 0.05, floor });
    }
  }

  // Into the land or the water. fires: a place that goes on burning.
  let fires = [];
  function crash(n, plane) {
    const from = at.fromArray(plane, X).clone();
    const v = [plane[VX], plane[VX + 1], plane[VX + 2]];
    for (let n = 0; n < 60 && from.y > ground(from.x, from.z); n++) { // the land that is seen may be a little farther on its way
      from.x += v[0] * 0.01;
      from.y += Math.min(v[1], -30) * 0.01;
      from.z += v[2] * 0.01;
    }
    const floor = ground(from.x, from.z);
    from.y = floor + 1;
    const wide = 12;
    if (floor >= 2) lean.set(ground(from.x + wide, from.z) - ground(from.x - wide, from.z), ground(from.x, from.z + wide) - ground(from.x, from.z - wide)).divideScalar(2 * wide);
    if (floor < 2) {
      splash(from, 1);
      fireball(from, v.map((one, i) => (i === 1 ? 6 : one * 0.25)), 0.4, floor);
    } else {
      dust(from, 1, floor);
      fireball(from, v.map((one, i) => (i === 1 ? 10 : one * 0.22)), 1, floor);
      fires.push({ from, left: 9, owed: 0, floor });
    }
    for (let k = 0; k < 16; k++) piece(from, v.map((one, i) => (i === 1 ? 14 + 30 * random() : one * 0.4 * random() + some(26))), [0.4 + 1.4 * random(), 0.15, 0.4 + 1.8 * random()], n, 7, k < 4 && floor >= 2 ? 0.4 : 0);
  }

  // What a round or a piece does where it falls.
  function touch(one, floor) {
    const from = { x: one.x, y: floor, z: one.z };
    const wet = floor < 2;
    if (wet && !one.shot && one.size?.[2] > 1) return splash(from, 0.35);
    for (let k = 0; k < 7; k++) puff(from, [some(4), wet ? 10 + 16 * random() : 4 + 9 * random(), some(4)], { life: 0.7 + 0.7 * random(), size: 0.7, grows: 3, tone: wet ? TONES.spray : TONES.dust, thick: 0.6, heavy: wet ? 14 : 5, drag: 1.2, rise: 0, stretch: 0.07, floor });
  }

  function step(game, high = (x, z) => game.ground(x, z)) {
    ground = high;
    for (const n of [0, 1]) if (game.fired[n]) fire(game, n);
    if (!game.over) return;
    for (const n of [0, 1]) {
      const plane = game.planes[n];
      const low = plane[Y] < game.ground(plane[X], plane[Z]) + 3.01;
      if (gone[n] || !(low || plane[HEALTH] <= 0)) continue;
      gone[n] = true;
      if (low) crash(n, plane);
      else explode(n, plane);
    }
  }

  // The smoke of a damaged plane is laid by the meter, so that it holds together at any speed.
  function smoke(n, plane) {
    const hurt = 1 - plane[HEALTH] / HEALTH_FULL;
    const before = last[n];
    if (!before || gone[n] || hurt <= 0) return;
    const [dx, dy, dz] = [plane[X] - before[0], plane[Y] - before[1], plane[Z] - before[2]];
    const far = hypot(dx, dy, dz);
    if (far > 200) return;
    const apart = 3.6;
    const [x, y, z] = jetsOf(n)[0];
    const tail = placeOn(plane, [x, y, z - 1.5]).clone();
    owed[n] += far;
    for (; owed[n] >= apart; owed[n] -= apart) {
      const share = owed[n] / (far || 1); // laid between the two pictures
      const from = { x: tail.x - dx * share + some(0.4), y: tail.y - dy * share + some(0.4), z: tail.z - dz * share + some(0.4) };
      const bad = hurt >= 0.5;
      const burns = hurt >= 0.74 && random() < 0.7;
      puff(from, [plane[VX] * 0.12 + some(2), plane[VX + 1] * 0.12 + some(2), plane[VX + 2] * 0.12 + some(2)], {
        life: (1.2 + 3 * hurt) * (0.8 + 0.4 * random()), size: (1 + 0.7 * hurt) * (0.7 + 0.6 * random()), grows: (2.5 + 7 * hurt) * (0.6 + 0.8 * random()), tone: bad ? TONES.soot : TONES.gray, thick: 0.16 + 0.75 * hurt,
        heat: burns ? 0.7 + 0.4 * random() : 0, cools: 0.035, drag: 1.5, rise: 1.5, stretch: 0.3,
      });
    }
  }

  // Close to a lake, the air that a plane pushes away lifts the water behind it.
  function wake(n, plane) {
    const before = last[n];
    const high = plane[Y];
    if (!before || gone[n] || high > LOW || ground(plane[X], plane[Z]) > 0) return;
    const [dx, dz] = [plane[X] - before[0], plane[Z] - before[2]];
    const far = hypot(dx, dz);
    if (far > 200) return;
    const strong = 1 - high / LOW;
    lifted[n] += far;
    for (; lifted[n] >= 2; lifted[n] -= 2) {
      const share = lifted[n] / far;
      for (const side of [-1, 1]) {
        const [ax, az] = [(-dz / far) * side, (dx / far) * side];
        const push = (5 + 9 * random()) * (0.5 + strong);
        puff({ x: plane[X] - dx * share + ax * 3 + some(1.6), y: 0, z: plane[Z] - dz * share + az * 3 + some(1.6) }, [ax * push + plane[VX] * 0.12, (3 + 9 * random()) * strong, az * push + plane[VX + 2] * 0.12],
          { life: 0.8 + 1.1 * random(), size: 0.6 + 0.8 * random(), grows: (2 + 4 * strong) * (0.4 + random()), tone: TONES.spray, thick: 0.05 + 0.2 * strong, drag: 1.1, rise: 0, heavy: 6, stretch: 0.22, floor: 0 });
      }
    }
  }

  // At the hardest of a turn, a cloud appears above the wings, and stays with them.
  function cap(n, plane, time) {
    const hard = min(1, (load(plane) - 6.5) / 2);
    if (hard <= 0 || gone[n]) return;
    misty[n] += time * 110;
    for (; misty[n] >= 1; misty[n]--) {
      const x = some(4.4);
      puff(plane, [0, 0, 0], { life: 0.2 + 0.15 * random(), size: 1.1, grows: 1.1, tone: TONES.spray, thick: 0.17 * hard, on: { n, x, y: 0.45, z: -1.2 + 0.75 * Math.abs(x) + random() } });
    }
  }

  function turnVapor(trail, plane, elapsed) {
    const { n, side, points } = trail;
    const time = elapsed / 1000;
    for (const point of points) point.age += time / LASTS;
    while (points.length && points[0].age >= 1) points.shift();
    const tip = placeOn(plane, tipOf(n, side));
    const newest = points.at(-1);
    const far = newest ? hypot(tip.x - newest.x, tip.y - newest.y, tip.z - newest.z) : APART;
    const thick = gone[n] ? 0 : min(1, max(0, (load(plane) - HARD) / 2.5));
    if (elapsed && !gone[n] && far >= APART && (thick > 0 || newest?.thick > 0)) {
      trail.far += far;
      if (points.length >= POINTS) points.shift();
      points.push({ x: tip.x, y: tip.y, z: tip.z, age: 0, thick, far: trail.far });
    }
    return { x: tip.x, y: tip.y, z: tip.z, age: 0, thick, far: trail.far + far };
  }

  function drawVapor(planes, elapsed) {
    let any = false;
    trails.forEach((trail, t) => {
      const end = turnVapor(trail, planes[trail.n], elapsed);
      const all = gone[trail.n] ? trail.points : [...trail.points, end]; // the last one stays on the wing
      any ||= trail.points.length > 0;
      for (let n = 0; n <= POINTS; n++) {
        const k = min(n, all.length - 1);
        const point = all[k] ?? end;
        const [a, b] = [all[max(0, k - 1)] ?? end, all[min(all.length - 1, k + 1)] ?? end];
        for (const side of [0, 1]) {
          const corner = (t * (POINTS + 1) + n) * 2 + side;
          stripAt.setXYZ(corner, point.x, point.y, point.z);
          stripWay.setXYZ(corner, b.x - a.x, b.y - a.y, b.z - a.z);
          stripLook.setXYZW(corner, side * 2 - 1, point.age, 0.3 * point.thick * (1 - point.age) ** 1.5, point.far);
        }
      }
    });
    vapor.visible = any;
    if (any) for (const values of [stripAt, stripWay, stripLook]) values.needsUpdate = true;
  }

  function drawClouds(time, planes) {
    const { at: here, way } = eye;
    const kept = [];
    let blaze = null;
    for (const one of puffs) {
      one.age += time / one.life;
      if (one.age >= 1) continue;
      const slow = exp(-one.drag * time);
      one.vx *= slow;
      one.vy = one.rise + (one.vy - one.rise) * slow - one.heavy * time;
      one.vz *= slow;
      one.x += one.vx * time;
      one.y += one.vy * time;
      one.z += one.vz * time;
      if (one.on && gone[one.on.n]) continue;
      if (one.on) { // it goes back along the wing
        const { n, x, y, z } = one.on;
        const spot = placeOn(planes[n], [x, y, z + 3.5 * one.age]);
        [one.x, one.y, one.z] = [spot.x, spot.y, spot.z];
      }
      if (one.floor > 2) { // on the land, which climbs or goes down on its way
        one.floor = ground(one.x, one.z);
        if (!one.heavy) one.y = max(one.y, one.floor + 0.3 * one.size);
      }
      if (one.y < one.floor - one.size) continue; // back in the water
      one.far = (one.x - here.x) * way.x + (one.y - here.y) * way.y + (one.z - here.z) * way.z;
      one.wide = one.size + one.grows * one.age ** 0.6;
      one.hot = one.heat * max(0, 1 - one.age / one.cools) ** 0.8;
      one.shines = one.hot * one.wide ** 2;
      if (one.shines > (blaze?.shines ?? 0)) blaze = one;
      kept.push(one);
    }
    puffs = kept;
    shine(blaze);
    const { place, look, tint, flow } = clouds.values;
    let drawn = 0;
    for (const one of puffs.filter(({ far, size, grows }) => far > 5 - size - grows).sort((a, b) => b.far - a.far)) {
      const { age, tone, stretch } = one;
      place.setXYZW(drawn, one.x, one.y, one.z, one.wide);
      look.setXYZW(drawn, age, one.chance, one.thick * min(1, age * 14 + 0.45) * (1 - age) ** 1.4, one.roll + one.spin * age);
      tint.setXYZW(drawn, tone.r, tone.g, tone.b, one.hot);
      const long = stretch * max(0, 1 - age * 2);
      flow.setXYZW(drawn, one.vx * long, one.vy * long, one.vz * long, one.floor);
      drawn++;
    }
    clouds.show(drawn);
  }

  function drawLines(time, planes) {
    const { head, tail, value } = lines.values;
    streaks = streaks.filter((one) => {
      one.age += time;
      const { shot } = one;
      if (one.age >= one.life) {
        if (shot?.target != null && !gone[shot.target]) strike(shot.target, planes[shot.target], [one.vx, one.vy, one.vz].map((part) => part / BULLET));
        return false;
      }
      const slow = exp(-one.drag * time);
      one.vx *= slow;
      one.vy = one.vy * slow - one.heavy * time;
      one.vz *= slow;
      one.x += one.vx * time;
      one.y += one.vy * time;
      one.z += one.vz * time;
      if (!shot || shot.target != null) return true;
      const floor = ground(one.x, one.z);
      if (one.y > floor) return true;
      touch(one, floor);
      return false;
    });
    streaks.forEach((one, n) => {
      const long = min(one.long, one.age);
      const left = one.shot ? min(1, (one.life - one.age) * 6 + (one.shot.target != null ? 1 : 0)) : (1 - one.age / one.life) ** 0.7;
      head.setXYZW(n, one.x, one.y, one.z, one.wide);
      tail.setXYZ(n, one.x - one.vx * long, one.y - one.vy * long, one.z - one.vz * long);
      value.setXYZ(n, one.value.r * left, one.value.g * left, one.value.b * left);
    });
    lines.show(streaks.length);
  }

  function drawPieces(time) {
    chunks = chunks.filter((one) => {
      one.age += time;
      const slow = exp(-0.35 * time);
      one.vx *= slow;
      one.vy = one.vy * slow - 9.8 * time;
      one.vz *= slow;
      one.x += one.vx * time;
      one.y += one.vy * time;
      one.z += one.vz * time;
      const floor = ground(one.x, one.z);
      if (one.y < floor) {
        touch(one, floor);
        return false;
      }
      if (one.burns) {
        one.owed += hypot(one.vx, one.vy, one.vz) * time;
        for (const apart = 1 + 2.5 * one.burns; one.owed > apart; one.owed -= apart) {
          const share = one.owed / hypot(one.vx, one.vy, one.vz);
          puff({ x: one.x - one.vx * share, y: one.y - one.vy * share, z: one.z - one.vz * share }, [one.vx * 0.15 + some(1.5), one.vy * 0.15 + some(1.5), one.vz * 0.15 + some(1.5)],
            { life: 1.6 + 1.6 * random(), size: 0.9 * one.burns + 0.3, grows: 5 * one.burns, tone: TONES.soot, thick: 0.75, heat: 0.7 + 0.4 * random(), cools: 0.13, drag: 1.5, rise: 2, stretch: 0.1 });
        }
      }
      return one.age < one.life;
    });
    for (let n = 0; n < PIECES; n++) {
      const one = chunks[n];
      if (one) {
        spot.position.set(one.x, one.y, one.z);
        spot.rotation.set(...one.turn.map((turn, k) => turn + one.spin[k] * one.age));
        spot.scale.fromArray(one.size);
        pieces.setColorAt(n, skins[one.n]);
      } else spot.scale.setScalar(0);
      spot.updateMatrix();
      pieces.setMatrixAt(n, spot.matrix);
    }
    pieces.visible = chunks.length > 0;
    pieces.instanceMatrix.needsUpdate = pieces.instanceColor.needsUpdate = true;
  }

  function drawRings(time) {
    circles = circles.filter((one) => (one.age += time / one.life) < 1);
    circles.forEach(({ x, y, z, size, grows, age, chance }, n) => {
      rings.values.place.setXYZW(n, x, y, z, size + grows * age ** 0.5);
      rings.values.look.setXY(n, age, chance);
    });
    rings.show(circles.length);
  }

  function burn(time) {
    fires = fires.filter((one) => {
      one.left -= time;
      one.owed += time * 16;
      for (; one.owed >= 1; one.owed--) {
        const small = random() < 0.4;
        puff({ x: one.from.x + some(4), y: one.floor + 1.5, z: one.from.z + some(4) }, [some(2), 6 + 5 * random(), some(2)],
          { life: small ? 1 : 4 + 3 * random(), size: 2, grows: small ? 3 : 14, tone: TONES.soot, thick: 0.8, heat: small ? 1 : 0.7, cools: small ? 0.9 : 0.12, drag: 0.5, rise: 9, floor: one.floor });
      }
      return one.left > 0;
    });
  }

  function update(elapsed, planes) {
    const time = min(elapsed, 100) / 1000;
    if (time) {
      planes.forEach((plane, n) => {
        smoke(n, plane);
        wake(n, plane);
        cap(n, plane, time);
        last[n] = [plane[X], plane[Y], plane[Z]];
      });
      burn(time);
    }
    drawLines(time, planes);
    drawPieces(time);
    drawClouds(time, planes);
    drawRings(time);
    drawVapor(planes, elapsed);
  }

  function clear() {
    puffs = [];
    streaks = [];
    chunks = [];
    circles = [];
    fires = [];
    lifted = [0, 0];
    last = [null, null];
    owed = [0, 0];
    lean.set(0, 0);
    gone.fill(false);
    for (const trail of trails) Object.assign(trail, { points: [], far: 0 });
  }

  return { step, update, clear, gone };
}
