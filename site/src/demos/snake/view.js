// Draws Snake in 3D. The rules are in game.js: nothing here changes them.
import {
  BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NearestFilter,
  PlaneGeometry, PointLight, RepeatWrapping, RingGeometry, SphereGeometry, SRGBColorSpace,
} from 'three';
import { color, createSparks, createStage, drawnTexture, glow, paint } from '../scene.js';
import { SIZE } from './game.js';

const RADIUS = 0.37;
const SPACING = 0.1; // between two rings of the body, in cells
const MAX_RINGS = 3000; // a longer snake spreads them out, so that a huge board stays fast
const SIDES = 20; // of each ring
const SWALLOW = 9; // cells per second, for an apple on its way down the body

// Varnished, like the shell of a beetle.
const shell = (value) => new MeshPhysicalMaterial({ color: value, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.2 });

// The skin, drawn flat: overlapping scales, over a pattern that shade(x, y) gives as [r, g, b]. x and y go from 0 to 1.
// Two pictures: the colors, and the height of the scales. across: scales from one side to the other.
function scales(size, across, shade) {
  const wide = size / across;
  const draw = (fill) => drawnTexture(size, (ctx) => {
    ctx.fillStyle = fill(0.5, 0.5, 0);
    ctx.fillRect(0, 0, size, size);
    // From the tail to the head, so that each row covers the start of the one behind it.
    for (let row = across + 1; row >= -2; row--) {
      for (let n = -1; n <= across; n++) {
        const [x, y] = [(row + 0.5) * wide, (n + (Math.abs(row) % 2 ? 1 : 0.5)) * wide];
        const at = [((x / size) + 1) % 1, ((y / size) + 1) % 1];
        for (const [grow, level] of [[1, 0], [0.82, 0.6], [0.5, 1]]) {
          ctx.fillStyle = fill(...at, level);
          ctx.beginPath();
          ctx.ellipse(x + wide * 0.25, y, wide * 0.95 * grow, wide * 0.52 * grow, 0, 0, 2 * Math.PI);
          ctx.fill();
        }
      }
    }
  });
  const css = (r, g, b) => `rgb(${[r, g, b].map((v) => Math.round(255 * Math.min(1, v))).join(' ')})`;
  const map = draw((x, y, level) => css(...shade(x, y).map((v) => v * (0.6 + 0.4 * level))));
  map.colorSpace = SRGBColorSpace;
  const bumpMap = draw((x, y, level) => css(level, level, level));
  for (const picture of [map, bumpMap]) {
    picture.wrapS = picture.wrapT = RepeatWrapping;
    picture.anisotropy = 8;
  }
  return { map, bumpMap, bumpScale: 1.2 };
}

const smooth = (from, to, v) => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };
const mix = (a, b, share) => a.map((v, n) => v + (b[n] - v) * share);

// A point of the path that rounds the corners between cells. s is in cells, 0 being the middle of the first one.
export function along(path, s) {
  const i = Math.min(Math.round(s), path.length - 1);
  const [x, y] = path[i];
  const t = s - i + 0.5;
  const middle = ([a, b]) => [(x + a) / 2, (y + b) / 2];
  const before = i > 0 ? middle(path[i - 1]) : [x, y];
  const after = i < path.length - 1 ? middle(path[i + 1]) : [x, y];
  const mix = (n, own) => (1 - t) ** 2 * before[n] + 2 * t * (1 - t) * own + t * t * after[n];
  return [mix(0, x) + 0.5, mix(1, y) + 0.5];
}

// The colors and the scales of a snake, for its body and its head.
export function buildSkin(snakeColor) {
  // The pattern: dark diamonds along the back, one per cell, with a pale edge.
  const light = new Color(snakeColor);
  const srgb = (value) => value.getRGB({}, SRGBColorSpace);
  const [base, dark, pale] = [light.clone().lerp(color('--ink'), 0.22), color('--ink').lerp(light, 0.16), light.clone().lerp(color('--apple'), 0.55)].map(srgb).map(({ r, g, b }) => [r, g, b]);
  const marks = (edge) => mix(mix(base, pale, smooth(0.72, 0.8, edge)), dark, smooth(0.84, 0.92, edge)); // edge grows toward the middle of a mark
  const skin = shell(0xffffff);
  Object.assign(skin, { roughness: 0.38, metalness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.3 }, scales(1024, 16, (x, y) => marks(1.38 - 1.75 * Math.abs(x - 7.5 / 16) - 2.9 * Math.abs(y - 0.5))));
  skin.vertexColors = true;
  return { skin, marks, light };
}

