// Trees, bushes, grass and lawns, the same in every game.
//   const woods = new InstancedMesh(pine(), foliage(0.05), count);   setColorAt() gives the green of each tree
//   const grass = new InstancedMesh(tuft(), blades(0.25), count);
//   breeze.value = seconds;                                          once per frame, moves everything in the wind
import {
  BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, ShaderChunk, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, drawnTexture, grain, haloTexture, paint } from './scene.js';

const gray = (value) => new Color(value, value, value);
const between = (low, high) => low + Math.random() * (high - low);

// Bends whatever is drawn with this material in the wind, more at the top. Leaves let light through: both of their sides
// are lit the same.
export const breeze = { value: 0 };
function inTheWind(material, strength) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.vertexShader = `uniform float breeze;\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 root = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
      transformed.xz += position.y * ${strength.toFixed(3)} * vec2(sin(breeze * 1.6 + root.x * 0.9 + root.z * 0.6), sin(breeze * 1.1 + root.z));`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nif (uv.x > 1.0) vColor.rgb = color.rgb;')}`; // wood is not tinted green
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  material.customProgramCacheKey = () => `wind ${strength}`;
  return material;
}

// One picture for all: a spray of leaves on the top left, a branch of needles on the top right, and plain below.
let picture;
const LEAVES = [0, 0.5];
const NEEDLES = [0.5, 0.5];
const PLAIN = [0.5, 0.25];
const WOOD = [2, 0.25]; // plain too, past the edge of the picture: how the shader knows it from leaves
function sprays() {
  return (picture ??= drawnTexture(1024, (ctx) => {
    ctx.scale(2, 2); // drawn as if it were 512 wide
    // Hardly visible, but it keeps the edges of the leaves from turning black.
    ctx.fillStyle = 'rgb(255 255 255 / 0.02)';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 262, 512, 250);
    const tone = () => `hsl(0 0% ${between(62, 100)}%)`;
    for (let n = 0; n < 95; n++) {
      const [turn, far] = [Math.random() * 7, 104 * Math.sqrt(Math.random())];
      ctx.save();
      ctx.translate(128 + far * Math.cos(turn), 128 + far * Math.sin(turn));
      ctx.rotate(turn + between(-0.9, 0.9));
      ctx.fillStyle = tone();
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.quadraticCurveTo(0, -12, 19, 0);
      ctx.quadraticCurveTo(0, 12, -15, 0);
      ctx.fill();
      ctx.restore();
    }
    // The branch starts at the bottom. Twigs leave it on both sides, each with its needles.
    ctx.lineCap = 'round';
    for (let share = 0; share < 1; share += 0.052) {
      for (const side of [-1, 1]) {
        const long = 104 * (1 - share) ** 0.75 + 12;
        const turn = -Math.PI / 2 + side * between(0.95, 1.2) * (1 - 0.35 * share); // the way the twig goes
        const [ahead, across] = [Math.cos(turn), Math.sin(turn)];
        ctx.lineWidth = 3.4;
        for (let at = 0; at < long; at += 4.2) {
          const [x, y] = [384 + ahead * at, 250 - share * 225 + across * at];
          ctx.strokeStyle = tone();
          for (const way of [-1, 1]) {
            const needle = turn + way * between(0.5, 0.8);
            const reach = between(13, 20) * (1 - (0.45 * at) / long);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + reach * Math.cos(needle), y + reach * Math.sin(needle));
            ctx.stroke();
          }
        }
      }
    }
  }));
}

// Leaves shine on nothing: this material is quicker to draw than paint(). It misses the light of the reflections, hence
// a white above white.
const PALE = new Color(1.3, 1.1, 1.2);
export const foliage = (wind) => inTheWind(new MeshLambertMaterial({ color: PALE, map: sprays(), alphaTest: 0.45, side: DoubleSide, vertexColors: true }), wind);
export const blades = (wind) => inTheWind(new MeshLambertMaterial({ color: PALE, side: DoubleSide, vertexColors: true }), wind);

