// OMEXOM NDT: the tubes of a heat exchanger seen from their openings, from one edge of the picture to the other. A small
// flying robot with one eye looks into them one by one. Each time its autofocus hunts, then locks: four corners overshoot,
// settle on the tube and turn green, while the light of its lamps gathers there. It leaves a dot of paint next to the tube.
import { BackSide, CircleGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, Quaternion, RingGeometry, Shape, ShapeGeometry, SphereGeometry, SpotLight, TorusGeometry, Vector2, Vector3 } from 'three';
import { box, crowd, merged, plant } from '../../demos/parts.js';
import { color, drawnTexture, ray, worn } from '../../demos/scene.js';
import { add, ease, mix, paint } from './parts.js';

const [COLUMNS, ROWS] = [29, 25]; // more than the picture can show, so that it has no edge
const [OUTER, INNER, HIGH] = [0.33, 0.255, 0.3]; // tubes are 1 apart, which leaves room for the frames
const FRAME = 0.84; // side of the frame around a tube
const EACH = 0.72; // seconds for one tube
const LOCK = 0.7; // share of it when the focus is right
const TURN = 2.4; // at the end of a row, a look at us
const HOME = 3.5; // from the last tube back to the first
const TRAIL = 10; // tubes that still glow behind

export const still = 27.8;
export const size = 20;
export const light = { bloom: 0.25, daylight: 0.6, vignette: 0.55 };

// The four corners of a square of side 1, lying flat.
const corners = (long, wide) => merged([-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [
  box(long, wide, wide, x * (0.5 - long / 2), 0, z * (0.5 - wide / 2)),
  box(wide, wide, long, x * (0.5 - wide / 2), 0, z * (0.5 - long / 2)),
])));

// Shades each point of a shape: 1 keeps its color, 0 is black.
function shaded(geometry, shade) {
  const { position } = geometry.attributes;
  const values = [];
  for (let n = 0; n < position.count; n++) values.push(...Array(3).fill(shade(position.getX(n), position.getY(n), position.getZ(n))));
  return geometry.setAttribute('color', new Float32BufferAttribute(values, 3));
}

// A tube and its weld, cut open: up the outside, over the edge, then down inside until it is too dark to see.
function tube() {
  const outline = [[0.43, 0], [0.42, 0.035], [0.385, 0.065], [0.35, 0.1], [OUTER, 0.115], [OUTER, HIGH - 0.02], [OUTER - 0.02, HIGH], [INNER + 0.015, HIGH], [INNER, HIGH - 0.02], [INNER, 0.05], [INNER, -0.35], [INNER, -1.3]];
  const shape = new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 40);
  const { position } = shape.attributes;
  // The weld was laid drop after drop.
  for (let n = 0; n < position.count; n++) {
    const [x, y, z] = [position.getX(n), position.getY(n), position.getZ(n)];
    if (y > 0.11 || y < 0.01) continue;
    const swell = 1 + 0.028 * Math.sin(Math.atan2(z, x) * 13) + 0.02 * Math.sin(Math.atan2(z, x) * 3);
    position.setXYZ(n, x * swell, y * (1 + 6 * (swell - 1)), z * swell);
  }
  shape.computeVertexNormals();
  return shaded(shape, (x, y, z) => {
    const inside = Math.hypot(x, z) < INNER + 0.01;
    if (inside) return y > HIGH - 0.03 ? 0.7 : Math.max(0.01, 0.4 * Math.exp((y - HIGH) * 4.5));
    return y < 0.11 ? 0.5 + 2.2 * y : 0.75 + 0.25 * (y / HIGH);
  });
}

// The plate around a tube, darker against the weld.
function tile() {
  const square = new Shape([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, y]) => new Vector2(x, y)));
  const hole = (radius) => new Shape().absarc(0, 0, radius, 0, 2 * Math.PI, true);
  square.holes.push(hole(0.48));
  const ring = new RingGeometry(0.3, 0.48, 24, 2);
  return shaded(merged([new ShapeGeometry(square, 24), ring]).rotateX(-Math.PI / 2), (x, y, z) => Math.min(1, 0.45 + 0.55 * Math.max(0, (Math.hypot(x, z) - 0.38) / 0.14)));
}