// The body: a tube whose rings are placed again at every drawing. point(at) is the [x, z] of the back, `at` cells behind the head,
// with a height as a third number if it does not lie on the floor. flat squeezes the tube, which does not show from above.
export function buildBody(skin, rings) {
  const tube = new BufferGeometry();
  const [spots, normals, tints, places] = [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]].map(([name, items]) => {
    const values = new BufferAttribute(new Float32Array(rings * SIDES * items), items).setUsage(DynamicDrawUsage);
    tube.setAttribute(name, values);
    return values;
  });
  tube.setIndex(Array.from({ length: (rings - 1) * SIDES }, (_, n) => {
    const next = n - (n % SIDES) + ((n + 1) % SIDES);
    return [n, n + SIDES, next, next, n + SIDES, next + SIDES];
  }).flat());
  // Starts under the belly: the picture of the skin has its seam there, out of sight.
  const circle = Array.from({ length: SIDES }, (_, n) => [Math.sin((n / SIDES) * 2 * Math.PI), -Math.cos((n / SIDES) * 2 * Math.PI)]);
  const body = new Mesh(tube, skin);
  body.castShadow = body.receiveShadow = true;
  body.frustumCulled = false;

  function bend(point, { length, count = rings, shade = 1, swallowed = [], flat = 1 }) {
    const taper = Math.min(4.5, 0.6 * length); // cells of tail
    for (let n = 0; n < count; n++) {
      const share = n / (count - 1);
      const [x, z, y = 0] = point(share * length);
      const left = (1 - share) * length; // cells to the tip of the tail
      const bulge = swallowed.reduce((sum, at) => sum + 0.3 * Math.exp(-(((share * length - at) / 0.45) ** 2)), 0);
      // A thin neck, a full middle, then a long tail that ends in a point.
      const neck = 0.8 + 0.2 * smooth(0.3, 1.6, share * length);
      const scale = neck * (0.12 + 0.88 * smooth(0, taper, left) ** 0.7) * (1 + bulge) * Math.sqrt(Math.min(1, left / 0.12));
      const [ax, az] = point(share * length - 0.02);
      const [bx, bz] = point(share * length + 0.02);
      const step = Math.hypot(bx - ax, bz - az) || 1;
      const [sx, sz] = [(az - bz) / step, (bx - ax) / step]; // to the side of the body
      circle.forEach(([side, up], k) => {
        const spot = n * SIDES + k;
        normals.setXYZ(spot, sx * side, up, sz * side);
        spots.setXYZ(spot, x + sx * side * RADIUS * scale, y + RADIUS * scale * (0.9 + 0.9 * up) * flat, z + sz * side * RADIUS * scale);
        tints.setXYZ(spot, shade, shade, shade);
        places.setXY(spot, share * length, k / SIDES);
      });
    }
    tube.setDrawRange(0, (count - 1) * SIDES * 6);
    for (const values of [spots, normals, tints, places]) {
      values.clearUpdateRanges();
      values.addUpdateRange(0, count * SIDES * values.itemSize); // only what the snake uses is sent to the graphics card
      values.needsUpdate = true;
    }
  }
  return { body, bend };
}

