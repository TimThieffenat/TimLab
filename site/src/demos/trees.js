// Trees, bushes, grass and lawns, the same in every game.
//   const woods = new InstancedMesh(pine(), foliage(0.05), count);   setColorAt() gives the green of each tree
//   const grass = new InstancedMesh(tuft(), blades(0.25), count);
//   breeze.value = seconds;                                          once per frame, moves everything in the wind
import {
  BufferGeometry, Color, ConeGeometry, CustomBlending, CylinderGeometry, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, OneFactor, PlaneGeometry, Quaternion, RepeatWrapping, ShaderChunk, Vector3, ZeroFactor,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BUMP, color, drawnTexture, driftTexture, haloTexture, paint } from './scene.js';
import { plant } from './parts.js';

const gray = (value) => new Color(value, value, value);
const between = (low, high) => low + Math.random() * (high - low);

// Bends whatever is drawn with this material in the wind, more at the top. Leaves let light through: both of their sides
// are lit the same.
export const breeze = { value: 0 };
function inTheWind(material, strength) {
  const light = material.map ? '0.95, 0.9, 1.25' : '0.3, 0.28, 0.4'; // grass has bright tips already
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.uniforms.drift = { value: driftTexture() };
    shader.vertexShader = `uniform float breeze;\nuniform sampler2D drift;\nvarying float leafy;\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 root = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
      float gust = texture2D(drift, root.xz * 0.021 - breeze * vec2(0.011, 0.006)).r; // the wind comes in waves
      transformed.xz += position.y * ${strength.toFixed(3)} * (0.4 + 2.4 * smoothstep(0.35, 0.68, gust)) * vec2(sin(breeze * 1.6 + root.x * 0.9 + root.z * 0.6), sin(breeze * 1.1 + root.z));
      leafy = texture2D(drift, position.xy * 0.7 + position.zx * 0.4 + root.xz * 0.13).r;`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nif (uv.x > 1.0) vColor.rgb = color.rgb;')}`; // wood is not tinted green
    shader.fragmentShader = `varying float leafy;\n${shader.fragmentShader}`.replace('#include <normal_fragment_begin>',
      ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      // What the sun lights from behind glows, yellower than what it lights in front, most of all when we look toward the sun.
      .replace('#include <lights_lambert_pars_fragment>', ShaderChunk.lights_lambert_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', `
        float behind = saturate(0.3 - 0.7 * dot(geometryNormal, directLight.direction));
        #ifdef USE_MAP
          if (vMapUv.x > 1.0) behind = 0.0; // wood
        #endif
        float ahead = saturate(-dot(geometryViewDir, directLight.direction));
        vec3 irradiance = (dotNL + behind * vec3(1.1, 1.0, 0.35) * (0.45 + 2.2 * ahead * ahead * ahead * ahead)) * directLight.color;`))
      // Far away the picture is blurred, and thin needles would vanish.
      .replace('#include <alphatest_fragment>', `#ifdef USE_MAP
        vec2 dots = fwidth(vMapUv) * 1024.0;
        diffuseColor.a *= 1.0 + 0.45 * max(0.0, log2(max(dots.x, dots.y)));
      #endif
      #include <alphatest_fragment>`)
      // Clumps of leaves are never of the same green.
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(0.78, 0.8, 0.88), vec3(1.75, 1.62, 1.3), smoothstep(0.32, 0.68, leafy));')
      // The sky behind draws a pale edge on top of the leaves.
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * vec3(${light}) * pow(max(0.0, dot(normal, vec3(-0.25, 0.8, -0.54))), 3.0);
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `wind ${strength} ${light}`;
  return material;
}

// One picture for all: a spray of leaves on the top left, a branch of needles on the top right, bark on the bottom left,
// and plain white on the bottom right.
let picture;
const LEAVES = [0, 0.5];
const NEEDLES = [0.5, 0.5];
const PLAIN = [0.75, 0.25];
const BARK = [1.02, 0.02, 0.44]; // one picture further: how the shader knows wood from leaves
function sprays() {
  if (picture) return picture;
  picture = drawnTexture(1024, (ctx) => {
    ctx.scale(2, 2); // drawn as if it were 512 wide
    // Hardly visible, but it keeps the edges of the leaves from turning black.
    ctx.fillStyle = 'rgb(255 255 255 / 0.02)';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 262, 512, 250);
    const tone = (low, high) => `hsl(0 0% ${between(low, high)}%)`;
    ctx.lineCap = 'round';
    // Small leaves that turn away from the middle. The ones below are darker.
    for (let n = 0; n < 250; n++) {
      const [turn, far] = [Math.random() * 7, (98 + 14 * Math.sin(n * 7.3)) * Math.random() ** 0.55];
      ctx.save();
      ctx.translate(128 + far * Math.cos(turn), 128 + far * Math.sin(turn));
      ctx.rotate(turn + between(-1.7, 1.7));
      const light = 38 + (n / 250) * 45;
      const long = between(8, 13);
      for (const side of [-1, 1]) { // each half of a leaf catches the light in its own way
        ctx.fillStyle = tone(light + side * 7, light + 17 + side * 7);
        ctx.beginPath();
        ctx.moveTo(-long, 0);
        ctx.quadraticCurveTo(0, side * long * 0.75, long, 0);
        ctx.fill();
      }
      ctx.restore();
    }
    // The branch starts at the bottom. Twigs leave it on both sides, each with its needles.
    ctx.strokeStyle = tone(30, 35);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(384, 254);
    ctx.lineTo(384, 40);
    ctx.stroke();
    for (let share = 0; share < 1; share += 0.088) {
      for (const side of [-1, 1]) {
        const long = (96 * (1 - share) ** 0.7 + 12) * between(0.65, 1.1);
        const turn = -Math.PI / 2 + side * between(0.8, 1.05) * (1 - 0.35 * share); // the way the twig goes
        const [ahead, across] = [Math.cos(turn), Math.sin(turn)];
        for (let at = 0; at < long; at += 2.6) {
          const [x, y] = [384 + ahead * at, 250 - share * 222 + across * at];
          ctx.lineWidth = 1.9;
          ctx.strokeStyle = tone(42 + (40 * at) / long, 62 + (38 * at) / long);
          for (const way of [-1, 1]) {
            const needle = turn + way * between(0.45, 0.85);
            const reach = between(8, 12) * (1 - (0.4 * at) / long);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + reach * Math.cos(needle), y + reach * Math.sin(needle));
            ctx.stroke();
          }
        }
      }
    }
    // Bark: long plates between dark cracks.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 264, 240, 248);
    ctx.clip();
    ctx.fillStyle = tone(60, 60);
    ctx.fillRect(0, 264, 240, 248);
    for (let n = 0; n < 420; n++) {
      const [x, y, long] = [Math.random() * 240, between(250, 512), between(14, 60)];
      ctx.strokeStyle = n % 3 ? tone(18, 45) : tone(75, 100);
      ctx.lineWidth = between(1, 4.5);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + between(-7, 7), y + long / 2, x + between(-4, 4), y + long);
      ctx.stroke();
    }
    ctx.restore();
  });
  picture.wrapS = RepeatWrapping;
  return picture;
}