// Water that stayed on the plate: dark and shiny, with a pale edge where it dried. Uses the noise of worn().
function wet(material) {
  const { onBeforeCompile } = material;
  const key = `wet ${material.customProgramCacheKey()}`; // the plate and the robot have stains of different sizes
  material.onBeforeCompile = (shader) => {
    onBeforeCompile(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('float stain =', `float water = 0.9 * broad + 0.1 * small;
        float pool = smoothstep(0.605, 0.625, water);
        float gaps = smoothstep(0.42, 0.62, texture2D(drift, stainSpot * 3.7).r); // the edge stops here and there
        float edge = smoothstep(0.545, 0.6, water + 0.05 * (small - 0.5)) * (1.0 - smoothstep(0.6, 0.625, water)) * gaps;
        diffuseColor.rgb *= 1.0 - 0.5 * pool + 0.35 * edge;
        float stain =`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, pool);');
  };
  material.customProgramCacheKey = () => key;
  return material;
}

// Dull rust, on some tubes much more than on others.
function rusty(material) {
  const { onBeforeCompile } = material;
  material.onBeforeCompile = (shader) => {
    onBeforeCompile(shader);
    shader.vertexShader = `varying float age;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nage = pow(fract(float(gl_InstanceID) * 0.7548), 4.0);')}`;
    shader.fragmentShader = `varying float age;\n${shader.fragmentShader
      .replace('float stain =', `float rust = smoothstep(0.72 - 0.42 * age, 0.8 - 0.35 * age, 0.5 * broad + 0.5 * small);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.33, 0.255, 0.21), rust);
        float stain =`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, rust);\nmetalnessFactor *= 1.0 - 0.8 * rust;')}`;
  };
  material.customProgramCacheKey = () => 'rusty';
  return material;
}

// What the workers wrote next to a tube, with a marker: lines through points, on a square of side 10.
const NOTES = [
  [[[2, 6], [4, 8], [8, 2]]],
  [[[2, 2], [8, 8]], [[8, 2], [2, 8]]],
  [[[1, 3], [3, 2], [3, 8]], [[5, 2], [9, 2], [6, 8]]],
  [[[8, 2], [3, 2], [3, 5], [7, 5], [7, 8], [2, 8]]],
  [[[5, 5], [3, 3], [5, 1.5], [7, 3], [3, 7], [5, 8.5], [7, 7], [5, 5]]],
  [[[4, 2], [1, 6], [2, 8], [4, 7], [3, 5], [1, 6]], [[6, 3], [8, 2], [8, 8]]],
  [[[1, 2], [1, 5], [4, 5]], [[4, 2], [4, 8]], [[6, 3], [8, 2], [9, 4], [6, 8], [9, 8]]],
];
const note = (strokes) => drawnTexture(64, (ctx) => {
  Object.assign(ctx, { strokeStyle: '#fff', lineWidth: 6, lineCap: 'round', lineJoin: 'round' });
  for (const stroke of strokes) {
    ctx.beginPath();
    for (const [x, y] of stroke) ctx.lineTo(x * 6.4, y * 6.4);
    ctx.stroke();
  }
});