// Seen from above, it points toward +x: a big round head, big eyes with a sparkle, pink cheeks.
export function buildHead({ skin, marks, light }) {
  const head = new Group();
  // Narrow at the neck, wide at the jaws, with a round snout. The picture of its skin is laid on it from above.
  const bones = new SphereGeometry(0.62, 48, 32);
  const at = bones.getAttribute('position');
  for (let n = 0; n < at.count; n++) {
    const x = at.getX(n) / 0.62;
    const wide = 0.92 + 0.12 * smooth(0.2, 1, x) + 0.06 * Math.exp(-(((x + 0.25) / 0.3) ** 2));
    at.setXYZ(n, at.getX(n) * (x > 0 ? 0.98 : 1.08), at.getY(n) * (0.74 - 0.2 * smooth(0, 1, x)), at.getZ(n) * wide);
    bones.getAttribute('uv').setXY(n, 0.5 + at.getX(n) / 1.4, 0.5 + at.getZ(n) / 1.4);
  }
  bones.computeVertexNormals();
  const skull = new Mesh(bones, skin.clone());
  skull.material.vertexColors = false;
  // A dark mark on the crown that opens toward the neck, and a dark line behind each eye.
  Object.assign(skull.material, scales(512, 15, (x, y) => {
    const [along, aside] = [(x - 0.5) * 1.4, Math.abs(y - 0.5) * 1.4];
    const crown = 1.12 - 1.1 * Math.abs(aside - 0.2 * smooth(0.12, -0.5, along)) * 2.2 - 1.2 * smooth(-0.02, 0.32, along);
    return marks(crown);
  }));
  skull.castShadow = true;
  head.add(skull);
  const ball = (radius, material, x, y, z) => {
    const part = new Mesh(new SphereGeometry(radius, 24, 16), material);
    part.position.set(x, y, z);
    return part;
  };
  const ink = shell(color('--ink').multiplyScalar(0.4));
  const iris = new MeshBasicMaterial({ color: color('--apple').lerp(light, 0.45) });
  const white = new MeshBasicMaterial({ color: 0xffffff });
  const eyes = [-1, 1].map((side) => {
    const eye = new Group();
    const pupil = ball(0.155, ink, 0.02, 0.085, side * 0.012);
    pupil.scale.set(1.05, 0.85, 0.9);
    eye.add(ball(0.19, iris, 0, 0, 0), pupil, ball(0.042, white, 0.075, 0.2, -0.035), ball(0.02, white, -0.03, 0.205, 0.045));
    eye.position.set(0.19, 0.26, side * 0.29);
    eye.rotation.y = -side * 0.35;
    const lid = ball(0.215, skull.material, 0.155, 0.2, side * 0.285); // around the eye, like a brow
    const nostril = ball(0.026, ink, 0.52, 0.2, side * 0.1);
    head.add(eye, lid, nostril);
    return eye;
  });
  // A forked tongue, out now and then.
  const tongue = new Group();
  const pink = new MeshBasicMaterial({ color: 0xff7f96 });
  for (const [x, z, long, turn] of [[0.13, 0, 0.26, 0], [0.31, 0.045, 0.13, -0.6], [0.31, -0.045, 0.13, 0.6]]) {
    const part = new Mesh(new CylinderGeometry(0.022, 0.022, long, 6).rotateZ(Math.PI / 2), pink);
    part.position.set(x, 0, z);
    part.rotation.y = turn;
    tongue.add(part);
  }
  tongue.position.set(0.5, 0, 0);
  head.add(tongue);
  // Blinks now and then, with its tongue out now and then. now is in ms.
  const live = (now, alive = true) => {
    const blink = now % 3200 < 130;
    tongue.scale.x = alive ? Math.max(0.01, Math.sin((now % 2300) / 110)) * (now % 2300 < 690 ? 1 : 0) : 0;
    tongue.visible = tongue.scale.x > 0;
    for (const eye of eyes) eye.scale.x = blink || !alive ? 0.2 : 1;
  };
  return { head, skull, eyes, tongue, live };
}

// It turns its stem and its leaf to whoever looks from above.
export function buildApple() {
  const apple = new Group();
  const fruit = new Mesh(new SphereGeometry(0.33, 24, 16), shell(color('--apple')));
  const stem = new Mesh(new CylinderGeometry(0.025, 0.03, 0.2, 6), paint(color('--ink')));
  const leaf = new Mesh(new SphereGeometry(0.16, 12, 8), paint(color('--sun')));
  fruit.scale.y = 0.92;
  stem.position.y = 0.36;
  leaf.position.set(0.15, 0.4, -0.03);
  leaf.scale.set(1, 0.35, 0.55);
  apple.add(fruit, stem, leaf);
  apple.rotation.x = -0.6; // so that the stem and the leaf show from above
  apple.traverse((part) => (part.castShadow = true));
  return apple;
}

