// Draws Snake in 3D. The rules are in game.js: nothing here changes them.
import {
  BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NearestFilter,
  PlaneGeometry, PointLight, RingGeometry, SphereGeometry, SRGBColorSpace,
} from 'three';
import { color, createSparks, createStage, drawnTexture, glow, paint } from '../scene.js';
import { SIZE } from './game.js';

const RADIUS = 0.37;
const SPACING = 0.1; // between two rings of the body, in cells
const MAX_RINGS = 3000; // a longer snake spreads them out, so that a huge board stays fast
const SIDES = 16; // of each ring
const SWALLOW = 9; // cells per second, for an apple on its way down the body

// Varnished, like the shell of a beetle.
const shell = (value) => new MeshPhysicalMaterial({ color: value, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.2 });

// A point of the path that rounds the corners between cells. s is in cells, 0 being the middle of the first one.
function along(path, s) {
  const i = Math.min(Math.round(s), path.length - 1);
  const [x, y] = path[i];
  const t = s - i + 0.5;
  const middle = ([a, b]) => [(x + a) / 2, (y + b) / 2];
  const before = i > 0 ? middle(path[i - 1]) : [x, y];
  const after = i < path.length - 1 ? middle(path[i + 1]) : [x, y];
  const mix = (n, own) => (1 - t) ** 2 * before[n] + 2 * t * (1 - t) * own + t * t * after[n];
  return [mix(0, x) + 0.5, mix(1, y) + 0.5];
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
  const shine = glow(color('--sun'), 1.7, 0.3);
  const lamp = new PointLight(color('--sun'), 3.5, 5, 1.6); // the apple lights the board and the snake that comes near
  lamp.position.y = 1;
  apple.add(shine, lamp);
  const larger = Math.max(1, size / 40); // on a huge board, the head and the apple outgrow their cell to stay visible
  apple.scale.setScalar(larger);
  scene.add(apple);

  // The body is a tube whose rings are placed again at every drawing.
  const rings = Math.min(Math.ceil((size * size) / SPACING) + 2, MAX_RINGS);
  const tube = new BufferGeometry();
  const [spots, normals, tints] = ['position', 'normal', 'color'].map((name) => {
    const values = new BufferAttribute(new Float32Array(rings * SIDES * 3), 3).setUsage(DynamicDrawUsage);
    tube.setAttribute(name, values);
    return values;
  });
  tube.setIndex(Array.from({ length: (rings - 1) * SIDES }, (_, n) => {
    const next = n - (n % SIDES) + ((n + 1) % SIDES);
    return [n, n + SIDES, next, next, n + SIDES, next + SIDES];
  }).flat());
  const circle = Array.from({ length: SIDES }, (_, n) => [Math.cos((n / SIDES) * 2 * Math.PI), Math.sin((n / SIDES) * 2 * Math.PI)]);
  const skin = shell(0xffffff);
  skin.vertexColors = true;
  const body = new Mesh(tube, skin);
  body.castShadow = body.receiveShadow = true;
  body.frustumCulled = false;
  scene.add(body);
  const light = new Color(snakeColor);
  const deep = light.clone().lerp(color('--ink'), 0.5);
  const shade = new Color();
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

  // Seen from above, it points towards +x: a big round head, big eyes with a sparkle, pink cheeks.
  const head = new Group();
  const skull = new Mesh(new SphereGeometry(0.58, 32, 24), shell(light));
  skull.scale.y = 0.8;
  skull.castShadow = true;
  head.add(skull);
  const eyes = [-1, 1].map((side) => {
    const eye = new Group();
    const ball = (radius, value, x, y, z) => {
      const part = new Mesh(new SphereGeometry(radius, 20, 14), new MeshBasicMaterial({ color: value }));
      part.position.set(x, y, z);
      return part;
    };
    eye.add(
      ball(0.2, 0xffffff, 0, 0, 0),
      ball(0.135, color('--ink'), 0.05, 0.1, -side * 0.015),
      ball(0.05, 0xffffff, 0.09, 0.21, -0.05),
    );
    eye.position.set(0.2, 0.32, side * 0.25);
    const cheek = ball(0.09, 0xff9fb2, 0.36, 0.2, side * 0.38);
    cheek.scale.y = 0.5;
    head.add(eye, cheek);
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
    for (let n = 0; n < count; n++) {
      const share = n / (count - 1);
      const [x, z] = along(path, start + share * length);
      const left = (1 - share) * length; // cells to the tip of the tail
      const bulge = swallowed.reduce((sum, at) => sum + 0.3 * Math.exp(-(((share * length - at) / 0.45) ** 2)), 0);
      // Thinner towards the tail, which ends round.
      const scale = (0.35 + 0.65 * Math.min(1, left / 1.6)) * (1 + bulge) * Math.sqrt(Math.min(1, left / 0.35));
      const [ax, az] = along(path, start + share * length - 0.02);
      const [bx, bz] = along(path, start + share * length + 0.02);
      const step = Math.hypot(bx - ax, bz - az) || 1;
      const [sx, sz] = [(az - bz) / step, (bx - ax) / step]; // to the side of the body
      // Darker rings, one per cell or so, softer than a stripe.
      const ring = Math.max(0, Math.cos(share * length * 6.5)) ** 2;
      shade.copy(light).lerp(deep, Math.min(1, 0.45 * share + 0.8 * ring));
      if (!alive) shade.multiplyScalar(0.45);
      circle.forEach(([side, up], k) => {
        const spot = n * SIDES + k;
        normals.setXYZ(spot, sx * side, up, sz * side);
        spots.setXYZ(spot, x + sx * side * RADIUS * scale, RADIUS * scale * (1 + up), z + sz * side * RADIUS * scale);
        tints.setXYZ(spot, shade.r, shade.g, shade.b);
      });
    }
    tube.setDrawRange(0, (count - 1) * SIDES * 6);
    for (const values of [spots, normals, tints]) {
      values.clearUpdateRanges();
      values.addUpdateRange(0, count * SIDES * 3); // only what the snake uses is sent to the graphics card
      values.needsUpdate = true;
    }

    const [hx, hz] = along(path, start);
    const [nx, nz] = along(path, start + 0.1);
    head.position.set(hx, 0.4, hz);
    sight.visible = vision > 0;
    sight.position.set(hx, 0.01, hz);
    sight.scale.setScalar(vision + 0.5); // to the far edge of the last cell
    head.rotation.y = -Math.atan2(hz - nz, hx - nx);
    const blink = now % 3200 < 130; // now and then
    tongue.scale.x = alive ? Math.max(0.01, Math.sin((now % 2300) / 110)) * (now % 2300 < 690 ? 1 : 0) : 0;
    tongue.visible = tongue.scale.x > 0;
    for (const eye of eyes) eye.scale.x = blink || !alive ? 0.2 : 1;
    skull.material.color.copy(light).multiplyScalar(alive ? 1 : 0.45);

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