export function create({ scene, camera, look }) {
  const middle = size / 2;
  const [sun, green, steel, sky, night, ink, apple] = ['--sun', '--green', '--steel', '--sky', '--night', '--ink', '--apple'].map(color);
  scene.background = ink;
  camera.aspect = 1.6; // the shape of the picture, needed now to know which tubes are in it
  camera.updateProjectionMatrix();
  look(middle, middle, 17, 0.55);
  camera.updateMatrixWorld();

  const warm = apple.clone().lerp(new Color(1, 0.62, 0.3), 0.36); // an old bulb
  // The lamp of the workshop is on the left: long shadows, and less and less light away from it.
  const workshop = new SpotLight(warm, 640, 0, 1.1, 1);
  workshop.position.set(middle - 14, 8.5, middle + 1);
  workshop.target.position.set(middle - 2, 0, middle);
  scene.add(workshop, workshop.target);
  const day = scene.children.find(({ isDirectionalLight }) => isDirectionalLight);
  day.position.set(middle - 10, 7.5, middle - 3);
  day.intensity = 3.4;
  day.color.copy(warm);
  day.shadow.radius = 1.5;
  scene.children.find(({ isHemisphereLight }) => isHemisphereLight).intensity = 0.12;
  scene.environmentIntensity = 0.15;

  const spots = Array.from({ length: COLUMNS * ROWS }, (_, n) => {
    const row = Math.floor(n / COLUMNS);
    return { x: middle + (n % COLUMNS) - (COLUMNS - 1) / 2, z: middle + row - (ROWS - 1) / 2, row };
  }).map((spot) => {
    const { x: across, y: up } = new Vector3(spot.x, HIGH, spot.z).project(camera);
    return { ...spot, across: Math.abs(across), up: Math.abs(up), turn: Math.random() * 6.3, shade: new Color().setScalar(0.4 + 0.75 * Math.random() ** 0.7) };
  }).filter(({ across, up }) => across < 1.12 && up < 1.14);

  // The plate is a single shape, so that its stains go on from one tube to the next.
  const bare = { metalness: 0.85, vertexColors: true };
  const ground = merged(spots.map(({ x, z }) => tile().translate(x, 0, z)));
  add(scene, ground, wet(worn(paint(steel.clone().lerp(night, 0.35), { ...bare, metalness: 0.4, roughness: 0.55 }), 5, 0.003))).castShadow = false;
  add(scene, new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), paint(ink, { roughness: 1 }), middle, -1.3, middle).castShadow = false;
  plant(scene, tube(), rusty(worn(paint(sky.clone().lerp(apple, 0.25), { ...bare, roughness: 0.46, side: DoubleSide }), 1.4, 0.004)), spots);
  // The most rusted ones stain the plate: a soft ring around the weld, and a few short runs.
  const runs = drawnTexture(128, (ctx) => {
    const ring = ctx.createRadialGradient(64, 64, 34, 64, 64, 57);
    [[0, 0.9], [0.4, 0.55], [1, 0]].forEach(([at, power]) => ring.addColorStop(at, `rgb(255 255 255 / ${power})`));
    ctx.fillStyle = ring;
    ctx.fillRect(0, 0, 128, 128);
    for (const [angle, far] of [[0.2, 63], [0.5, 60], [2.6, 62]]) {
      const run = ctx.createLinearGradient(64, 64, 64 + far * Math.cos(angle), 64 + far * Math.sin(angle));
      [[0.6, 0.8], [1, 0]].forEach(([at, power]) => run.addColorStop(at, `rgb(255 255 255 / ${power})`));
      Object.assign(ctx, { strokeStyle: run, lineWidth: 5, lineCap: 'round' });
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + far * Math.cos(angle), 64 + far * Math.sin(angle));
      ctx.stroke();
    }
  });
  plant(scene, new RingGeometry(0.4, 0.75, 40).rotateX(-Math.PI / 2), paint(steel.clone().multiply(new Color(0.33, 0.255, 0.21)), { map: runs, transparent: true, opacity: 0.85, depthWrite: false, roughness: 0.95 }),
    spots.filter((_, n) => ((n * 0.7548) % 1) ** 4 > 0.25).map(({ x, z, turn }) => ({ x, y: 0.006, z, turn }))); // the same ones as in rusty()
  // A few are out of service: closed for good by a plug welded on top.
  const plug = shaded(new LatheGeometry([[INNER, 0], [INNER - 0.02, 0.035], [0.17, 0.045], [0.15, 0.03], [0.05, 0.03], [0.04, 0.01], [0, 0.01]].map(([x, y]) => new Vector2(x, y)), 28), (x, y) => 0.45 + 12 * y);
  plant(scene, plug, worn(paint(steel.clone().lerp(night, 0.35), { ...bare, roughness: 0.45 }), 0.9, 0.004), spots.filter((spot) => (spot.plugged = Math.random() < 0.025)).map(({ x, z, turn }) => ({ x, y: HIGH - 0.03, z, turn })));
  const written = spots.filter(() => Math.random() < 0.1);
  NOTES.forEach((strokes, kind) => plant(scene, new PlaneGeometry(0.34, 0.34).rotateX(-Math.PI / 2), paint(apple, { map: note(strokes), transparent: true, opacity: 0.8, depthWrite: false }),
    written.filter((_, n) => n % NOTES.length === kind).map(({ x, z, turn }) => ({ x: x + 0.55, y: 0.008, z: z + 0.55, turn: 0.1 * (turn - 3) }))));
  // Their shadows come from a simpler shape, in the middle of the steel, which is not drawn.
  const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide });
  plant(scene, new CylinderGeometry(0.29, 0.29, HIGH - 0.03, 18, 1, true).translate(0, HIGH / 2, 0), unseen, spots, { shadow: true });

  // Those in the picture, row by row, back and forth, with the time of each.
  const seen = spots.filter(({ across, up, z }) => across < 0.78 && up < 0.86 && z > middle - 0.6).sort((a, b) => a.row - b.row || (a.row % 2 ? b.x - a.x : a.x - b.x));
  let loop = 0;
  seen.forEach((spot, n) => {
    spot.from = loop;
    spot.pause = seen[n + 1]?.row === spot.row ? 0 : TURN + (seen[n + 1] ? 0 : HOME);
    loop += EACH + spot.pause;
  });

  const dots = crowd(scene, new CircleGeometry(0.05, 14).rotateX(-Math.PI / 2), paint(green.clone().lerp(steel, 0.25), { roughness: 0.8, transparent: true }), seen.length);
  seen.forEach(({ x, z }, n) => dots.setMatrixAt(n, dots.matrix.clone().makeTranslation(x + 0.36, 0.012, z + 0.38)));
  const glows = crowd(scene, new RingGeometry(INNER + 0.01, OUTER - 0.005, 40).rotateX(-Math.PI / 2), ray(), TRAIL, { tint: ink });
  glows.receiveShadow = false;

  // The robot looks along z.
  const shell = wet(worn(paint(sky.clone().lerp(apple, 0.3), { metalness: 0.35, roughness: 0.42 }), 0.9, 0.003)); // chipped paint
  const dark = paint(ink.clone().lerp(steel, 0.12), { metalness: 0.55, roughness: 0.42 });
  const bright = paint(steel, { metalness: 0.95, roughness: 0.25 });
  const round = (outline, sides = 40) => new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), sides).rotateX(Math.PI / 2);
  const tubeAlong = (radius, long, z, sides = 32) => new CylinderGeometry(radius, radius, long, sides).rotateX(Math.PI / 2).translate(0, 0, z);
  const around = (count, piece) => merged(Array.from({ length: count }, (_, n) => piece(n).rotateZ((n / count) * 2 * Math.PI)));

  const eye = new Group();
  // A round body around the eye, a jet on each side and an antenna.
  add(eye, new SphereGeometry(0.62, 48, 32).translate(0, 0, -0.22), shell);
  // Its plates: the seams between them, and their screws.
  add(eye, merged([
    new TorusGeometry(0.575, 0.007, 6, 64).translate(0, 0, 0.015),
    new TorusGeometry(0.44, 0.007, 6, 64).translate(0, 0, -0.66),
    ...[-1, 1].map((side) => new TorusGeometry(0.62, 0.007, 6, 48, 1.9).rotateZ(-0.95).rotateX(Math.PI / 2).rotateZ(Math.PI / 2 + side * 0.95).translate(0, 0, -0.22)),
  ]), dark);
  add(eye, merged([0.24, -0.34].flatMap((lean) => Array.from({ length: 10 }, (_, n) => new SphereGeometry(0.02, 8, 6)
    .translate(0.618 * Math.cos(lean), 0, -0.22 + 0.618 * Math.sin(lean)).rotateZ((n + 0.5) / 10 * 2 * Math.PI)))), bright);
  add(eye, merged([0.5, 0.66, 0.82].map((lean) => new TorusGeometry(0.622 * Math.cos(lean), 0.014, 6, 40, 1.5).rotateZ(Math.PI / 2 - 0.75).translate(0, 0, -0.22 - 0.622 * Math.sin(lean)))), dark); // vents
  add(eye, merged([-1, 1].flatMap((side) => [
    new CylinderGeometry(0.07, 0.07, 0.3, 16).rotateZ(Math.PI / 2).translate(side * 0.66, 0, -0.22),
    tubeAlong(0.13, 0.06, -0.53, 24).translate(side * 0.84, 0, 0),
  ])), dark);
  add(eye, merged([-1, 1].map((side) => round([[0.12, -0.5], [0.16, -0.42], [0.16, -0.1], [0.14, 0.02], [0.08, 0.1], [0, 0.12]], 28).translate(side * 0.84, 0, 0))), shell);
  add(eye, merged([-1, 1].map((side) => tubeAlong(0.085, 0.03, -0.57, 24).translate(side * 0.84, 0, 0))), paint(ink, { emissive: sun, emissiveIntensity: 0.7 }));
  add(eye, new CylinderGeometry(0.014, 0.02, 0.42, 8).rotateX(-0.35).translate(0.2, 0.7, -0.42), dark);
  add(eye, new SphereGeometry(0.04, 16, 12).translate(0.2, 0.9, -0.49), paint(ink, { emissive: sun, emissiveIntensity: 0.9 }));
  // Its front: a hood, a crown of small lamps, then the lens with its rings.
  add(eye, round([[0.41, 0.2], [0.48, 0.25], [0.49, 0.42], [0.47, 0.44], [0.46, 0.36], [0.33, 0.36], [0.33, 0.2]]), dark);
  const lamps = add(eye, around(12, () => new CircleGeometry(0.036, 14).translate(0.395, 0, 0.368)), new MeshBasicMaterial({ color: apple }));
  lamps.castShadow = false;
  const lens = new Group();
  eye.add(lens);
  add(lens, round([[0.31, 0.1], [0.31, 0.5], [0.29, 0.52], [0.26, 0.52], [0.25, 0.47], [0.215, 0.45], [0.205, 0.4], [0.18, 0.39], [0.17, 0.3]]), dark);
  add(lens, new TorusGeometry(0.262, 0.008, 8, 48).translate(0, 0, 0.522), bright);
  const grip = add(lens, around(30, () => box(0.022, 0.03, 0.11, 0.315, 0, 0.45)), bright); // turns to focus
  add(lens, new CircleGeometry(0.2, 32).translate(0, 0, 0.32), paint(green.clone().lerp(ink, 0.75), { metalness: 0.7, roughness: 0.3 }));
  const pupil = add(lens, new CircleGeometry(0.15, 9).translate(0, 0, 0.325), new MeshBasicMaterial({ color: 0x000000 }));
  const glass = add(lens, new SphereGeometry(0.4, 32, 12, 0, 2 * Math.PI, 0, 0.62).rotateX(Math.PI / 2).translate(0, 0, 0.12), paint(sky, { metalness: 1, roughness: 0.06, transparent: true, opacity: 0.4, envMapIntensity: 4 }));
  glass.castShadow = false;
  const status = add(eye, new TorusGeometry(0.615, 0.014, 8, 64).translate(0, 0, -0.12), paint(ink, { emissive: sun }));

  const robot = new Group();
  robot.add(eye);
  robot.scale.setScalar(1.5);
  scene.add(robot);

  const finder = new Mesh(corners(0.26, 0.095), new MeshBasicMaterial());
  finder.add(new Mesh(corners(0.3, 0.17).translate(0, -0.06, 0).scale(1.07, 1, 1.07), new MeshBasicMaterial({ color: ink, transparent: true, opacity: 0.55 }))); // stands out from the pale edges
  scene.add(finder);
  const lamp = new SpotLight(apple, 24, 0, 0.3, 0.6);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(512, 512);
  lamp.shadow.camera.near = 0.8; // past the robot itself
  lamp.shadow.normalBias = 0.02;
  scene.add(lamp, lamp.target);

  // The small lamps also light what is around it.
  const halo = new PointLight(apple, 1.6, 6, 1.6);
  scene.add(halo);
  // The soft shadow under the robot, lying on the tubes: it tells how high the robot flies.
  const shade = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0x000000, map: drawnTexture(64, (ctx) => {
    const soft = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    [[0, 1], [0.35, 0.75], [0.7, 0.25], [1, 0]].forEach(([at, power]) => soft.addColorStop(at, `rgb(255 255 255 / ${power})`));
    ctx.fillStyle = soft;
    ctx.fillRect(0, 0, 64, 64);
  }) }));
  scene.add(shade);
  // The inside of the tube in focus: its wall down to the first bend, with the rings left by the tool.
  const wall = drawnTexture(256, (ctx) => {
    const depth = ctx.createLinearGradient(0, 0, 0, 256);
    [[0, 210], [0.25, 120], [0.6, 40], [1, 6]].forEach(([at, gray]) => depth.addColorStop(at, `rgb(${gray} ${gray} ${gray})`));
    ctx.fillStyle = depth;
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 14; y < 256; y += 15) {
      ctx.fillStyle = `rgb(0 0 0 / ${0.25 + 0.3 * Math.random()})`;
      ctx.fillRect(0, y, 256, 3);
    }
  });
  const inside = new Mesh(new CylinderGeometry(INNER - 0.014, INNER - 0.014, 1.2, 40, 1, true).translate(0, HIGH - 0.62, 0), new MeshBasicMaterial({ map: wall, side: BackSide, transparent: true }));
  scene.add(inside);

  const [target, view] = Array.from({ length: 2 }, () => new Vector3());
  const [toTube, toUs] = [new Quaternion(), new Quaternion()];
  const tint = new Color();

  // Where the robot is: it glides from tube to tube, closer to the middle than they are, so that it stays in the picture.
  const glide = (t) => {
    const at = Math.max(0, seen.findLastIndex(({ from }) => from <= t));
    const [here, before] = [seen[at], seen[Math.max(0, at - 1)]];
    const [share, back] = [Math.min(1, Math.max(0, (t - here.from) / EACH)), ease(t, loop - HOME, loop - 0.5)];
    const [x, z] = ['x', 'z'].map((key) => mix(mix(before[key], here[key], share), seen[0][key], back));
    return [middle + (x - middle) * 0.8, z];
  };
  // It is heavy: the average over a moment, so that it takes time to start and to stop.
  const heavy = (t) => {
    const path = Array.from({ length: 9 }, (_, n) => glide(t + (n - 4) * 0.1));
    return [0, 1].map((side) => path.reduce((sum, spot) => sum + spot[side], 0) / 9);
  };

  return (seconds) => {
    const t = seconds % loop;
    const at = seen.findLastIndex(({ from }) => from <= t);
    const [here, before] = [seen[at], seen[Math.max(0, at - 1)]];
    const share = (t - here.from) / EACH;
    const rest = here.pause ? ease(share * EACH, EACH, EACH + 0.5) * (1 - ease(share * EACH, EACH + here.pause - 0.6, EACH + here.pause)) : 0;
    const back = ease(t, loop - HOME, loop - 0.1);

    // How far from sharp: it goes past the right distance, comes back, and settles.
    const hunt = Math.min(1, Math.max(0, (share - 0.2) / (LOCK - 0.2)));
    const off = ease(share, 0, 0.2) * (1 - hunt) ** 1.5 * Math.cos(hunt * 8);
    const locked = hunt === 1;

    const move = ease(share, 0, 0.34);
    target.set(mix(mix(before.x, here.x, move), seen[0].x, back), HIGH, mix(mix(before.z, here.z, move), seen[0].z, back));
    const [x, z] = heavy(t);
    // It leans before it leaves, and sinks a little when it stops.
    const lean = Math.max(-0.4, Math.min(0.4, (heavy(t + 0.25)[0] - heavy(t + 0.05)[0]) * -1.1));
    const stopped = here.pause ? Math.max(0, t - here.from - EACH) : 0;
    const settle = -0.16 * Math.sin(stopped * 4.5) * Math.exp(-stopped * 1.8);
    robot.position.set(x, 2.05 + 0.5 * rest + settle + 0.06 * Math.sin(seconds * 2.3), z - 2.5 + 1.1 * rest);

    // Turned up a little more than it should be, so that we see its lens from where we are.
    view.copy(target).setY(1.45).sub(robot.position);
    robot.rotation.y = Math.atan2(view.x, view.z) * (1 - rest);
    robot.updateMatrixWorld();
    eye.lookAt(view.copy(target).setY(1.45));
    toTube.copy(eye.quaternion);
    eye.lookAt(camera.position);
    toUs.copy(eye.quaternion);
    eye.quaternion.slerpQuaternions(toTube, toUs, rest);
    eye.rotateZ(lean + 0.04 * Math.sin(seconds * 1.6));
    lens.position.z = 0.05 * off;
    grip.rotation.z = 1.4 * off;
    pupil.scale.setScalar(rest ? 1 - 0.55 * ease(rest, 0.6, 1) * (0.75 + 0.25 * Math.sin(seconds * 5)) : 0.8 + 0.3 * off);
    status.material.emissiveIntensity = locked && !rest ? 1.1 : 0.25;

    finder.visible = share < 1;
    finder.position.copy(target).setY(HIGH + 0.05);
    finder.scale.setScalar(FRAME * (1 + 0.45 * off + 0.1 * Math.exp(-Math.max(0, share - LOCK) * 20) * (locked ? 1 : 0))).setY(1);
    finder.material.color.copy(locked ? sun : apple);
    lamp.position.set(0, 0, 0.6).applyMatrix4(eye.matrixWorld);
    lamp.target.position.copy(target);
    lamp.intensity = 90 * (1 - rest) * (1 - 0.6 * ease(share, LOCK - 0.25, LOCK)); // softer once in focus, or the tube would be all white
    lamp.angle = 0.2 + 0.16 * Math.abs(off);
    lamp.penumbra = 0.35 + 0.6 * Math.min(1, Math.abs(off) * 1.4);

    const high = robot.position.y - 2.05;
    shade.position.set(robot.position.x + 0.8, HIGH + 0.02, robot.position.z + 0.35);
    shade.scale.set(5 + 2 * high, 1, 3.8 + 2 * high);
    shade.material.opacity = 0.82 - 0.4 * high;
    halo.position.set(0, 0, -0.1).applyMatrix4(robot.matrixWorld);
    halo.position.y = 1.2; // under the robot, or its lens would flash
    // The tube shows its inside once in focus, and darkens again when the robot leaves.
    inside.position.set(here.x, 0, here.z);
    inside.material.opacity = here.plugged ? 0 : ease(share, LOCK - 0.25, LOCK) * (1 - ease(share, 1.6, 2.4));

    dots.material.opacity = 1 - back;
    dots.count = at + (locked ? 1 : 0);
    glows.count = Math.min(TRAIL, dots.count);
    for (let n = 0; n < glows.count; n++) {
      const spot = seen[dots.count - 1 - n];
      const age = t - spot.from - LOCK * EACH;
      glows.setMatrixAt(n, glows.matrix.clone().makeTranslation(spot.x, HIGH + 0.006, spot.z));
      glows.setColorAt(n, tint.copy(sun).multiplyScalar(0.95 * Math.exp(-age * 0.55)));
    }
    glows.instanceMatrix.needsUpdate = glows.instanceColor.needsUpdate = true;
  };
}