// The green of a tree or of some grass, never twice the same: dark goes from 0 to 0.7.
export const leaf = (dark) => color('--green').lerp(color('--night'), dark + Math.random() * 0.3).lerp(color('--sky'), Math.random() * 0.12);
// Leaves shine on nothing: this material is quicker to draw than paint(). It misses the light of the reflections, hence
// a white above white.
const PALE = new Color(1.35, 1.25, 1.2);
const SOFT = { alphaToCoverage: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor }; // smooth edges, and a picture that stays opaque
export const foliage = (wind) => inTheWind(new MeshLambertMaterial({ ...SOFT, color: PALE, map: sprays(), alphaTest: 0.45, side: DoubleSide, vertexColors: true }), wind);
export const blades = (wind) => inTheWind(new MeshLambertMaterial({ color: PALE, side: DoubleSide, vertexColors: true }), wind);

// A solid of one shade at the bottom and another at the top, with nothing cut out of it.
function plain(geometry, dark, light) {
  const solid = geometry.index ? geometry.toNonIndexed() : geometry;
  solid.computeBoundingBox();
  const { min, max } = solid.boundingBox;
  const spots = solid.getAttribute('position');
  const colors = [];
  for (let n = 0; n < spots.count; n++) {
    const shade = dark.clone().lerp(light, (spots.getY(n) - min.y) / (max.y - min.y));
    colors.push(shade.r, shade.g, shade.b);
  }
  solid.setAttribute('uv', new Float32BufferAttribute(Array.from({ length: spots.count }, () => PLAIN).flat(), 2));
  return solid.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

// A piece of wood from one point to another, wider at its foot when it stands on the ground.
function wood(from, to, wide, thin, sides = 7) {
  const way = new Vector3().subVectors(to, from);
  const long = way.length();
  const geometry = new CylinderGeometry(thin, wide, long, sides, 3, true).toNonIndexed();
  const [spots, cut, colors] = [geometry.getAttribute('position'), geometry.getAttribute('uv'), []];
  for (let n = 0; n < spots.count; n++) {
    const up = spots.getY(n) / long + 0.5;
    if (from.y === 0 && up < 0.05) { // roots
      const turn = Math.atan2(spots.getZ(n), spots.getX(n));
      const flare = 1.35 + 0.35 * Math.cos(turn * 3);
      spots.setX(n, spots.getX(n) * flare);
      spots.setZ(n, spots.getZ(n) * flare);
    }
    cut.setXY(n, BARK[0] + BARK[2] * cut.getX(n), BARK[1] + BARK[2] * cut.getY(n));
    const shade = 0.55 + 0.75 * Math.sin(Math.PI * Math.min(1, up + 0.12)); // darker on the ground and under the leaves
    colors.push(0.21 * shade, 0.135 * shade, 0.082 * shade);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.normalize()));
  return geometry.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
}