// size is the number of cells per side. null without 3D support.
export function createSnakeView(canvas, snakeColor, size = SIZE) {
  const stage = createStage(size, 1024, { bloom: 0.18, daylight: 0.7, vignette: 0.3 });
  if (!stage) return null;
  const { scene, camera, look, render, dispose } = stage;
  scene.background = color('--ink');

  // A flat board, with squares that only differ by their shade, then a green line and a steel edge.
  const night = color('--night');
  const squares = drawnTexture(size, (ctx) => {
    for (let n = 0; n < size * size; n++) {
      const [x, y] = [n % size, Math.floor(n / size)];
      ctx.fillStyle = `#${night.clone().lerp(color('--sky'), (x + y) % 2 ? 0.05 : 0).getHexString()}`;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  squares.magFilter = NearestFilter;
  squares.colorSpace = SRGBColorSpace;
  for (const [n, [width, material]] of [
    [size, paint(0xffffff, { map: squares, roughness: 1, envMapIntensity: 0 })],
    [size + 0.16, new MeshBasicMaterial({ color: color('--sun') })],
    [size + 0.8, paint(color('--steel').lerp(night, 0.5), { roughness: 1 })],
  ].entries()) {
    const sheet = new Mesh(new PlaneGeometry(width, width), material);
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(size / 2, -0.02 * n, size / 2);
    sheet.receiveShadow = true;
    scene.add(sheet);
  }

  const apple = buildApple();
  const shine = glow(color('--sun'), 1.7, 0.3);
  const lamp = new PointLight(color('--sun'), 3.5, 5, 1.6); // the apple lights the board and the snake that comes near
  lamp.position.y = 1;
  apple.add(shine, lamp);
  const larger = Math.max(1, size / 40); // on a huge board, the head and the apple outgrow their cell to stay visible
  apple.scale.setScalar(larger);
  scene.add(apple);

  const rings = Math.min(Math.ceil((size * size) / SPACING) + 2, MAX_RINGS);
  const coat = buildSkin(snakeColor);
  const { body, bend } = buildBody(coat.skin, rings);
  scene.add(body);
  const sparks = createSparks(scene, 18);
  let swallowed = []; // distance from the head to each apple being swallowed, in cells
  let eaten = 0; // length of the body at the last drawing
  let bite = null; // where the apple was
  let last = performance.now();

  // What the AI sees around its head: a disc of light on the floor.
  const sight = new Group();
  const beam = (geometry, opacity) => {
    const part = new Mesh(geometry, new MeshBasicMaterial({ color: color('--sun'), transparent: true, opacity, depthWrite: false }));
    part.rotation.x = -Math.PI / 2;
    return part;
  };
  sight.add(beam(new CircleGeometry(1, 64), 0.12), beam(new RingGeometry(0.98, 1, 96), 0.8));
  scene.add(sight);
  const sparkle = color('--sun').lerp(color('--apple'), 0.5).multiplyScalar(1.5);

  const { head, skull, live } = buildHead(coat);
  head.scale.setScalar(larger);
  scene.add(head);
  look(size / 2, size / 2, size + 1.1, 0);
  // Close to what is drawn, however high the camera must be to see a large board.
  Object.assign(camera, { near: camera.position.y - 5, far: camera.position.y + 1 });
  camera.updateProjectionMatrix();

  // tail is the cell the snake has just left, or null if it grew. food is the apple before the last step.
  // vision is the radius of the circle around the head, in cells. Nothing shows for 0, the whole board.
  // progress goes from 0 to 1 between the last two steps.
  function draw({ game, tail, food, progress, vision = 0 }) {
    // Drawn half a cell late, so that the head knows which way to turn before it reaches a corner.
    const path = tail ? [...game.body, tail] : game.body;
    const start = 1.5 - progress;
    const length = game.body.length - 1.5 - (tail ? 0 : 1 - progress);
    const count = Math.min(rings, Math.max(2, Math.floor(length / SPACING) + 1));
    const alive = !game.done || game.food === null;
    const now = performance.now();
    const elapsed = Math.min(100, now - last);
    last = now;
    swallowed = swallowed.map((at) => at + (SWALLOW * elapsed) / 1000).filter((at) => at < length);
    const shade = alive ? 1 : 0.4;
    bend((at) => along(path, start + at), { length, count, shade, swallowed });

    const [hx, hz] = along(path, start);
    const [nx, nz] = along(path, start + 0.1);
    head.position.set(hx, 0.4, hz);
    sight.visible = vision > 0;
    sight.position.set(hx, 0.01, hz);
    sight.scale.setScalar(vision + 0.5); // to the far edge of the last cell
    head.rotation.y = -Math.atan2(hz - nz, hx - nx);
    live(now, alive);
    skull.material.color.setScalar(shade);

    // The apple leaves when the mouth gets there, not when the rules say so.
    const shown = tail ? game.food : progress < 0.8 ? food : game.food;
    apple.visible = Boolean(shown);
    if (bite && String(bite) !== String(shown) && game.body.length > eaten) {
      sparks.burst({ x: bite[0] + 0.5, z: bite[1] + 0.5 }, sparkle, undefined, 0.5);
      swallowed.push(0);
    }
    if (String(bite) !== String(shown) || game.body.length < eaten) eaten = game.body.length;
    bite = shown;
    sparks.update(elapsed);
    shine.material.opacity = 0.35 + 0.12 * Math.sin(now / 350);
    if (shown) apple.position.set(shown[0] + 0.5, 0.34, shown[1] + 0.5);
    render(canvas);
  }
  return Object.assign(draw, { dispose }); // call dispose before making another view for the same page
}
