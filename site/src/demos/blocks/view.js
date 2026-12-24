// Draws the three games where cubes slide, jump and carry blocks: courses above the void, and closed square rooms.
// It knows none of their rules.
//   const view = createBlocksView(canvas);                         null without 3D support
//   view.setPlace({ blocks, room: [-5, -5, 5, 5, 3] });            left, back, right, front, height of the walls
//   view.setPlace({ blocks });                                     without a room: platforms above the void
//   view.draw({ players, crates, goal, pressed, elapsed, whole, sensors });  once per frame
// blocks are straight and still: [left, bottom, back, right, top, front], in meters, y pointing up.
// A player is { kind, at, way, holds }: kind is 'runner', 'cat' or 'mouse', at the middle of its underside [x, y, z], way
// where it heads [x, z], and holds is true when it carries a block. block is then where it holds it, at the middle of its
// underside [x, y, z]: above its head without it. The arms reach for it, and the player turns to it.
// A crate is { at, cargo }: cargo is true for the one to deliver, drawn in the color of the goal.
// buildBodies() and buildLoose() give the characters and a block to other drawings.
// goal is the spot to reach, [x, y, z], or nothing. With pressed, true or false, it is a button that a block pushes down.
// sensors are lasers from the first player, up to 16: { way: [x, z], at }, at being the spot it found, or nothing.
// Above the void, the camera follows the first player. In a room, it comes closer to the action. Neither when whole is true.
// close: true brings it closer still, for small pictures of a room.
// createBlocksView(canvas, { floating: true }) draws a room that floats on the page, without the city around it.
// view.world is the scene, for whoever adds something else to it (home/aquarium.js).
import { AdditiveBlending, BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Fog, Group, Float32BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Points, PointsMaterial, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, SpotLight, Sprite, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, createStage, drawnTexture, floatingLights, glow, haloTexture, metal, neon, paint, softSpot, worn } from '../scene.js';
import { sunset } from '../sky.js';

export const BODY = 0.6; // side of a player
export const CRATE = 0.8; // side of a block to carry
const CRATES = 6; // at most, of each sort
const WALL = 0.3; // thickness
const RIM = 0.045;
const CLOUDS = 26;
const LANES = 7;
const GAP = 7; // between two lights of a lane
const CLOSEST = 0.72; // share of a room that the camera shows at least
const TOWERS = 44; // far below
const MARKS = 48; // of light, left on the ground by whoever slides
const WAVES = 5;
const LASERS = 16;