// Cards with a picture of leaves, lit as if they were the round thing they cover. sag bends one down in its middle.
function cards(list) {
  const [positions, normals, uvs, colors] = [[], [], [], []];
  for (const { middle, right, up, normal, from, shades, sag = 0 } of list) {
    const steps = sag ? [[-1, 0], [0, 1]] : [[-1, 1]];
    for (const [low, high] of steps) {
      for (const [a, b] of [[-1, low], [1, low], [1, high], [-1, low], [1, high], [-1, high]]) {
        const spot = middle.clone().addScaledVector(right, a).addScaledVector(up, b);
        positions.push(spot.x, spot.y + sag * (1 - b * b), spot.z);
        normals.push(...normal);
        uvs.push(from[0] + 0.25 * (a + 1), from[1] + 0.25 * (b + 1));
        const shade = shades[0] + ((shades[1] - shades[0]) * (b + 1)) / 2;
        colors.push(shade * (0.94 + 0.12 * shade), shade, shade * (1.08 - 0.16 * shade)); // warmer in the light, colder in the shade
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

// Balls of leaves, given as [radius, x, y, z].
function crown(balls, count) {
  const low = Math.min(...balls.map(([radius, , y]) => y - radius));
  const high = Math.max(...balls.map(([radius, , y]) => y + radius));
  const heart = new Vector3(0, low + 0.4 * (high - low), 0);
  const list = balls.flatMap(([radius, x, y, z]) => Array.from({ length: count }, (_, n) => {
    // Spread evenly over the ball.
    const up = 1 - (2 * n + 1) / count;
    const out = new Vector3(Math.sqrt(1 - up * up) * Math.cos(n * 2.4), up, Math.sqrt(1 - up * up) * Math.sin(n * 2.4));
    const middle = new Vector3(x, y, z).addScaledVector(out, radius * between(0.6, 0.95));
    const facing = out.clone().add(new Vector3(between(-0.6, 0.6), between(-0.6, 0.6), between(-0.6, 0.6))).normalize();
    const right = new Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).cross(facing).normalize();
    const size = radius * between(0.6, 0.85);
    // Between two balls, or under one, little light comes in.
    const buried = Math.min(...balls.map(([r, bx, by, bz]) => middle.distanceTo(new Vector3(bx, by, bz)) / r));
    const shade = (0.3 + 0.95 * ((middle.y - low) / (high - low))) * (0.45 + 0.6 * Math.min(1, buried)) * (0.85 + 0.3 * out.y) + between(-0.07, 0.07);
    const normal = middle.clone().sub(heart).normalize().lerp(out, 0.6).normalize();
    return { middle, right: right.clone().multiplyScalar(size), up: facing.clone().cross(right).multiplyScalar(size), normal, from: LEAVES, shades: [shade, shade] };
  }));
  return mergeGeometries([
    ...balls.map(([radius, x, y, z]) => plain(new IcosahedronGeometry(radius * 0.72, 0).translate(x, y, z), gray(0.1), gray(0.38))),
    cards(list),
  ]);
}

// Trees are about 0.6 tall and stand on y = 0.
export function oak() {
  const fork = new Vector3(0.012, 0.2, 0.006);
  const balls = [[0.13, 0, 0.42, 0], [0.105, 0.14, 0.33, 0.05], [0.11, -0.135, 0.34, -0.05], [0.095, -0.05, 0.31, 0.13], [0.095, 0.06, 0.32, -0.13], [0.09, 0.07, 0.5, 0.03], [0.075, -0.07, 0.49, 0.02], [0.065, 0.2, 0.4, -0.02]];
  return mergeGeometries([
    wood(new Vector3(), fork, 0.027, 0.019, 8),
    ...balls.slice(0, 5).map(([, x, y, z]) => wood(fork, new Vector3(x * 0.8, y, z * 0.8), 0.014, 0.006, 5)),
    crown(balls, 15),
  ]);
}
export const bush = () => crown([[0.12, 0, 0.1, 0], [0.09, 0.13, 0.07, 0.04], [0.1, -0.12, 0.08, 0.05], [0.08, 0.03, 0.07, 0.12]], 13);

export function pine() {
  const list = [];
  const floors = 15;
  for (let floor = 0; floor < floors; floor++) {
    const share = floor / (floors - 1);
    const count = Math.round(8 - 3 * share);
    const long = 0.215 * (1 - share) ** 0.9 + 0.05;
    for (let n = 0; n < count; n++) {
      const turn = ((n + between(-0.25, 0.25)) / count) * 2 * Math.PI + floor * 1.3;
      const drop = share === 1 ? -2.5 : 0.5 - 0.8 * share + between(-0.1, 0.1); // the lowest branches hang, the highest ones rise
      const reach = (long * between(0.78, 1.15)) / 2;
      const across = new Vector3(Math.sin(turn), 0, -Math.cos(turn));
      const foot = 0.13 + 0.45 * share + between(-0.012, 0.012);
      // Two cards for each branch: one lies flat, the other hangs under it.
      for (const [fall, right, wide, sag] of [[drop, across, 0.85, 0.16 * reach], [drop + 0.3, across.clone().multiplyScalar(0.45).setY(0.85), 0.6, 0]]) {
        const out = new Vector3(Math.cos(turn), -fall, Math.sin(turn)).normalize();
        const light = between(0.85, 1.15) * (0.6 + 0.5 * share);
        list.push({
          middle: new Vector3(0, foot, 0).addScaledVector(out, reach),
          right: right.clone().multiplyScalar(reach * wide),
          up: out.clone().multiplyScalar(reach),
          normal: new Vector3(Math.cos(turn) * 0.8, 0.6, Math.sin(turn) * 0.8),
          from: NEEDLES,
          shades: [0.16 * light, (sag ? 1.45 : 0.95) * light], // the light stops at the tips
          sag,
        });
      }
    }
  }
  return mergeGeometries([wood(new Vector3(), new Vector3(0, 0.56, 0), 0.021, 0.004), plain(new ConeGeometry(0.05, 0.42, 7).translate(0, 0.36, 0), gray(0.05), gray(0.3)), cards(list)]);
}

// Blades of grass that spread from one spot, 1 tall at most.
export function tuft(count = 9) {
  const [positions, normals, colors] = [[], [], []];
  for (let n = 0; n < count; n++) {
    const turn = ((n + Math.random()) / count) * 2 * Math.PI;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const height = between(0.35, 1);
    const lean = between(0.2, 0.85) * height;
    const wide = between(0.03, 0.05);
    const foot = between(0.02, 0.3);
    // How far the blade is from its foot, how high, and half its width there.
    const at = (far, y, half, side) => [cos * (foot + far) - sin * half * side, y, sin * (foot + far) + cos * half * side];
    const [a, b] = [at(0, 0, wide, -1), at(0, 0, wide, 1)];
    const [c, d] = [at(lean * 0.3, height * 0.65, wide * 0.8, -1), at(lean * 0.3, height * 0.65, wide * 0.8, 1)];
    const tip = at(lean, height, 0, 0);
    positions.push(...a, ...b, ...d, ...a, ...d, ...c, ...c, ...d, ...tip);
    const light = between(0.75, 1.2);
    for (const shade of [0.22, 0.22, 0.8, 0.22, 0.8, 0.8, 0.8, 0.8, 1.7]) {
      normals.push(cos * 0.45, 0.85, sin * 0.45);
      colors.push(shade * light * (0.9 + 0.2 * shade), shade * light, shade * light);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

// The ground is darker at the foot of the trees, given as [x, z, size], and away from the moon
// where nothing casts a real shadow.
export function feet(spots, shadows = true) {
  const parts = [[0, 0.75, 0.75], [0.3, 1.25, 0.6]].slice(0, shadows ? 2 : 1);
  const shades = new InstancedMesh(
    new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0x000000, map: haloTexture(), transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    spots.length * parts.length,
  );
  const place = new Object3D();
  spots.forEach(([x, z, size], n) => {
    parts.forEach(([far, long, wide], k) => {
      place.position.set(x + 0.77 * far * size, 0.006 * size, z + 0.64 * far * size);
      place.rotation.y = -0.69; // the light comes from the top left
      place.scale.set(long * size, 1, wide * size);
      place.updateMatrix();
      shades.setMatrixAt(parts.length * n + k, place.matrix);
    });
  });
  shades.frustumCulled = false;
  return shades;
}

// Smooth random heights between 0 and 1, for patches of anything.
export function patches(x, z) {
  const dice = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const [a, b] = [Math.floor(x), Math.floor(z)];
  const ease = (t) => t * t * (3 - 2 * t);
  const [u, v] = [ease(x - a), ease(z - b)];
  return (dice(a, b) * (1 - u) + dice(a + 1, b) * u) * (1 - v) + (dice(a, b + 1) * (1 - u) + dice(a + 1, b + 1) * u) * v;
}

// Short grass seen from above: thousands of small blades over dark earth. The picture repeats.
let turf;
function shortGrass() {
  if (turf) return turf;
  turf = drawnTexture(512, (ctx) => {
    ctx.fillStyle = '#4a4a4a';
    ctx.fillRect(0, 0, 512, 512);
    for (let n = 0; n < 9000; n++) {
      const [x, y, turn, long] = [Math.random() * 512, Math.random() * 512, Math.random() * 7, between(5, 15)];
      const light = 60 + 195 * (n / 9000) * between(0.6, 1); // the last ones are on top
      ctx.strokeStyle = `rgb(${light} ${light} ${light})`;
      ctx.lineWidth = between(0.8, 2);
      for (const dx of x < 15 ? [0, 512] : x > 497 ? [0, -512] : [0]) for (const dy of y < 15 ? [0, 512] : y > 497 ? [0, -512] : [0]) {
        ctx.beginPath();
        ctx.moveTo(x + dx, y + dy);
        ctx.lineTo(x + dx + long * Math.cos(turn), y + dy + long * Math.sin(turn));
        ctx.stroke();
      }
    }
  });
  turf.wrapS = turf.wrapT = RepeatWrapping;
  return turf;
}

// GLSL: small mounds, from a noise at three sizes. Bare earth where it is low.
const MOUND = `float broad = texture2D(drift, soil).r;
        float middle = texture2D(drift, soil.yx * 3.0 + 0.3).r;
        float small = texture2D(drift, soil * 11.0).r;
        float mound = 0.5 * broad + 0.3 * middle + 0.2 * small;`;

// A ground of drier and greener patches. size is the width of a patch; repeat brings the same patches back along x.
export function lawn(width, depth, size, repeat = Infinity) {
  const steps = (length) => Math.min(120, Math.ceil((length / size) * 3));
  const ground = new Mesh(
    new PlaneGeometry(width, depth, steps(width), steps(depth)).rotateX(-Math.PI / 2),
    paint(0xffffff, { roughness: 1, map: shortGrass().clone(), vertexColors: true, envMapIntensity: 0.4 }),
  );
  ground.material.map.repeat.set(width / 1.6, depth / 1.6);
  // A noise at three sizes: bare earth where it is low, lighter grass where it is high, and small mounds.
  const across = repeat === Infinity ? 1 / (size * 5) : Math.max(1, Math.round(repeat / (size * 5))) / repeat;
  ground.material.onBeforeCompile = (shader) => {
    shader.uniforms.drift = { value: driftTexture() };
    shader.vertexShader = `varying vec2 soil;\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nsoil = position.xz * ${across.toFixed(5)};`)}`;
    shader.fragmentShader = `uniform sampler2D drift;\nvarying vec2 soil;\n${shader.fragmentShader
      .replace('void main() {', `${BUMP}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${MOUND}
        float bare = smoothstep(0.45, 0.35, mound);
        diffuseColor.rgb *= 0.7 + 1.0 * mound + 0.5 * (small - 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.4)) * vec3(1.15, 0.95, 0.78), 0.55 * bare);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = bumped(normal, ${(0.14 / across / 12).toFixed(4)} * (middle * 0.6 + small * 0.4));`)}`;
  };
  ground.material.customProgramCacheKey = () => `lawn ${across}`;
  const [dry, lush] = [0.2, 0.75].map((share) => color('--night').lerp(color('--green'), share));
  const shadeAt = (x_, z) => {
    const x = repeat === Infinity ? x_ : Math.abs((((x_ % repeat) + repeat) % repeat) - repeat / 2) * 2;
    const [a, b] = [x / size, z / size];
    return dry.clone().lerp(lush, 0.65 * patches(a, b) + 0.35 * patches(a * 3 + 40, b * 3));
  };
  const spots = ground.geometry.getAttribute('position');
  const colors = [];
  for (let n = 0; n < spots.count; n++) {
    const shade = shadeAt(spots.getX(n), spots.getZ(n));
    colors.push(shade.r, shade.g, shade.b);
  }
  ground.geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  ground.receiveShadow = true;
  ground.userData = { across, shadeAt, repeat };
  return ground;
}

// Real blades on a lawn, where it is seen from close by: from its left to its right, and between two z of its own.
// tall: in tiles. They are the color of the ground at their foot, and leave the bare earth alone.
export function sward(ground, from, to, { left = -ground.geometry.parameters.width / 2, right = -left, tall = 0.16 } = {}) {
  const { across, shadeAt, repeat } = ground.userData;
  const row = repeat === Infinity ? 1e9 : Math.round(repeat / (3 * tall)); // the same ones come back
  const gap = repeat === Infinity ? 3 * tall : repeat / row;
  const spots = [];
  for (let n = 0; left + n * gap < right; n++) for (let z = from; z < to; z += gap) {
    const [x, k] = [left + n * gap, n % row];
    const dice = (m) => { const v = Math.sin(k * 12.9898 + z * 78.233 + m * 37.7) * 43758.5453; return v - Math.floor(v); };
    const [a, b] = [x + gap * (dice(1) - 0.5), z + gap * (dice(2) - 0.5)];
    spots.push({ x: a, z: b, size: tall * (0.7 + 0.6 * dice(3)), turn: 7 * dice(4), shade: shadeAt(a, b) });
  }
  const material = blades(0.12);
  const { onBeforeCompile } = material;
  material.onBeforeCompile = (shader) => {
    onBeforeCompile(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec2 soil = instanceMatrix[3].xz * ${across.toFixed(5)};
      ${MOUND}
      transformed *= smoothstep(0.36, 0.47, mound);`);
  };
  material.customProgramCacheKey = () => `sward ${across}`;
  const mesh = plant(ground, thicket(), material, spots);
  mesh.receiveShadow = true;
  return mesh;
}

// Thin blades all over a disc 3.6 wide, one triangle each.
function thicket(count = 34) {
  const [positions, normals, colors] = [[], [], []];
  for (let n = 0; n < count; n++) {
    const [turn, far, lean, tall] = [n * 2.4, 1.8 * Math.sqrt((n + 0.5) / count), between(0, 7), between(0.45, 1)];
    const [x, z] = [far * Math.cos(turn), far * Math.sin(turn)];
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    positions.push(x - 0.05 * s, 0, z + 0.05 * c, x + 0.05 * s, 0, z - 0.05 * c, x + 0.45 * tall * c, tall, z + 0.45 * tall * s);
    const light = between(0.8, 1.25);
    for (const shade of [0.35, 0.35, 1.7]) {
      normals.push(0.3 * c, 0.95, 0.3 * s);
      colors.push(shade * light, shade * light, 0.9 * shade * light);
    }
  }
  const geometry = new BufferGeometry();
  for (const [name, list] of Object.entries({ position: positions, normal: normals, color: colors })) geometry.setAttribute(name, new Float32BufferAttribute(list, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array(6 * count), 2));
  return geometry;
}