// A solid of one shade at the bottom and another at the top, with nothing cut out of it.
function plain(geometry, dark, light, from = PLAIN) {
  const solid = geometry.index ? geometry.toNonIndexed() : geometry;
  solid.computeBoundingBox();
  const { min, max } = solid.boundingBox;
  const spots = solid.getAttribute('position');
  const colors = [];
  const cut = [];
  for (let n = 0; n < spots.count; n++) {
    const shade = dark.clone().lerp(light, (spots.getY(n) - min.y) / (max.y - min.y));
    colors.push(shade.r, shade.g, shade.b);
    cut.push(...from);
  }
  solid.setAttribute('uv', new Float32BufferAttribute(cut, 2));
  return solid.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

const trunk = (height, width) => plain(
  new CylinderGeometry(width * 0.55, width, height, 7).translate(0, height / 2, 0), new Color(0.055, 0.031, 0.017), new Color(0.15, 0.086, 0.047), WOOD,
);

// Flat cards, each with a picture of leaves. They are lit as if they were the round thing they cover.
function cards(list) {
  const [positions, normals, uvs, colors] = [[], [], [], []];
  for (const { middle, right, up, normal, from, shades } of list) {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      positions.push(...middle.clone().addScaledVector(right, a).addScaledVector(up, b));
      normals.push(...normal);
      uvs.push(from[0] + 0.25 * (a + 1), from[1] + 0.25 * (b + 1));
      const shade = shades[b < 0 ? 0 : 1];
      colors.push(shade, shade, shade);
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
const SPRAYS = 14; // cards on each ball
function crown(balls) {
  const low = Math.min(...balls.map(([radius, , y]) => y - radius));
  const high = Math.max(...balls.map(([radius, , y]) => y + radius));
  const list = balls.flatMap(([radius, x, y, z]) => Array.from({ length: SPRAYS }, (_, n) => {
    // Spread evenly over the ball.
    const up = 1 - (2 * n + 1) / SPRAYS;
    const normal = new Vector3(Math.sqrt(1 - up * up) * Math.cos(n * 2.4), up, Math.sqrt(1 - up * up) * Math.sin(n * 2.4));
    const middle = new Vector3(x, y, z).addScaledVector(normal, radius * between(0.68, 0.88));
    const facing = normal.clone().add(new Vector3(between(-0.4, 0.4), between(-0.4, 0.4), between(-0.4, 0.4))).normalize();
    const right = new Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).cross(facing).normalize();
    const size = radius * between(0.68, 0.85);
    const shade = 0.45 + 1.05 * ((middle.y - low) / (high - low)) + between(-0.1, 0.1);
    return { middle, right: right.clone().multiplyScalar(size), up: facing.clone().cross(right).multiplyScalar(size), normal, from: LEAVES, shades: [shade, shade] };
  }));
  return mergeGeometries([
    ...balls.map(([radius, x, y, z]) => plain(new IcosahedronGeometry(radius * 0.85, 0).translate(x, y, z), gray(0.18), gray(0.5))),
    cards(list),
  ]);
}

// Trees are about 0.6 tall and stand on y = 0.
export const oak = () => mergeGeometries([
  trunk(0.26, 0.03),
  crown([[0.15, 0, 0.36, 0], [0.11, 0.12, 0.3, 0.05], [0.115, -0.11, 0.31, -0.06], [0.1, -0.02, 0.29, 0.12], [0.1, 0.03, 0.48, 0.01]]),
]);
export const bush = () => crown([[0.14, 0, 0.1, 0], [0.1, 0.14, 0.07, 0.04], [0.11, -0.13, 0.08, 0.05]]);

export function pine() {
  const list = [];
  const floors = 7;
  for (let floor = 0; floor < floors; floor++) {
    const share = floor / (floors - 1);
    const count = Math.round(8 - 4 * share);
    const long = 0.225 * (1 - share) ** 0.85 + 0.045;
    for (let n = 0; n < count; n++) {
      const turn = ((n + between(-0.15, 0.15)) / count) * 2 * Math.PI + floor * 1.3;
      const drop = share === 1 ? -2.5 : 0.42 - 0.75 * share; // the lowest branches hang, the highest ones rise
      const reach = (long * between(0.88, 1.12)) / 2;
      const across = new Vector3(Math.sin(turn), 0, -Math.cos(turn));
      // Three cards for each branch: one seen from above, one from the front and one from the side.
      for (const [fall, right, wide] of [[drop, across, 0.9], [drop + 0.9, across, 0.9], [drop + 0.25, new Vector3(0, 1, 0), 0.55]]) {
        const out = new Vector3(Math.cos(turn), -fall, Math.sin(turn)).normalize();
        list.push({
          middle: new Vector3(0, share === 1 ? 0.52 : 0.17 + 0.44 * share, 0).addScaledVector(out, reach),
          right: right.clone().multiplyScalar(reach * wide),
          up: out.clone().multiplyScalar(reach),
          normal: new Vector3(Math.cos(turn) * 0.7, 0.7, Math.sin(turn) * 0.7),
          from: NEEDLES,
          shades: [0.35 + 0.35 * share, 0.85 + 0.6 * share],
        });
      }
    }
  }
  return mergeGeometries([trunk(0.2, 0.026), plain(new ConeGeometry(0.085, 0.46, 8).translate(0, 0.38, 0), gray(0.16), gray(0.45)), cards(list)]);
}

// Blades of grass that spread from one spot, 1 tall at most.
export function tuft(count = 5) {
  const [positions, normals, colors] = [[], [], []];
  for (let n = 0; n < count; n++) {
    const turn = ((n + Math.random()) / count) * 2 * Math.PI;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const height = between(0.55, 1);
    const lean = between(0.15, 0.6) * height;
    const wide = 0.085;
    // How far the blade is from its foot, how high, and half its width there.
    const at = (far, y, half, side) => [cos * (0.08 + far) - sin * half * side, y, sin * (0.08 + far) + cos * half * side];
    const [a, b] = [at(0, 0, wide, -1), at(0, 0, wide, 1)];
    const [c, d] = [at(lean * 0.35, height * 0.6, wide * 0.75, -1), at(lean * 0.35, height * 0.6, wide * 0.75, 1)];
    const tip = at(lean, height, 0, 0);
    positions.push(...a, ...b, ...d, ...a, ...d, ...c, ...c, ...d, ...tip);
    for (const shade of [0.4, 0.4, 0.95, 0.4, 0.95, 0.95, 0.95, 0.95, 1.5]) {
      normals.push(cos * 0.3, 0.95, sin * 0.3);
      colors.push(shade, shade, shade);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

// The ground is darker at the foot of the trees, given as [x, z, size].
export function feet(spots) {
  const shades = new InstancedMesh(
    new PlaneGeometry(0.75, 0.75).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0x000000, map: haloTexture(), transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    spots.length,
  );
  const place = new Matrix4();
  spots.forEach(([x, z, size], n) => shades.setMatrixAt(n, place.makeScale(size, 1, size).setPosition(x, 0.006 * size, z)));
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

// A ground of drier and greener patches. size is the width of a patch; repeat brings the same patches back along x.
export function lawn(width, depth, size, repeat = Infinity) {
  const steps = (length) => Math.min(120, Math.ceil((length / size) * 3));
  const ground = new Mesh(
    new PlaneGeometry(width, depth, steps(width), steps(depth)).rotateX(-Math.PI / 2),
    paint(0xffffff, { roughness: 1, map: grain(1, 0.45), vertexColors: true, envMapIntensity: 0.6 }),
  );
  ground.material.map.repeat.set(width / size, depth / size);
  const [dry, lush] = [0.08, 0.36].map((share) => color('--night').lerp(color('--green'), share));
  const spots = ground.geometry.getAttribute('position');
  const colors = [];
  for (let n = 0; n < spots.count; n++) {
    const x = repeat === Infinity ? spots.getX(n) : Math.abs((((spots.getX(n) % repeat) + repeat) % repeat) - repeat / 2) * 2;
    const [a, b] = [x / size, spots.getZ(n) / size];
    const shade = dry.clone().lerp(lush, 0.65 * patches(a, b) + 0.35 * patches(a * 3 + 40, b * 3));
    colors.push(shade.r, shade.g, shade.b);
  }
  ground.geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  ground.receiveShadow = true;
  return ground;
}