const UP = new Vector3(0, 1, 0);
const dice = (n, turn) => { // always the same, so that the city does not change when a game starts again
  const value = Math.sin(n * 127.1 + turn * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
const mix = (a, b, share) => a.clone().lerp(b, share);
const box = (x0, y0, z0, x1, y1, z1) => new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const round = (wide, high, deep, x, y, z, edge = 0.03) => new RoundedBoxGeometry(wide, high, deep, 4, edge).translate(x, y, z);

// The four sides of a flat frame.
const frame = (x0, y, z0, x1, z1, thick) => {
  const half = thick / 2;
  return [
    ...[z0, z1].map((z) => box(x0 - half, y - half, z - half, x1 + half, y + half, z + half)),
    ...[x0, x1].map((x) => box(x - half, y - half, z0 + half, x + half, y + half, z1 - half)),
  ];
};

// Many shapes of the same material, drawn as a single one.
function solid(parent, material, shapes, shadow = true) {
  if (!shapes.length) return null;
  const mesh = new Mesh(mergeGeometries(shapes.map((shape) => (shape.index ? shape.toNonIndexed() : shape))), material);
  mesh.castShadow = mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

// A box or a sheet whose shader knows how far each point is from the edges, in meters, and which block it belongs to.
function plate(shape, wide, high, deep, order = 0) {
  const [normal, uv] = [shape.getAttribute('normal'), shape.getAttribute('uv')];
  const facts = new Float32Array(normal.count * 3);
  for (let n = 0; n < normal.count; n++) {
    const [x, y] = [Math.abs(normal.getX(n)) > 0.5 ? deep : wide, Math.abs(normal.getY(n)) > 0.5 ? deep : high];
    uv.setXY(n, uv.getX(n) * x, uv.getY(n) * y);
    facts.set([x, y, order], n * 3);
  }
  return shape.setAttribute('facts', new BufferAttribute(facts, 3));
}
const plateBox = (block, order) => plate(box(...block), block[3] - block[0], block[4] - block[1], block[5] - block[2], order);

// Metal made of panels: seams, screws, a frame around each side. `lines` is GLSL that changes tint (a factor), gleam (added
// to the roughness) and lit (light of its own). It knows spot and span (place on the side and size of it, in meters), rim
// (distance to its closest edge), top (1 on what faces up), order, and three helpers.
function panels(material, lines, uniforms = {}) {
  const { onBeforeCompile } = material;
  material.onBeforeCompile = (shader) => {
    onBeforeCompile(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec3 facts;\nvarying vec3 fact;\nvarying vec2 spot;\nvarying float top;\n${shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nfact = facts;\nspot = uv;\ntop = step(0.5, normal.y);')}`;
    shader.fragmentShader = `varying vec3 fact;\nvarying vec2 spot;\nvarying float top;
      ${Object.keys(uniforms).map((name) => `uniform float ${name};`).join('\n')}
      float dice(vec2 cell) { return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453); }
      // 1 on a line that many meters wide, where away is 0. Too thin to be seen, it fades rather than flickers.
      float line(float away, float wide) {
        float dot1 = max(fwidth(away), 1e-5);
        return (1.0 - smoothstep(wide * 0.5, wide * 0.5 + dot1, abs(away))) * min(1.0, wide / dot1);
      }
      // Cuts a side in equal panels of about that size. x: distance to the closest seam, yz: which panel.
      vec3 cut(vec2 at, vec2 all, vec2 size) {
        vec2 count = max(vec2(1.0), floor(all / size + 0.5));
        vec2 cell = all / count;
        vec2 inside = mod(at, cell);
        vec2 gap = min(inside, cell - inside);
        return vec3(min(gap.x, gap.y), floor(at / cell));
      }
      ${shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 span = fact.xy;
          float order = floor(fact.z + 0.5);
          vec2 ends = min(spot, span - spot);
          float rim = min(ends.x, ends.y);
          float tint = 1.0;
          float gleam = 0.0;
          float lit = 0.0;
          ${lines}
          diffuseColor.rgb *= tint;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + gleam, 0.12, 1.0);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = totalEmissiveRadiance * max(0.0, 1.0 + lit) + (emissive == vec3(0.0) ? diffuseColor.rgb * lit : vec3(0.0));')}`;
  };
  material.customProgramCacheKey = () => `panels ${lines} ${onBeforeCompile}`;
  return material;
}

const SLAB = `
  if (top > 0.5) {
    vec2 at = spot - 0.2;
    vec3 part = cut(at, span - 0.4, vec2(1.3));
    float inner = step(0.2, rim) * step(0.9, min(span.x, span.y));
    tint = 1.0 + inner * (0.14 * dice(part.yz + order) - 0.4 + 0.12 * (spot.x + spot.y) / (span.x + span.y) + 0.03 * dice(vec2(floor(spot.y * 90.0), order)));
    gleam = -inner * 0.16 * dice(part.zy + order + 3.0);
    tint *= 1.0 - 0.6 * line(rim - 0.2, 0.022) * step(0.9, min(span.x, span.y)) - 0.45 * inner * line(part.x, 0.014);
    tint *= 1.0 + 0.25 * line(rim - 0.222, 0.012) * inner;
    float large = step(0.9, min(span.x, span.y));
    tint *= 1.0 - 0.55 * (1.0 - smoothstep(0.022, 0.03, distance(ends, vec2(0.11)))) * large; // screws
    vec2 middle = abs(spot - span * 0.5);
    float along = ends.x < ends.y ? middle.y : middle.x; // stripes in the middle of each border
    float slant = fract((spot.x + spot.y) / 0.16);
    tint *= 1.0 - 0.55 * large * (1.0 - inner) * step(along, 0.4) * step(0.075, rim) * step(rim, 0.165) * step(0.5, slant);
    vec2 size = (span - 0.4) / max(vec2(1.0), floor((span - 0.4) / 1.3 + 0.5));
    vec2 inside = mod(at, size);
    float bolt = 1.0 - smoothstep(0.012, 0.02, distance(min(inside, size - inside), vec2(0.06)));
    tint *= 1.0 - 0.4 * inner * bolt;
  } else {
    vec3 part = cut(spot, vec2(span.x, span.y), vec2(1.3, 9.0));
    float edge = min(part.x, ends.y);
    float inner = smoothstep(0.1, 0.112, edge) * step(0.35, span.y);
    tint = 0.62 - inner * (0.2 - 0.05 * dice(part.yz + order));
    tint *= 1.0 - 0.5 * line(edge - 0.1, 0.02) * step(0.35, span.y) - 0.6 * line(part.x, 0.012);
    tint *= mix(0.72, 1.12, smoothstep(0.0, 1.0, spot.y / span.y));
    gleam = 0.08 - 0.2 * inner;
    vec2 cell = vec2(span.x / max(1.0, floor(span.x / 1.3 + 0.5)), 0.0);
    float aside = abs(mod(spot.x, cell.x) - cell.x * 0.5);
    float slit = step(aside, cell.x * 0.22) * step(abs(spot.y - span.y + 0.2), 0.016) * step(0.35, span.y);
    lit = 7.0 * slit + 1.1 * step(0.35, span.y) * (1.0 - smoothstep(0.1, 1.0, aside / (cell.x * 0.34))) * exp(-abs(spot.y - span.y + 0.2) / 0.09); // a thin lamp in each panel
  }`;
const FLOOR = `
  vec3 part = cut(spot, span, vec2(1.0));
  float shine = dice(part.yz);
  tint = 0.9 + 0.2 * shine;
  gleam = 0.16 - 0.3 * shine;
  tint *= 1.0 - 0.62 * line(part.x, 0.03);
  tint *= 1.0 + 0.3 * line(part.x - 0.026, 0.012);
  tint *= 1.0 + 0.9 * line(rim - 0.62, 0.05) * step(0.3, fract((ends.x < ends.y ? spot.y : spot.x) * 1.0 + 0.15));
  // The lamps of the walls: a pool of light at the foot of each, and its reflection, longer on smoother tiles.
  vec2 cell = span / max(vec2(1.0), floor(span / 2.0 + 0.5));
  vec2 aside = abs(mod(spot, cell) - cell * 0.5);
  float back = span.y - spot.y;
  float side = min(spot.x, span.x - spot.x);
  lit = 0.9 * exp(-back / 0.55) * (1.0 - smoothstep(0.3, 1.0, aside.x)) + 0.9 * exp(-side / 0.55) * (1.0 - smoothstep(0.3, 1.0, aside.y));
  lit += (0.5 + shine) * 0.55 * exp(-back / 2.2) * exp(-pow(aside.x / 0.2, 2.0));`;
const WALLS = `
  if (top < 0.5) {
    vec3 part = cut(spot, vec2(span.x, span.y), vec2(2.0, 9.0));
    float low = spot.y - 0.3; // above the floor
    float base = 1.0 - smoothstep(0.95, 0.96, low);
    float edge = min(part.x - 0.16, min(abs(low - 0.955), min(low - 0.14, span.y - spot.y - 0.42)));
    float inner = smoothstep(0.08, 0.092, edge);
    tint = mix(1.0, 0.66, base) * (1.0 + inner * (0.16 * dice(part.yz + base) - 0.2));
    tint *= 1.0 - 0.6 * line(edge - 0.08, 0.02) - 0.7 * line(low - 0.955, 0.03);
    tint *= 1.0 - 0.5 * base * inner * step(0.5, fract(low * 9.0)) * step(0.62, dice(part.yz + 7.0)); // vents
    // A lamp at the top of each panel throws a cone of light on it.
    vec2 cell = vec2(span.x / max(1.0, floor(span.x / 2.0 + 0.5)), 0.0);
    float down = span.y - spot.y - 0.36;
    float aside = abs(mod(spot.x, cell.x) - cell.x * 0.5);
    float cone = 1.0 - smoothstep(0.7, 1.0, aside / (0.3 + 0.42 * max(0.0, down)));
    lit = 3.4 * cone * step(0.0, down) * exp(-down / 1.0) - 0.25;
  }`;

function buildPlayer(kind, skin, shade, light) {
  const [player, free, busy] = [new Group(), new Group(), new Group()]; // the last two: hands down, arms around a block
  const eyes = [];
  const [body, dark] = [[round(BODY, BODY, BODY, 0, BODY / 2, 0, 0.07)], []];
  const [hands, ears, lamps] = [[], [], []];
  for (const side of [-1, 1]) {
    if (kind === 'cat') {
      ears.push(new ConeGeometry(0.13, 0.22, 4).toNonIndexed().rotateY(Math.PI / 4).scale(0.7, 1, 1).translate(0.08, 0.69, side * 0.18));
      dark.push(new ConeGeometry(0.075, 0.13, 4).toNonIndexed().rotateY(Math.PI / 4).scale(0.5, 1, 1).translate(0.125, 0.665, side * 0.18)); // inside of the ear
    }
    if (kind === 'mouse') {
      ears.push(new CylinderGeometry(0.14, 0.14, 0.05, 28).rotateZ(Math.PI / 2).translate(0.05, 0.68, side * 0.21));
    }
    if (kind !== 'runner') eyes.push(new SphereGeometry(0.05, 16, 12).scale(0.6, 1.2, 1).translate(BODY / 2, 0, side * 0.13));
    hands.push(round(0.15, 0.15, 0.1, 0.14, 0.2, side * 0.35));
  }
  if (kind === 'runner') { // a visor, as nothing tells it from a crate otherwise
    dark.push(round(0.1, 0.34, 0.36, -BODY / 2 - 0.02, 0.33, 0)); // a pack, as it is mostly seen from behind
    lamps.push(...[-1, 1].map((side) => round(0.03, 0.2, 0.05, -BODY / 2 - 0.07, 0.33, side * 0.09, 0.012)));
    dark.push(new CylinderGeometry(0.012, 0.012, 0.2, 8).translate(-0.14, 0.68, 0.16));
    lamps.push(new SphereGeometry(0.035, 12, 8).translate(-0.14, 0.79, 0.16));
    dark.push(round(0.06, 0.2, 0.46, BODY / 2 - 0.015, 0.38, 0));
    eyes.push(...[-1, 1].map((side) => round(0.03, 0.07, 0.1, BODY / 2 + 0.015, 0, side * 0.11, 0.012)));
  } else {
    dark.push(round(0.03, 0.045, 0.08, BODY / 2 + 0.005, 0.26, 0, 0.012));
  }
  if (kind === 'cat') for (const x of [-0.17, -0.05, 0.07]) dark.push(round(0.05, 0.02, 0.3 + x * 0.6, x - 0.04, BODY, 0, 0.009)); // stripes on its back
  if (kind === 'cat') dark.push(round(0.3, 0.06, 0.06, -0.42, 0.2, 0));
  if (kind === 'mouse') dark.push(round(0.36, 0.03, 0.03, -0.45, 0.1, 0, 0.012));
  solid(player, skin, body);
  solid(player, shade, dark);
  solid(player, light, lamps, false);
  const look = solid(player, light, eyes, false);
  look.position.y = 0.375;
  solid(free, shade, hands);
  solid(player, kind === 'cat' ? skin : shade, ears);
  player.add(free, busy);
  const arms = [-1, 1].map((side) => {
    const [arm, hand] = [solid(busy, skin, [round(0.11, 1, 0.09, 0, 0.5, 0)]), solid(busy, shade, [round(0.15, 0.15, 0.1, 0, 0, 0)])];
    arm.position.set(0, 0.34, side * 0.33); // the shoulder
    return { arm, hand, side };
  });
  const way = new Vector3();
  // Hands on both sides of a block whose underside is `ahead` in front of the player and `high` above its feet.
  function reach(ahead, high) {
    for (const { arm, hand, side } of arms) {
      hand.position.set(Math.max(0.03, ahead - 0.22), high + 0.25, side * 0.45);
      way.subVectors(hand.position, arm.position);
      arm.scale.y = way.length();
      arm.quaternion.setFromUnitVectors(UP, way.normalize());
    }
  }
  reach(0, BODY);
  return Object.assign(player, { free, busy, reach, look });
}

function buildCrate(core, brace, edge) {
  const crate = new Group();
  const half = CRATE / 2 - 0.035;
  solid(crate, core, [round(CRATE - 0.05, CRATE - 0.05, CRATE - 0.05, 0, CRATE / 2, 0)]);
  const edges = [0.035, CRATE - 0.035].flatMap((y) => frame(-half, y, -half, half, half, 0.07));
  for (const x of [-half, half]) for (const z of [-half, half]) edges.push(box(x - 0.035, 0.07, z - 0.035, x + 0.035, CRATE - 0.07, z + 0.035));
  for (const side of [-1, 1]) edges.push(round(0.05, 0.07, 0.3, side * (CRATE / 2 - 0.01), 0.42, 0, 0.02), round(0.3, 0.07, 0.05, 0, 0.42, side * (CRATE / 2 - 0.01), 0.02)); // handles
  for (const x of [-half, half]) for (const y of [0.05, CRATE - 0.05]) for (const z of [-half, half]) edges.push(round(0.17, 0.17, 0.17, x * 0.9, y < 0.2 ? 0.08 : CRATE - 0.08, z * 0.9, 0.02)); // caps on the corners
  const slat = (turn) => new BoxGeometry(0.05, 0.86, 0.02).rotateZ(turn);
  const braces = [-1, 1].flatMap((side) => [-1, 1].flatMap((lean) => [
    slat(lean * 0.785).translate(0, CRATE / 2, side * (CRATE / 2 - 0.025)),
    slat(lean * 0.785).rotateY(Math.PI / 2).translate(side * (CRATE / 2 - 0.025), CRATE / 2, 0),
  ]));
  solid(crate, brace, [...braces, round(0.4, 0.02, 0.4, 0, CRATE - 0.02, 0, 0.01)], false);
  solid(crate, edge, edges);
  return crate;
}

// { runner, cat, mouse }, for a drawing of its own. Each faces +x, with free (hands down) and busy (arms up): show
// one of the two. reach(0.7, 0.2) moves the arms to a block 0.7 in front, 0.2 above the ground.
export function buildBodies() {
  const [ink, night, green, steel, bright, mist] = ['--ink', '--night', '--green', '--steel', '--sun', '--mist'].map(color);
  const bodies = Object.fromEntries([
    ['runner', mix(mist, steel, 0.55).multiplyScalar(0.72), mix(night, ink, 0.5), neon(bright, 2)],
    ['cat', mix(bright, green, 0.35), mix(night, ink, 0.5), paint(ink, { roughness: 0.2 })],
    ['mouse', mix(mist, steel, 0.55).multiplyScalar(0.72), steel, paint(ink, { roughness: 0.2 })],
  ].map(([kind, coat, dark, light]) => [kind, buildPlayer(kind, paint(coat, { metalness: 0.1, roughness: 0.45, emissive: coat, emissiveIntensity: 0.22 }), paint(dark, { roughness: 0.5 }), light)]));
  for (const body of Object.values(bodies)) body.busy.visible = false;
  return bodies;
}

// A block to carry, the one to deliver when cargo is true. clone() it to get more.
export function buildLoose(cargo = false) {
  const [ink, night, green, steel, bright, mist] = ['--ink', '--night', '--green', '--steel', '--sun', '--mist'].map(color);
  return buildCrate(
    paint(mix(ink, night, 0.6), { roughness: 0.6 }),
    metal(mix(night, steel, 0.22)),
    cargo ? paint(mix(bright, green, 0.2), { emissive: bright, emissiveIntensity: 0.5 }) : paint(mix(steel, mist, 0.2), { metalness: 0.3, roughness: 0.45 }),
  );
}

export function createBlocksView(canvas, { floating = false } = {}) {
  const stage = createStage(16, 2048, { bloom: 0.35, daylight: 0.75, vignette: floating ? 0 : 0.3, dusk: 1 });
  if (!stage) return null;
  const { scene, camera, sun, render } = stage;
  Object.assign(camera, { near: 1, far: 200 }).updateProjectionMatrix();
  const [ink, night, green, steel, bright, mist] = ['--ink', '--night', '--green', '--steel', '--sun', '--mist'].map(color);
  scene.fog = new Fog(mix(color('--dusk'), ink, 0.86), 1e3, 2e3);
  stage.sky.intensity *= 0.5;
  scene.environmentIntensity *= 0.75;
  sun.intensity *= 0.42;
  const front = new DirectionalLight(mist, 0.25);
  scene.add(front, front.target);

  // A strong lamp high above. In a room it shines through a skylight, whose bars draw moving squares of light on the ground;
  // above the void it is a spotlight that follows the runner.
  const panes = drawnTexture(512, (ctx) => {
    ctx.fillStyle = '#1c1c1c';
    ctx.fillRect(0, 0, 512, 512);
    ctx.filter = 'blur(3px)';
    ctx.fillStyle = '#fff';
    for (let x = 0; x < 3; x++) for (let y = 0; y < 4; y++) ctx.fillRect(96 + x * 112, 60 + y * 101, 96, 85);
  });
  const disc = drawnTexture(256, (ctx) => {
    const spread = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [share, value] of [[0, 255], [0.45, 235], [0.62, 90], [0.8, 26], [1, 0]]) spread.addColorStop(share, `rgb(${value} ${value} ${value})`);
    ctx.fillStyle = spread;
    ctx.fillRect(0, 0, 256, 256);
  });
  const key = new SpotLight(mix(mist, color('--ember'), 0.55), 1, 0, 0.5, 0.35, 0); // as strong at any distance
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  softSpot(key);
  key.shadow.normalBias = 0.03;
  key.shadow.camera.near = 4;
  key.shadow.camera.far = 60;
  key.map = panes;
  scene.add(key, key.target);
  // A green one above the goal: whoever comes in is lit too.
  const guide = new SpotLight(bright, 0, 6, 0.42, 0.7, 0.6);
  scene.add(guide, guide.target);

  const floor = panels(worn(paint(mix(mix(night, steel, 0.12), green, 0.16), { metalness: 0.35, roughness: 0.4 }), 9), FLOOR);
  const wall = panels(worn(paint(mix(night, steel, 0.42), { metalness: 0.25, roughness: 0.6 }), 7), WALLS);
  const post = metal(mix(night, steel, 0.5), { metalness: 0.5, roughness: 0.45 });
  const slab = panels(metal(mix(steel, night, 0.22), { metalness: 0.35, roughness: 0.46 }), SLAB);
  const keel = metal(mix(night, steel, 0.22), { metalness: 0.5, roughness: 0.5, flatShading: true });
  const reached = { value: 0 }; // platforms before this one have been visited: their edges shine
  const rim = panels(neon(bright, 0.85), 'lit = order < reached ? 0.35 : -0.55;', { reached });
  const strip = neon(mist, 1.5);
  const glass = new MeshBasicMaterial({ color: mist, transparent: true, opacity: 0.045, depthWrite: false, side: DoubleSide });
  const edge = new MeshBasicMaterial({ color: mist, transparent: true, opacity: 0.3, depthWrite: false }); // of the glass
  const cloud = glow(mix(mist, bright, 0.25), 1, 0.022).material; // one for all of them

  const players = buildBodies();
  const pool = [false, true].map((cargo) => {
    const crate = buildLoose(cargo);
    return [crate, ...Array.from({ length: CRATES - 1 }, () => crate.clone())]; // same shapes, same materials
  });
  for (const body of Object.values(players)) {
    body.rotation.order = 'YXZ';
    Object.assign(body, { was: [0, -1e3, 0], vx: 0, vy: 0, vz: 0, stretch: 0, bounce: 0, slid: 0, blink: 1000 + 3000 * Math.random() });
  }
  scene.add(...Object.values(players), ...pool.flat());

  // The goal: a square on the ground, and light rising from it.
  const goalMark = new Group();
  const outline = neon(bright, 1.3);
  solid(goalMark, outline, frame(-0.5, 0.012, -0.5, 0.5, 0.5, 0.05), false);
  const button = new Group();
  solid(button, metal(mix(night, steel, 0.25)), frame(-0.51, 0.03, -0.51, 0.51, 0.51, 0.14)); // around the plate that moves
  const lamp = paint(ink, { emissive: bright, metalness: 0.2, roughness: 0.4 });
  const pedal = solid(button, lamp, [round(0.84, 0.12, 0.84, 0, 0, 0, 0.03)]);
  goalMark.add(button);
  const pond = new MeshBasicMaterial({ color: bright, map: haloTexture(), transparent: true, opacity: 0.3, blending: AdditiveBlending, depthWrite: false, fog: false }); // its light on the ground
  goalMark.add(new Mesh(new PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2).translate(0, 0.008, 0), pond));
  let [wasPressed, goalKnown, caught] = [false, false, false];
  let push = 0; // 1 once the button is down
  const rising = drawnTexture(64, (ctx) => {
    const light = ctx.createLinearGradient(0, 0, 0, 64);
    light.addColorStop(0, '#000');
    light.addColorStop(1, '#fff');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 64, 64);
  });
  const beam = new MeshBasicMaterial({ color: bright, map: rising, transparent: true, opacity: 0.34, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });
  for (let n = 0; n < 4; n++) goalMark.add(new Mesh(new PlaneGeometry(1, 1.9).translate(0, 0.95, 0.5).rotateY((n * Math.PI) / 2), beam));
  scene.add(goalMark);

  const engine = neon(mix(mist, bright, 0.35), 1.1);
  // The deeper, the more mist. The windows of the towers give their size. Three kinds of fronts: rows of windows, bands of
  // glass around each floor, and tall windows between ribs.
  const tower = panels(paint(mix(night, ink, 0.2), { roughness: 0.75 }), `
    if (top > 0.5) {
      vec3 part = cut(spot, span, vec2(1.1));
      tint = 0.85 + 0.25 * dice(part.yz + order) - 0.45 * line(part.x, 0.04);
    } else {
      float kind = floor(3.0 * dice(vec2(order, 3.0)));
      vec2 size = kind < 0.5 ? vec2(0.36, 0.5) : kind < 1.5 ? vec2(0.62, 0.46) : vec2(0.3, 1.5);
      size.x = span.x / max(1.0, floor(span.x / size.x + 0.5));
      vec2 at = vec2(spot.x, span.y - spot.y - 0.35) / size; // floors are counted from the roof
      vec2 cell = floor(at);
      vec2 inside = abs(fract(at) - 0.5);
      vec2 glass = kind < 0.5 ? vec2(0.27, 0.3) : kind < 1.5 ? vec2(0.47, 0.25) : vec2(0.3, 0.45);
      vec2 soft = fwidth(at);
      vec2 pane = (1.0 - smoothstep(glass - 0.5 * soft, glass + 0.5 * soft, inside)) * step(0.0, at.y) * step(2.0, span.y);
      float window = pane.x * pane.y;
      float busy = step(0.72, dice(vec2(cell.y, order + 5.0))); // floors where most lamps are on
      float on = step(mix(0.88, 0.3, busy), dice(cell + order));
      // Lamps are not all the same, and each room is brighter near its ceiling.
      lit = window * on * (4.0 + 13.0 * pow(dice(cell.yx + order), 2.0)) * (0.75 + 0.5 * fract(1.0 - at.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.085, 0.06), window * on * step(0.8, dice(cell + 40.0)));
      tint = mix(1.0 - 0.35 * step(0.5, abs(kind - 1.0)) * step(0.45, inside.x), 0.5, window * (1.0 - on)); // dark glass, and joints
      gleam = -0.45 * window;
      tint *= 1.0 + 0.5 * step(spot.x, 0.1) + 0.5 * step(span.x - spot.x, 0.1); // corners of bare concrete
      float crowned = step(0.62, dice(vec2(order, 9.0))) * step(3.0, span.y);
      lit += 16.0 * crowned * line(span.y - spot.y - 0.16, 0.05);
    }`);
  const beacon = neon(mix(bright, mist, 0.4), 1.6);
  const [rays, lanes] = [[], []];
  const rayLight = new ShaderMaterial({ // strong at the lamp, nothing at the end, and no hard edge
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
    uniforms: { tone: { value: mix(mist, bright, 0.25).multiplyScalar(0.16) } },
    vertexShader: 'varying vec2 spot; varying vec3 facing; varying vec3 seen; void main() { spot = uv; facing = normalMatrix * normal; vec4 at = modelViewMatrix * vec4(position, 1.0); seen = at.xyz; gl_Position = projectionMatrix * at; }',
    fragmentShader: `uniform vec3 tone; varying vec2 spot; varying vec3 facing; varying vec3 seen;
      void main() { gl_FragColor = vec4(tone * pow(max(0.0, 1.0 - spot.y), 1.6) * pow(abs(dot(normalize(facing), normalize(seen))), 2.5), 1.0); }`, // max: just past the end, pow would give no number, which the glow spreads as a black disc
  });
  const rayShape = new CylinderGeometry(2.4, 0.15, 34, 20, 1, true).translate(0, 17, 0);
  const laneShape = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(Array.from({ length: 22 }, (_, n) => [(n - 11) * GAP + 3 * dice(n, 21), 0.4 * dice(n, 22), 0.8 * dice(n, 23)]).flat(), 3));
  const [headlights, taillights] = [mist, bright].map((value) => new PointsMaterial({ map: haloTexture(), color: value, size: 0.95, transparent: true, blending: AdditiveBlending, depthWrite: false }));
  const air = new Group(); // specks of dust, bright in the lamps
  const float = floatingLights(air, 12, 46, mist, 0.07, 0.55);
  if (floating) scene.background = null;
  else scene.add(air, sunset({ high: 0.5, side: -0.2 }));

  let tops = [];
  // Light left on the ground by whoever slides, and rings that spread where someone lands or reaches the goal.
  const marks = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: haloTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }), MARKS);
  const [spots, ages, spotted] = [new Matrix4(), new Float32Array(MARKS), new Color()];
  for (let n = 0; n < MARKS; n++) {
    marks.setMatrixAt(n, spots.makeScale(0, 0, 0));
    marks.setColorAt(n, spotted.set(0));
  }
  marks.instanceMatrix.setUsage(DynamicDrawUsage);
  marks.instanceColor.setUsage(DynamicDrawUsage);
  marks.frustumCulled = false;
  scene.add(marks);
  const [trail, dust] = [mix(bright, mist, 0.25).multiplyScalar(0.55), mix(mist, steel, 0.4)];
  let nextMark = 0;
  const ring = new RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
  const waves = Array.from({ length: WAVES }, () => {
    const wave = new Mesh(ring, new MeshBasicMaterial({ transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }));
    wave.visible = false;
    scene.add(wave);
    return Object.assign(wave, { age: 1, size: 1, power: 1 });
  });
  let nextWave = 0;
  // One laser for each sensor: a line to the spot it found, with a dot there, or a short gray one.
  const [lasers, dots] = [new CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0), new SphereGeometry(0.07, 12, 8)].map((shape) => {
    const mesh = new InstancedMesh(shape, new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }), LASERS);
    for (let n = 0; n < LASERS; n++) mesh.setColorAt(n, bright);
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  const [lost, from, to, turn, size] = [mix(steel, ink, 0.3), new Vector3(), new Vector3(), new Quaternion(), new Vector3()];
  function shoot([x, y, z], sensors) {
    lasers.visible = dots.visible = sensors.length > 0;
    sensors.forEach(({ way, at }, n) => {
      from.set(x + way[0] * BODY * 0.6, y + BODY / 2, z + way[1] * BODY * 0.6);
      if (at) to.set(...at).sub(from);
      else to.set(way[0], 0, way[1]).multiplyScalar(0.7);
      const long = to.length();
      const thick = at ? 0.02 : 0.012;
      turn.setFromUnitVectors(UP, to.divideScalar(long || 1));
      lasers.setMatrixAt(n, spots.compose(from, turn, size.set(thick, long, thick)));
      lasers.setColorAt(n, at ? bright : lost);
      if (at) spots.makeTranslation(...at);
      else spots.makeScale(0, 0, 0);
      dots.setMatrixAt(n, spots);
    });
    lasers.count = dots.count = sensors.length;
    lasers.instanceMatrix.needsUpdate = lasers.instanceColor.needsUpdate = dots.instanceMatrix.needsUpdate = true;
  }

  function spread(x, y, z, value, size, power) {
    const wave = waves[nextWave++ % WAVES];
    wave.position.set(x, y + 0.03, z);
    wave.material.color.copy(value);
    Object.assign(wave, { age: 0, size, power, visible: true });
  }

  // What makes a cube look alive: it stretches when it jumps, flattens when it lands, leans when it speeds up, blinks.
  function live(body, [x, y, z], elapsed) {
    const time = Math.max(4, elapsed) / 1000;
    const { was } = body;
    const [vx, vy, vz] = [(x - was[0]) / time, (y - was[1]) / time, (z - was[2]) / time];
    was[0] = x;
    was[1] = y;
    was[2] = z;
    if (Math.abs(vx) + Math.abs(vy) + Math.abs(vz) > 40) { // put somewhere else: the camera goes there at once
      eye = null;
      return;
    }
    if (body.vy < -1.2 && vy > -0.4) { // it lands
      body.bounce = 0.55 * body.vy;
      spread(x, y, z, dust, 0.55 + 0.1 * Math.min(5, -body.vy), 0.35);
    }
    const wanted = Math.min(0.14, Math.abs(vy) * 0.03);
    body.bounce += ((wanted - body.stretch) * 260 - body.bounce * 17) * Math.min(0.03, time);
    body.stretch = Math.max(-0.28, Math.min(0.2, body.stretch + body.bounce * Math.min(0.03, time)));
    body.scale.set(1 - 0.5 * body.stretch, 1 + body.stretch, 1 - 0.5 * body.stretch);
    const share = 1 - Math.exp(-elapsed / 110);
    body.vx += (vx - body.vx) * share; // smoothed: what is left is the acceleration
    body.vz += (vz - body.vz) * share;
    const [cos, sin] = [Math.cos(body.rotation.y), Math.sin(body.rotation.y)];
    const [ax, az] = [vx - body.vx, vz - body.vz];
    body.rotation.z += (Math.max(-0.2, Math.min(0.2, -0.09 * (ax * cos - az * sin))) - body.rotation.z) * share;
    body.rotation.x += (Math.max(-0.2, Math.min(0.2, 0.09 * (ax * sin + az * cos))) - body.rotation.x) * share;
    body.vy = vy;
    body.blink -= elapsed;
    if (body.blink < 0) body.blink = 1800 + 3200 * Math.random();
    body.look.scale.y = body.blink < 130 ? 0.12 : 1;
    const speed = Math.sqrt(vx * vx + vz * vz);
    body.slid += speed * time;
    if (Math.abs(vy) < 0.05 && speed > 0.8 && body.slid > 0.16) {
      body.slid = 0;
      const n = nextMark++ % MARKS;
      ages[n] = 1;
      marks.setMatrixAt(n, spots.makeScale(0.62, 1, 0.62).setPosition(x, y + 0.012, z));
      marks.instanceMatrix.needsUpdate = true;
    }
  }

  let place = new Group();
  const clouds = [];
  let middle = [0, 0, 0, 10, 10]; // x, y, z, width and depth of all there is to see
  let closed = false;
  let eye = null;

  function setPlace({ blocks, room }) {
    place.traverse((part) => part.isMesh && part.geometry.dispose());
    place.removeFromParent();
    place = new Group();
    scene.add(place);
    clouds.length = rays.length = lanes.length = 0;
    closed = Boolean(room);
    eye = null;
    goalKnown = caught = false;
    solid(place, slab, blocks.map(plateBox));
    solid(place, rim, blocks.flatMap(([x0, , z0, x1, y1, z1], n) => frame(x0 + RIM / 2, y1, z0 + RIM / 2, x1 - RIM / 2, z1 - RIM / 2, RIM).map((bar) => plate(bar, 1, 1, 1, n))), false);
    tops = blocks;
    const ends = [0, 1, 2].map((axis) => [Math.min(...blocks.map((block) => block[axis])), Math.max(...blocks.map((block) => block[axis + 3]))]);
    const [[left, right], [low, high], [back, near]] = ends;
    middle = room
      ? [(room[0] + room[2]) / 2, 0.5, (room[1] + room[3]) / 2, room[2] - room[0], room[3] - room[1]]
      : [(left + right) / 2, (low + high) / 2, (back + near) / 2, right - left, near - back];
    if (closed) {
      buildRoom(room);
      if (!floating) buildCity(room[0], room[2], room[1], room[3], -2);
      return;
    }
    buildKeels(blocks);
    buildCity(left, right, back, near, low);
  }

  // Above the void, each platform gets narrower below, and floats on a light.
  function buildKeels(blocks) {
    solid(place, keel, blocks.flatMap(([x0, y0, z0, x1, , z1]) => {
      const [wide, deep, x, z] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2];
      const tall = 0.2 * Math.min(wide, deep);
      const piece = (above, below, from, high) => new CylinderGeometry(above * Math.SQRT1_2, below * Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).scale(wide, high, deep).translate(x, y0 - from - high / 2, z);
      return [piece(0.86, 0.5, 0, tall), piece(0.42, 0.34, tall, 0.12)];
    }));
    solid(place, engine, blocks.map(([x0, y0, z0, x1, , z1]) => {
      const [wide, deep] = [0.3 * (x1 - x0), 0.3 * (z1 - z0)];
      return new BoxGeometry(wide, 0.05, deep).translate((x0 + x1) / 2, y0 - 0.2 * Math.min(x1 - x0, z1 - z0) - 0.13, (z0 + z1) / 2);
    }), false);
  }

  // Towers rise from the mist far below, so that the void looks deep. A room stands on top of the highest one.
  function buildCity(left, right, back, near, low) {
    const towers = Array.from({ length: TOWERS }, (_, n) => {
      const [wide, deep, up] = [2 + 3 * dice(n, 1), 2 + 3 * dice(n, 2), low - 7 - 13 * dice(n, 3)];
      const x = left - 20 + ((n + dice(n, 4)) / TOWERS) * (right - left + 40);
      const z = back - 30 + dice(n, 5) * (near - back + 44);
      return [x, low - 40, z, x + wide, up, z + deep];
    }).filter(([x0, , z0, x1, , z1]) => !closed || x1 < left - 2 || x0 > right + 2 || z1 < back - 2 || z0 > near + 2);
    // Each narrows toward its top, and has a parapet, machines and a mast on its roof.
    const masts = [];
    solid(place, tower, towers.flatMap(([x0, y0, z0, x1, top, z1], n) => {
      const [wide, deep] = [x1 - x0, z1 - z0];
      const blocks = [[x0, y0, z0, x1, top, z1]];
      const steps = Math.floor(3 * dice(n, 14));
      let roof = blocks[0];
      for (let k = 0; k < steps; k++) {
        const [a, , b, c, up, d] = roof;
        const [dx, dz] = [wide * (0.08 + 0.1 * dice(n, 15 + k)), deep * (0.08 + 0.1 * dice(n, 17 + k))];
        roof = [a + dx, up, b + dz, c - dx, up + 1.2 + 2 * dice(n, 19 + k), d - dz];
        blocks.push(roof);
      }
      const [a, , b, c, up, d] = roof;
      const [w, h] = [c - a, d - b];
      blocks.push(...blocks.flatMap(([e, , f, g, y, i]) => [ // parapets
        [e, y, f, g, y + 0.14, f + 0.09], [e, y, i - 0.09, g, y + 0.14, i], [e, y, f, e + 0.09, y + 0.14, i], [g - 0.09, y, f, g, y + 0.14, i],
      ]));
      const [x, z] = [a + w * (0.2 + 0.2 * dice(n, 6)), b + h * (0.2 + 0.2 * dice(n, 7))];
      blocks.push([x, up, z, x + 0.35 * w, up + 0.4 + 0.5 * dice(n, 8), z + 0.3 * h]); // the lift
      for (let k = 0; k < 3; k++) blocks.push([c - 0.5 - 0.42 * k, up, d - 0.6, c - 0.2 - 0.42 * k, up + 0.22, d - 0.25]); // fans
      blocks.push([a + 0.3, up + 0.05, d - 0.45, a + 0.3 + 0.35 * w, up + 0.15, d - 0.35]); // a pipe
      const tall = 1.2 + 1.8 * dice(n, 9);
      blocks.push([x + 0.1, up, z + 0.32 * h, x + 0.17, up + tall, z + 0.32 * h + 0.07]);
      masts.push([x + 0.135, up + tall + 0.05, z + 0.32 * h + 0.035]);
      return blocks.map((block) => plateBox(block, n));
    }), false);
    solid(place, beacon, masts.map(([x, y, z]) => new SphereGeometry(0.09, 8, 6).translate(x, y, z)), false);
    // Searchlights turn slowly, and lights travel between the towers.
    for (let n = 0; n < 4; n++) {
      const ray = new Mesh(rayShape, rayLight);
      ray.position.set(left - 6 + ((n + 0.5) / 4) * (right - left + 12) + (closed ? (n < 2 ? -8 : 8) : 0), low - 22, back - 6 + dice(n, 12) * 8);
      place.add(ray);
      rays.push(ray);
    }
    for (let n = 0; n < LANES; n++) {
      const lane = new Points(laneShape, n % 2 ? headlights : taillights);
      lane.position.set((left + right) / 2, low - 8 - 1.7 * n, back - 14 + (n / LANES) * (near - back + 26));
      lane.frustumCulled = false;
      place.add(lane);
      lanes.push(lane);
    }
    for (let n = 0; n < CLOUDS; n++) {
      const puff = new Sprite(cloud);
      puff.scale.setScalar(22 + 16 * Math.random());
      puff.position.set(left - 8 + Math.random() * (right - left + 16), low - 9 - 6 * Math.random(), back - 10 + Math.random() * (near - back + 16));
      place.add(puff);
      clouds.push(puff);
    }
  }

  // Four walls. The one before the camera is made of glass.
  function buildRoom([x0, z0, x1, z1, high]) {
    const ground = plate(new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), x1 - x0, 0, z1 - z0);
    solid(place, floor, [ground]).castShadow = false;
    const [l, r, b, f] = [x0 - WALL, x1 + WALL, z0 - WALL, z1 + WALL];
    if (floating) buildKeels([[l, -0.7, b, r, 0, f]]);
    else solid(place, tower, [plateBox([l + 0.5, -42, b + 0.5, r - 0.5, -0.7, f - 0.5], 7)], false);
    solid(place, slab, [plateBox([l - 0.35, -0.7, b - 0.35, r + 0.35, -0.3, f + 0.35])]);
    solid(place, wall, [[x0, -0.3, b, x1, high, z0], [l, -0.3, z0, x0, high, z1], [x1, -0.3, z0, r, high, z1], [l, -0.3, z1, r, 0.12, f]].map(plateBox));
    const posts = [];
    for (const x of [l - 0.06, x1 - 0.06]) for (const z of [b - 0.06, z1 - 0.06]) posts.push(box(x, -0.3, z, x + WALL + 0.12, high + 0.08, z + WALL + 0.12));
    const ribs = (from, to) => Array.from({ length: Math.round((to - from) / 2) - 1 }, (_, n) => from + ((n + 1) * (to - from)) / Math.round((to - from) / 2));
    for (const x of ribs(x0, x1)) posts.push(box(x - 0.09, 0, z0, x + 0.09, high, z0 + 0.06));
    for (const z of ribs(z0, z1)) posts.push(box(x0, 0, z - 0.09, x0 + 0.06, high, z + 0.09), box(x1 - 0.06, 0, z - 0.09, x1, high, z + 0.09));
    posts.push(box(x0, 0, z0, x1, 0.14, z0 + 0.08), box(x0, 0, z0, x0 + 0.08, 0.14, z1), box(x1 - 0.08, 0, z0, x1, 0.14, z1)); // skirting
    solid(place, post, posts);
    const up = high - 0.3;
    const [hoods, tubes] = [[], []]; // a lamp per panel
    const middles = (from, to) => { const count = Math.round((to - from) / 2); return Array.from({ length: count }, (_, n) => from + ((n + 0.5) * (to - from)) / count); };
    for (const x of middles(x0, x1)) {
      hoods.push(box(x - 0.4, up, z0, x + 0.4, up + 0.09, z0 + 0.24));
      tubes.push(box(x - 0.34, up - 0.03, z0 + 0.05, x + 0.34, up, z0 + 0.2));
    }
    for (const z of middles(z0, z1)) for (const [x, way] of [[x0, 1], [x1, -1]]) {
      const across = (from, to) => [Math.min(x + way * from, x + way * to), Math.max(x + way * from, x + way * to)];
      const [[a, c], [d, e]] = [across(0, 0.24), across(0.05, 0.2)];
      hoods.push(box(a, up, z - 0.4, c, up + 0.09, z + 0.4));
      tubes.push(box(d, up - 0.03, z - 0.34, e, up, z + 0.34));
    }
    // Cabinets, pipes and lamps on corners.
    const [gear, leds] = [[], []];
    middles(x0, x1).forEach((x, n) => {
      if (dice(n, 31) < 0.55) {
        gear.push(box(x - 0.34, 1.12, z0, x + 0.1, 1.72, z0 + 0.13), box(x - 0.3, 1.16, z0 + 0.13, x + 0.06, 1.68, z0 + 0.145));
        for (let k = 0; k < 3; k++) leds.push(box(x - 0.25 + 0.09 * k, 1.56, z0 + 0.14, x - 0.2 + 0.09 * k, 1.61, z0 + 0.155));
      } else for (const dx of [-0.25, -0.05]) gear.push(new CylinderGeometry(0.045, 0.045, 1.7, 10).translate(x + dx, 1.9 - 0.85 + 0.1, z0 + 0.07));
    });
    for (const [x, way] of [[x0, 1], [x1, -1]]) for (const y of [0.3, 0.44]) gear.push(new CylinderGeometry(0.05, 0.05, z1 - z0, 10).rotateX(Math.PI / 2).translate(x + 0.13 * way, y, (z0 + z1) / 2));
    for (const x of [x0 - WALL / 2, x1 + WALL / 2]) for (const z of [z0 - WALL / 2, z1 + WALL / 2]) leds.push(box(x - 0.12, high + 0.08, z - 0.12, x + 0.12, high + 0.13, z + 0.12));
    solid(place, post, [...hoods, ...gear]);
    solid(place, beacon, leds, false);
    solid(place, strip, tubes, false);
    solid(place, glass, [box(x0, 0.12, z1 + 0.14, x1, high, z1 + 0.16)], false);
    solid(place, edge, [box(x0, high - 0.02, z1 + 0.13, x1, high + 0.02, z1 + 0.17)], false);
  }

  function shineOn(x, y, z, deep) {
    const now = performance.now() / 1000;
    if (closed) {
      const [mx, , mz] = middle;
      key.position.set(mx - 7 + 1.6 * Math.sin(now * 0.13), 17, mz + 2.5 + 1.2 * Math.cos(now * 0.1));
      key.target.position.set(mx + 0.5 + 1.2 * Math.sin(now * 0.13), 0, mz + 0.5);
      key.angle = Math.atan((0.62 * deep) / 18);
      key.intensity = 6.8;
    } else {
      key.position.set(x - 3, y + 13, z + 4);
      key.target.position.set(x, y, z);
      key.angle = 0.34;
      key.intensity = 6;
    }
    key.map = closed ? panes : disc;
  }

  const [toward, along, across] = [new Vector3(), new Vector3(), new Vector3()];
  // The sun follows the camera by whole dots of its shadow, or the edges of the shadows would tremble.
  function light(x, y, z) {
    toward.set(-4.5, 13, 3.5);
    along.crossVectors(UP, toward).normalize();
    across.crossVectors(toward, along).normalize();
    const step = 24 / 2048;
    const [a, b] = [along, across].map((axis) => axis.x * x + axis.y * y + axis.z * z).map((value, n) => Math.round(value / step) * step - value);
    sun.target.position.set(x, y, z).addScaledVector(along, a).addScaledVector(across, b);
    sun.position.copy(sun.target.position).add(toward);
    front.position.set(x + 5, y + 6, z + 12);
    front.target.position.set(x, y, z);
  }

  const [grass, stone] = [floor.color.clone(), mix(ink, steel, 0.16)]; // the floor of puzzles, and of chases

  function draw({ players: list, crates = [], goal = null, pressed, elapsed = 16, whole = false, close = false, sensors = [] }) {
    shoot(list[0]?.at ?? [0, 0, 0], sensors);
    for (const [kind, body] of Object.entries(players)) {
      const player = list.find((one) => one.kind === kind);
      body.visible = Boolean(player);
      if (!player) continue;
      body.position.set(...player.at);
      const [bx, by, bz] = player.holds && player.block ? player.block.map((value, axis) => value - player.at[axis]) : [0, BODY, 0];
      const ahead = Math.sqrt(bx * bx + bz * bz);
      const [x, z] = ahead > 0.15 ? [bx, bz] : player.way ?? [0, 0];
      body.reach(ahead, by);
      if (Math.abs(x) + Math.abs(z) > 0.05) { // it turns to where it heads, by the shorter side
        const gap = Math.atan2(-z, x) - body.rotation.y;
        body.rotation.y += Math.atan2(Math.sin(gap), Math.cos(gap)) * (1 - Math.exp(-elapsed / 90));
      }
      live(body, player.at, elapsed);
      body.busy.visible = Boolean(player.holds);
      body.free.visible = !player.holds;
    }
    pool.forEach((sort, cargo) => {
      const wanted = crates.filter((crate) => Boolean(crate.cargo) === Boolean(cargo));
      sort.forEach((crate, n) => {
        crate.visible = n < wanted.length;
        if (crate.visible) crate.position.set(...wanted[n].at);
      });
    });
    for (let n = 0; n < MARKS; n++) {
      if (!ages[n]) continue;
      ages[n] = Math.max(0, ages[n] - elapsed / 900);
      marks.setColorAt(n, spotted.copy(trail).multiplyScalar(ages[n] * ages[n]));
      marks.instanceColor.needsUpdate = true;
    }
    for (const wave of waves) {
      if (!wave.visible) continue;
      wave.age += elapsed / 520;
      wave.visible = wave.age < 1;
      wave.scale.setScalar(wave.size * (0.3 + 0.7 * (1 - (1 - wave.age) ** 3)));
      wave.material.opacity = wave.power * Math.max(0, 1 - wave.age) ** 1.5;
    }
    const [cat, mouse] = [players.cat, players.mouse];
    floor.color.copy(cat.visible ? stone : grass);
    const touch = cat.visible && mouse.visible && cat.position.distanceToSquared(mouse.position) < 0.75;
    if (touch && !caught) spread(mouse.position.x, mouse.position.y, mouse.position.z, bright, 2.2, 1);
    caught = touch;
    goalMark.visible = Boolean(goal);
    if (goal) {
      const { x: gx, y: gy, z: gz } = goalMark.position;
      const near = goalKnown && list[0] && Math.abs(list[0].at[0] - gx) + Math.abs(list[0].at[2] - gz) < 2.5;
      if (!closed && near && (gx !== goal[0] || gz !== goal[2])) spread(gx, gy, gz, bright, 1.7, 1); // reached: the next one shows
      if (pressed && !wasPressed) spread(goal[0], goal[1], goal[2], bright, 1.7, 1);
      goalMark.position.set(...goal);
      guide.position.set(goal[0], goal[1] + 4.5, goal[2]);
      guide.target.position.set(...goal);
      goalKnown = true;
    }
    guide.intensity = goal ? (pressed === false ? 20 : 34) + 30 * push : 0;
    wasPressed = Boolean(pressed);
    pond.opacity = (pressed === false ? 0.12 : 0.3) + 0.4 * push + 0.05 * Math.sin(performance.now() / 500);
    button.visible = pressed !== undefined;
    push += (Number(Boolean(pressed)) - push) * (1 - Math.exp(-elapsed / 80));
    pedal.position.y = 0.05 - 0.1 * push;
    lamp.emissiveIntensity = 0.04 + 1.3 * push;
    outline.emissiveIntensity = 1.3 + 1.5 * push;
    beam.opacity = 0.34 + 0.3 * push;
    reached.value = closed ? 1e3 : tops.findIndex(([x0, , z0, x1, y1, z1]) => goal && Math.abs(y1 - goal[1]) < 0.3 && goal[0] > x0 && goal[0] < x1 && goal[2] > z0 && goal[2] < z1);
    for (const puff of clouds) puff.position.x += elapsed * 0.00012;
    const now = performance.now() / 1000;
    rays.forEach((ray, n) => ray.rotation.set(0.3 * Math.sin(now * 0.17 + 2 * n), 0, 0.42 * Math.sin(now * 0.23 + 1.7 * n)));
    lanes.forEach((lane, n) => { lane.position.x = middle[0] + (n % 2 ? 1 : -1) * ((now * (2.2 + 0.4 * n)) % GAP); });

    const aspect = canvas.clientWidth / canvas.clientHeight || 1;
    const [mx, my, mz, broad, deep] = middle;
    const [x, y, z] = list[0]?.at ?? [mx, my, mz];
    // How wide the picture is, in meters, around the point it looks at.
    const total = Math.max(closed ? broad + 4 : broad * 1.2 + 3, (deep * (closed ? 0.98 : 0.95) + 3) * aspect);
    let wanted = [mx, my, mz, total];
    if (!whole && closed) { // closer to the players and what they aim at, without ever losing the room
      const seen = [...list, ...crates.filter((crate) => crate.cargo)].map((one) => one.at);
      if (goal) seen.push(goal);
      const [x0, x1, z0, z1] = [0, 2].flatMap((axis) => [Math.min(...seen.map((at) => at[axis])), Math.max(...seen.map((at) => at[axis]))]);
      const tight = Math.max((close ? 0.4 : CLOSEST) * total, Math.min(total, Math.max(x1 - x0 + (close ? 4 : 8), (z1 - z0 + (close ? 4 : 7)) * aspect)));
      const part = Math.min(1, 1.3 * (1 - tight / total));
      wanted = [mx + part * ((x0 + x1) / 2 - mx), my, mz + part * ((z0 + z1) / 2 - mz), tight];
    } else if (!whole) wanted = [x, y, z, 10 * Math.max(1, aspect * 0.75)];
    const share = 1 - Math.exp(-elapsed / (closed ? 900 : 300));
    eye = eye && !whole ? eye.map((value, n) => value + (wanted[n] - value) * share) : wanted;
    const [ex, ey, ez, wide] = eye;
    const far = wide / 2 / aspect / Math.tan((camera.fov * Math.PI) / 360);
    toward.set(closed ? 0 : -0.14, closed ? 0.8 : 0.62, closed ? 0.6 : 0.77);
    camera.up.copy(UP);
    camera.position.set(ex, ey, ez).addScaledVector(toward, far);
    camera.lookAt(ex, ey, ez);
    Object.assign(scene.fog, closed ? { near: far + 9, far: far + 58 } : { near: far * 1.05, far: far * 1.05 + 48 });
    light(ex, ey, ez);
    air.position.set(ex - 6, (closed ? 0 : ey) + 0.4, ez - 6);
    float();
    shineOn(ex, ey, ez, Math.max(broad, deep));
    render(canvas);
  }

  return { setPlace, draw, world: scene };
}
