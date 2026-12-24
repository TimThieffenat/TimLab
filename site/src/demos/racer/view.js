// Draws Racer in 3D. The rules are in game.js: nothing here changes them.
import { t } from '../../translate.js';
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DodecahedronGeometry, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NormalBlending,
  Object3D, PlaneGeometry, Shape, ShaderMaterial, ShapeGeometry, SpotLight, Sprite, SpriteMaterial, Vector2,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { color, createSparks, createStage, drawnTexture, floatingLights, glow, grain, haloTexture, metal, neon, paint } from '../scene.js';
import { blades, breeze, bush, feet, foliage, lawn, oak, patches, pine, tuft } from '../trees.js';
import { oval, ROAD, SIZE } from './game.js';

const RAYS_MAX = 32;
const MARKS = 500; // tire marks kept on the road
const TILT = 0.42;
const PUFFS = 40; // clouds of dust
const CLOSE = 5; // tiles seen while driving

// The middle of the road, as points with the direction of travel.
function middleLine(track) {
  const points = [];
  track.tiles.forEach(([tx, ty], i) => {
    const [ax, ay] = track.entries[i];
    const [bx, by] = track.exits[i];
    const bend = track.bend(i);
    const parts = bend ? 12 : 4;
    for (let k = i === 0 ? 0 : 1; k <= parts; k++) {
      const t = k / parts;
      if (!bend) {
        points.push({ x: tx + 0.5 + ax * (t - 0.5), z: ty + 0.5 + ay * (t - 0.5), dx: ax, dz: ay, bend, i, k });
        continue;
      }
      const sin = Math.sin((t * Math.PI) / 2);
      const cos = Math.cos((t * Math.PI) / 2);
      points.push({
        x: tx + 0.5 + (bx - ax) / 2 + (ax * sin - bx * cos) / 2,
        z: ty + 0.5 + (by - ay) / 2 + (ay * sin - by * cos) / 2,
        dx: ax * cos + bx * sin,
        dz: ay * cos + by * sin,
        bend, i, k,
      });
    }
  });
  return points;
}

// A flat band along the road, from `left` to `right` of its middle. pick returns its color, or null for a gap.
// fade gives the opacity on both sides, for a band that melts into what is below.
function band(points, left, right, height, pick, { fade, map } = {}) {
  const positions = [];
  const colors = [];
  const [first, second] = fade ?? [1, 1];
  for (let n = 1; n < points.length; n++) {
    const shade = pick(points[n]);
    if (!shade) continue;
    const corner = (p, side) => [p.x - p.dz * side, height, p.z + p.dx * side];
    const [a, b] = [points[n - 1], points[n]];
    positions.push(
      ...corner(a, left), ...corner(b, left), ...corner(b, right),
      ...corner(a, left), ...corner(b, right), ...corner(a, right),
    );
    for (const alpha of [first, first, second, first, second, second]) colors.push(shade.r, shade.g, shade.b, alpha);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 4));
  geometry.setAttribute('uv', new Float32BufferAttribute(positions.flatMap((value, n) => (n % 3 === 1 ? [] : [value])), 2));
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({
    vertexColors: true, roughness: 0.8, side: DoubleSide, map: map ?? null, bumpMap: map ?? null, bumpScale: 1.5, transparent: Boolean(fade), depthWrite: !fade,
  }));
  mesh.receiveShadow = true;
  return mesh;
}

// A dark pillar with a line of light, as in the tombs of old machines.
function monolith(x, z) {
  const group = new Group();
  const pillar = new Mesh(new CylinderGeometry(0.1, 0.2, 0.8, 4).rotateY(Math.PI / 4), metal(color('--night'), { flatShading: true }));
  pillar.position.y = 0.4;
  pillar.castShadow = pillar.receiveShadow = true;
  const strip = new Mesh(new BoxGeometry(0.035, 0.6, 0.02), neon(color('--sun'), 2.2));
  strip.position.set(0, 0.42, 0.11);
  strip.rotation.x = -0.088;
  const cap = new Mesh(new BoxGeometry(0.09, 0.03, 0.09), neon(color('--sun'), 2.2));
  cap.position.y = 0.81;
  const light = glow(color('--sun'), 1.5, 0.45);
  light.position.set(0, 0.6, 0.1);
  group.add(pillar, strip, cap, light);
  group.position.set(x, 0, z);
  return group;
}

function box(width, height, depth, material, x, y, z) {
  const mesh = new Mesh(new RoundedBoxGeometry(width, height, depth, 2, Math.min(width, height, depth) * 0.3), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

// A solid with the given side view, as [x, y] points, centered on z.
function profile(points, width, bevel, material) {
  const shape = new Shape(points.map(([x, y]) => new Vector2(x, y)));
  const depth = width - 2 * bevel;
  const geometry = new ExtrudeGeometry(shape, { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 });
  const mesh = new Mesh(geometry.translate(0, 0, -depth / 2), material);
  mesh.castShadow = true;
  return mesh;
}

// Points toward +x.
function buildCar(value) {
  const car = new Group();
  const body = new MeshPhysicalMaterial({ color: value, metalness: 0.35, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.08 });
  const dark = metal(color('--ink'), { roughness: 0.25 });
  const glass = metal(color('--ink'), { metalness: 0.9, roughness: 0.08 });
  const light = neon(color('--mist'), 2.5);
  const red = neon(new Color(0xff3b3b), 3); // brake lights are red whatever the style
  car.add(
    profile([[-0.2, 0.06], [-0.2, 0.1], [-0.12, 0.115], [0.04, 0.11], [0.17, 0.08], [0.2, 0.06]], 0.2, 0.02, body),
    profile([[-0.13, 0.12], [-0.08, 0.158], [0, 0.158], [0.07, 0.12]], 0.15, 0.015, glass),
    box(0.1, 0.012, 0.12, body, -0.04, 0.176, 0),
    box(0.05, 0.014, 0.22, dark, -0.2, 0.17, 0),
    box(0.03, 0.02, 0.25, dark, 0.19, 0.055, 0), // front blade
    box(0.24, 0.02, 0.23, dark, 0, 0.055, 0), // skirts
    box(0.025, 0.02, 0.02, body, 0.045, 0.135, 0.105), // mirrors
    box(0.025, 0.02, 0.02, body, 0.045, 0.135, -0.105),
    ...[0.022, -0.022].map((z) => box(0.1, 0.004, 0.022, dark, -0.04, 0.184, z)), // stripes on the roof
    box(0.02, 0.05, 0.015, dark, -0.19, 0.14, 0.07),
    box(0.02, 0.05, 0.015, dark, -0.19, 0.14, -0.07),
    box(0.03, 0.02, 0.045, light, 0.2, 0.082, 0.065),
    box(0.03, 0.02, 0.045, light, 0.2, 0.082, -0.065),
  );
  const brakes = [0.065, -0.065].map((z) => box(0.02, 0.02, 0.055, red, -0.217, 0.092, z));
  const brakeLight = glow(new Color(0xff3b3b), 0.35, 0.7);
  brakeLight.position.set(-0.25, 0.1, 0);
  car.add(...brakes, brakeLight);
  // Light under the car, and on the road ahead of it.
  const flat = (value, width, depth, x, opacity) => {
    const mesh = new Mesh(new PlaneGeometry(width, depth).rotateX(-Math.PI / 2), new MeshBasicMaterial({
      map: haloTexture(), color: value, opacity, transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    mesh.position.set(x, 0.022, 0);
    return mesh;
  };
  const shadow = flat(new Color(0x000000), 0.62, 0.4, 0, 0.75);
  shadow.material.blending = NormalBlending;
  shadow.position.y = 0.012;
  car.add(shadow, flat(value, 0.9, 0.6, 0, 0.3), flat(color('--mist'), 0.9, 0.42, 0.42, 0.4));
  const tire = new CylinderGeometry(0.052, 0.052, 0.05, 20).rotateX(Math.PI / 2);
  const rubber = paint(color('--ink'), { roughness: 0.9 });
  const rim = new CylinderGeometry(0.03, 0.03, 0.054, 5).rotateX(Math.PI / 2);
  const alloy = metal(color('--mist'), { roughness: 0.2, flatShading: true });
  const wheels = [[0.125, 0.1], [0.125, -0.1], [-0.125, 0.1], [-0.125, -0.1]].map(([x, z]) => {
    const wheel = new Mesh(tire, rubber);
    wheel.position.set(x, 0.052, z);
    wheel.castShadow = true;
    wheel.add(new Mesh(rim, alloy));
    car.add(wheel);
    return wheel;
  });
  car.scale.setScalar(1.2);
  return { car, front: wheels.slice(0, 2), brakes: [...brakes, brakeLight] };
}

// A number in a disc, to tell cars apart.
function numberTexture(number) {
  return drawnTexture(64, (ctx) => {
    ctx.fillStyle = `#${color('--ink').getHexString()}`;
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = `#${color('--mist').getHexString()}`;
    ctx.font = '700 38px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(number, 32, 34);
  });
}

// From dark to light, away from the green of the visitor's car.
export const rivalColor = (shade) => color('--night').lerp(color('--steel'), 0.6).lerp(color('--mist'), shade);

// Paint on the road or on a banner. What is drawn is kept from one track to the next.
const drawn = {};
function painted(name, width, depth, drawing, { bright = false } = {}) {
  drawn[name] ??= Object.assign(drawnTexture(256, drawing), { anisotropy: 8 });
  const material = bright
    ? new MeshBasicMaterial({ map: drawn[name], transparent: true, depthWrite: false })
    : paint(0xffffff, { map: drawn[name], transparent: true, depthWrite: false, roughness: 0.9 });
  const mesh = new Mesh(new PlaneGeometry(width, depth).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), material); // read by the drivers
  mesh.receiveShadow = !bright;
  return mesh;
}
const css = (name) => `#${color(name).getHexString()}`;
const word = (text) => (ctx) => {
  ctx.fillStyle = css('--mist');
  ctx.font = `800 100px ${getComputedStyle(document.documentElement).getPropertyValue('--display')}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.setTransform(1, 0, 0, 2.6, 0, 0); // long letters, like on real tracks
  ctx.fillText(text, 128, 51, 246);
};
const squares = (ctx) => {
  for (let n = 0; n < 32; n++) {
    ctx.fillStyle = css((n + (n >> 3)) % 2 ? '--mist' : '--ink');
    ctx.fillRect((n % 8) * 32, (n >> 3) * 64, 32, 64);
  }
};

// Both ends of the track: a round-cornered platform in the middle of a tile, the driving direction being +x.
function platform() {
  const group = new Group();
  const size = 0.98;
  const slab = (width, height, material) => {
    const shape = new Mesh(new RoundedBoxGeometry(width, height, width, 4, height / 2), material);
    shape.receiveShadow = true;
    return shape;
  };
  group.add(slab(size, 0.02, metal(color('--steel').multiplyScalar(0.35), { roughness: 0.6 })));
  return group;
}

// A beam over the road, on two pillars.
function arch(x, top) {
  const group = new Group();
  const post = metal(color('--night').lerp(color('--steel'), 0.35));
  for (const side of [-1, 1]) {
    group.add(
      box(0.12, 0.05, 0.12, post, 0, 0.03, side * (ROAD + 0.07)),
      box(0.07, 0.6, 0.07, post, 0, 0.3, side * (ROAD + 0.07)),
    );
  }
  group.add(box(0.19, 0.08, 2 * ROAD + 0.28, post, 0, 0.62, 0));
  top.position.y = 0.665;
  group.add(top);
  group.position.x = x;
  return group;
}

// Boxes painted for the cars, and a row of lamps that turn green when the race starts.
function buildStart() {
  const group = platform();
  const white = paint(color('--mist'), { roughness: 0.9 });
  const mark = (width, depth, x, z) => {
    const mesh = new Mesh(new PlaneGeometry(width, depth).rotateX(-Math.PI / 2), white);
    mesh.position.set(x, 0.024, z);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  mark(0.05, 2 * ROAD - 0.06, 0.34, 0);
  for (const z of [-0.2, 0.2]) {
    mark(0.02, 0.26, 0.27, z);
    for (const side of [-0.13, 0.13]) mark(0.12, 0.02, 0.21, z + side);
  }
  const text = painted('start', 0.6, 0.16, word(t('START')));
  text.position.set(-0.4, 0.025, 0);
  const row = new Group();
  const lights = [-0.28, -0.14, 0, 0.14, 0.28].map((z) => {
    const lamp = new Mesh(new CylinderGeometry(0.05, 0.05, 0.02, 24), neon(color('--sun'), 1));
    lamp.position.set(0, 0.005, z);
    const halo = glow(color('--sun'), 0.55, 0);
    halo.position.set(0, 0.06, z);
    row.add(lamp, halo);
    return { lamp, halo };
  });
  group.add(text, arch(0.5, row));
  return { group, text, lights };
}

// The run ends when the car enters the tile: squares across the road there, under a banner with the same ones.
function buildFinish() {
  const group = platform();
  const line = painted('squares', 2 * ROAD, 0.38, squares);
  line.position.set(-0.3, 0.024, 0);
  const text = painted('finish', 0.7, 0.3, word(t('FINISH')));
  text.position.set(0.12, 0.025, 0);
  const banner = new Group();
  banner.add(painted('squares', 2 * ROAD + 0.2, 0.13, squares, { bright: true }));
  for (const side of [-1, 1]) banner.add(box(0.025, 0.03, 2 * ROAD + 0.28, neon(color('--sun'), 2.2), side * 0.09, 0, 0));
  group.add(line, text, arch(-0.46, banner));
  // A wall of light stops the cars at the end, and a beacon stands on each side.
  group.add(box(0.06, 0.09, 2 * ROAD, metal(color('--night')), 0.42, 0.045, 0), box(0.03, 0.03, 2 * ROAD - 0.06, neon(color('--sun'), 2.2), 0.42, 0.1, 0));
  for (const side of [-1, 1]) {
    const halo = glow(color('--sun'), 1.1, 0.45);
    halo.position.set(-0.46, 0.62, side * (ROAD + 0.07));
    group.add(halo);
  }
  return { group, text };
}

// null without 3D support.
export function createRacerView(canvas) {
  const stage = createStage(SIZE, 2048, { bloom: 0.45, daylight: 0.72, vignette: 0.4, dusk: 1.3 });
  if (!stage) return null;
  const { scene, sun, sky, look, render } = stage;
  // Late in the day: a low sun, and long shadows.
  sun.intensity *= 2;
  sun.position.set(SIZE / 2 - 9, 10, SIZE / 2 - 6);
  sky.intensity *= 0.8;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ground = lawn(60, 60, 2.2);
  ground.position.set(SIZE / 2, 0, SIZE / 2);
  scene.add(ground);

  const whole = { x: SIZE / 2, z: SIZE / 2, width: SIZE + 1 }; // what the camera shows of the track from far away
  const float = floatingLights(scene, SIZE, 60, color('--sun'), 0.16, 0.8);
  const tar = grain(1.6, 0.5);

  // Mist that drifts just above the ground: a few thin sheets, one over the other. It opens around the car that is followed.
  const mist = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tone: { value: color('--dusk').lerp(color('--mist'), 0.35).multiplyScalar(0.62) }, now: { value: 0 }, car: { value: new Vector2() } },
    vertexShader: `varying vec3 at;
      void main() { at = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0); }`,
    fragmentShader: `uniform vec3 tone; uniform float now; uniform vec2 car; varying vec3 at;
      float dice(vec2 cell) { return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 spot) {
        vec2 cell = floor(spot);
        vec2 in1 = fract(spot);
        in1 *= in1 * (3.0 - 2.0 * in1);
        return mix(mix(dice(cell), dice(cell + vec2(1.0, 0.0)), in1.x), mix(dice(cell + vec2(0.0, 1.0)), dice(cell + 1.0), in1.x), in1.y);
      }
      void main() {
        vec2 spot = at.xz * 0.55 + vec2(now * 0.05 + at.y * 3.0, now * 0.02) + 40.0;
        float thick = 0.55 * noise(spot) + 0.3 * noise(spot * 2.3 + now * 0.04) + 0.15 * noise(spot * 5.1);
        gl_FragColor = vec4(tone, 0.2 * smoothstep(0.38, 0.8, thick) * (0.25 + 0.75 * smoothstep(0.3, 1.5, distance(at.xz, car))));
      }`,
  });
  for (const height of [0.07, 0.17, 0.28]) {
    const sheet = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), mist);
    sheet.position.set(SIZE / 2, height, SIZE / 2);
    sheet.renderOrder = 1; // over the marks on the ground
    scene.add(sheet);
  }

  const mine = buildCar(color('--sun'));
  scene.add(mine.car);
  // Real headlights for the visitor's car only: each lamp slows down the whole scene.
  const beam = new SpotLight(color('--mist'), 16, 4, 0.5, 0.7, 1.4);
  beam.position.set(0.15, 0.3, 0);
  beam.target.position.set(1.6, 0, 0);
  mine.car.add(beam, beam.target);
  const pose = new Object3D();
  let others = [];
  const sights = [];

  // What an AI sees from a car: an oval and its rays, up to the edges of the road.
  function sightAround(index) {
    if (sights[index]) return sights[index];
    const group = new Group();
    const flat = (geometry, opacity) => new InstancedMesh(
      geometry.rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ transparent: true, opacity, depthWrite: false }),
      RAYS_MAX,
    );
    const lines = flat(new PlaneGeometry(1, 0.014).translate(0.5, 0, 0), 0.7);
    const ends = flat(new CircleGeometry(0.045, 16), 1);
    const shape = new Shape(oval(RAYS_MAX).map(([x, y]) => new Vector2(x, -y)));
    const zone = new Mesh(new ShapeGeometry(shape).rotateX(-Math.PI / 2), new MeshBasicMaterial({
      color: color('--sun'), transparent: true, opacity: 0.07, depthWrite: false,
    }));
    group.add(zone, lines, ends);
    group.position.y = 0.03;
    for (const part of group.children) part.frustumCulled = false;
    scene.add(group);
    return (sights[index] = { group, lines, ends });
  }

  const found = color('--sun').multiplyScalar(1.4);
  const nothing = color('--steel');
  function drawSight(index, { position, rotation }, rays, shares) {
    const { group, lines, ends } = sightAround(index);
    group.position.x = position.x;
    group.position.z = position.z;
    group.rotation.y = rotation.y;
    lines.count = ends.count = rays.length;
    rays.forEach(([x, y], n) => {
      const share = shares[n];
      pose.position.set(0, 0, 0);
      pose.rotation.set(0, -Math.atan2(y, x), 0);
      pose.scale.set(Math.hypot(x, y) * share, 1, 1);
      pose.updateMatrix();
      lines.setMatrixAt(n, pose.matrix);
      lines.setColorAt(n, share < 1 ? found : nothing);
      pose.position.set(x * share, 0.005, y * share);
      pose.scale.setScalar(share < 1 ? 1 : 0); // no dot when there is no edge that close
      pose.updateMatrix();
      ends.setMatrixAt(n, pose.matrix);
      ends.setColorAt(n, found);
    });
    for (const part of [lines, ends]) part.instanceMatrix.needsUpdate = part.instanceColor.needsUpdate = true;
  }

  // One car per rival, given as { number, shade }: shade goes from 0, dark, to 1, light.
  function setRivals(rivals) {
    for (const { car } of others) {
      scene.remove(car);
      car.traverse((part) => {
        part.geometry?.dispose();
        if (part.isSprite) part.material.map.dispose();
        part.material?.dispose();
      });
    }
    others = rivals.map(({ number, shade }) => {
      const built = buildCar(rivalColor(shade));
      const label = new Sprite(new SpriteMaterial({ map: numberTexture(number), depthTest: false }));
      label.scale.setScalar(0.24);
      label.position.y = 0.42;
      built.car.add(label);
      scene.add(built.car);
      return built;
    });
  }

  const puffs = Array.from({ length: PUFFS }, () => {
    const puff = glow(color('--steel'), 1, 0);
    puff.material.blending = NormalBlending;
    puff.age = Infinity;
    scene.add(puff);
    return puff;
  });
  let puffed = 0;

  const marks = new InstancedMesh(
    new PlaneGeometry(0.16, 0.035).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0x05030f, transparent: true, opacity: 0.45, depthWrite: false }),
    MARKS,
  );
  marks.frustumCulled = false;
  scene.add(marks);
  let marked = 0;

  // Sparks when the car that is followed crosses the finish line.
  const party = new Group();
  party.scale.setScalar(0.55);
  scene.add(party);
  const sparks = [-0.8, 0.8].map((z) => ({ z, ...createSparks(party, 40) }));
  let celebrated = false;
  let lights = []; // of the start

  let scenery = new Group();
  function setTrack(track) {
    scenery.traverse((part) => {
      part.geometry?.dispose();
      part.material?.dispose(); // not its texture: the next track has the same
      if (part.isInstancedMesh) part.dispose();
    });
    scene.remove(scenery);
    scenery = new Group();
    scene.add(scenery);

    const line = middleLine(track);
    const white = color('--mist');
    const asphalt = color('--ink').lerp(color('--steel'), 0.08);
    const black = new Color(0x000000);
    const earth = color('--ink').lerp(color('--night'), 0.4);
    const curb = [color('--sun'), color('--steel')];
    scenery.add(band(line, -ROAD, ROAD, 0.012, () => asphalt, { map: tar }));
    for (const side of [-1, 1]) {
      scenery.add(
        // Bare earth next to the road, and the rubber left where most wheels go.
        band(line, side * ROAD, side * (ROAD + 0.2), 0.008, () => earth, { fade: [0.9, 0] }),
        band(line, side * 0.1, side * 0.19, 0.013, () => black, { fade: [0.32, 0] }),
        band(line, side * 0.1, side * 0.01, 0.013, () => black, { fade: [0.32, 0] }),
        band(line, side * (ROAD - 0.03), side * ROAD, 0.016, () => white),
        band(line, side * ROAD, side * (ROAD + 0.09), 0.02, (p) => (p.bend ? curb[Math.floor((p.k - 1) / 2) % 2] : null)),
      );
    }
    scenery.add(band(line, -0.012, 0.012, 0.016, (p) => (p.k % 4 === 1 && p.i > 0 && p.i < track.length ? color('--sky') : null)));

    const [start, finish] = [buildStart(), buildFinish()];
    lights = start.lights;
    [[start, 0], [finish, -1]].forEach(([{ group, text }, end]) => {
      const [x, y] = track.tiles.at(end);
      const [dx, dy] = track.exits.at(end);
      group.position.set(x + 0.5, 0, y + 0.5);
      group.rotation.y = -Math.atan2(dy, dx);
      if (dy > 0) text.rotation.y = Math.PI; // never upside down for us
      scenery.add(group);
    });
    party.position.set(finish.group.position.x, 0, finish.group.position.z);
    party.rotation.y = finish.group.rotation.y;
    celebrated = false;

    // The view from far away shows the track as large as it can.
    const [[left, right], [top, bottom]] = [0, 1].map((axis) => {
      const line = track.tiles.map((tile) => tile[axis]);
      return [Math.min(...line), Math.max(...line) + 1];
    });
    Object.assign(whole, { x: (left + right) / 2, z: (top + bottom) / 2, width: Math.max(right - left, bottom - top) + 1 });

    // Trees, rocks and grass everywhere but on the track, and around it so the camera never sees their edge.
    const free = [];
    for (let x = left - 5; x < right + 5; x++) {
      for (let y = top - 5; y < bottom + 5; y++) if (track.at(x + 0.5, y + 0.5) === undefined) free.push([x, y]);
    }
    // A few of the tiles in the field hold a glowing monolith instead.
    const near = free.filter(([x, y]) => x >= left && y >= top && x < right && y < bottom);
    const monoliths = new Set(Array.from({ length: Math.ceil(near.length / 8) }, () => near[Math.floor(Math.random() * near.length)]));
    for (const [x, y] of monoliths) scenery.add(monolith(x + 0.5, y + 0.5));

    const scatter = (count, lowest, spread) => free.filter((tile) => !monoliths.has(tile)).flatMap(([x, y]) =>
      Array.from({ length: Math.floor(Math.random() * (count + 1)) }, () => (
        [x + 0.15 + Math.random() * 0.7, y + 0.15 + Math.random() * 0.7, lowest + Math.random() * spread]
      )));
    const [from, to] = [0.25, 0.65].map((share) => color('--night').lerp(color('--green'), share));
    const gray = color('--sky');
    const crop = (geometry, material, spots, { shade = () => from.clone().lerp(to, Math.random()).lerp(gray, Math.random() * 0.07), shadow = true, height = 0 } = {}) => {
      const mesh = new InstancedMesh(geometry, material, spots.length);
      spots.forEach(([x, z, scale], n) => {
        pose.rotation.set(0, x * 40, 0);
        pose.scale.setScalar(scale);
        pose.position.set(x, height * scale, z);
        pose.updateMatrix();
        mesh.setMatrixAt(n, pose.matrix);
        mesh.setColorAt(n, shade());
      });
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      scenery.add(mesh);
    };
    const trees = scatter(2, 0.6, 0.7);
    // Woods of pines, with rounder trees between them.
    const isPine = ([x, z]) => patches(x * 0.35 + 9, z * 0.35) > 0.42;
    crop(pine(), foliage(0.05), trees.filter(isPine));
    crop(oak(), foliage(0.04), trees.filter((tree) => !isPine(tree)));
    crop(bush(), foliage(0.05), scatter(1, 0.4, 0.5), { shadow: false });
    crop(new DodecahedronGeometry(0.09), paint(0xffffff, { flatShading: true, roughness: 0.9 }), scatter(1, 0.4, 0.9), { height: 0.05, shade: () => color('--night').lerp(color('--steel'), 0.3 + Math.random() * 0.4) });
    // Grass grows in patches, like the greener spots of the ground. Bushes and grass cast no shadow: too small to miss it.
    const thick = ([x, z]) => patches((x - SIZE / 2) / 2.2, (z - SIZE / 2) / 2.2) > Math.random() * 0.8;
    const fresh = color('--night').lerp(color('--green'), 0.75);
    crop(tuft(), blades(0.25), scatter(44, 0.09, 0.09).filter((spot) => spot[0] > left - 3 && spot[0] < right + 3 && spot[1] > top - 3 && spot[1] < bottom + 3 && thick(spot)), { shadow: false, shade: () => to.clone().lerp(fresh, Math.random()) });
    scenery.add(feet(trees));
    clearMarks();
  }

  function clearMarks() {
    marked = 0;
    marks.count = 0;
  }

  // Leaves tire marks behind a car that slides, and dust behind one on the grass. Call it once per step.
  function mark(game) {
    const [hx, hy] = game.heading;
    if ((game.lost && game.speed > 0.035) || Math.abs(game.slide) > 0.016) { // dust, or smoke from the tires
      const puff = puffs[puffed++ % PUFFS];
      puff.age = 0;
      puff.position.set(game.x - hx * 0.2, 0.1, game.y - hy * 0.2);
    }
    if (Math.abs(game.slide) < 0.007) return;
    for (const side of [-0.12, 0.12]) {
      pose.position.set(game.x - hx * 0.14 - hy * side, 0.026, game.y - hy * 0.14 + hx * side);
      pose.rotation.set(0, -Math.atan2(hy * game.speed + hx * game.slide, hx * game.speed - hy * game.slide), 0);
      pose.scale.set(Math.hypot(game.speed, game.slide) / 0.14, 1, 1); // each one ends where the next begins
      pose.updateMatrix();
      marks.setMatrixAt(marked++ % MARKS, pose.matrix);
    }
    marks.count = Math.min(marked, MARKS);
    marks.instanceMatrix.needsUpdate = true;
  }

  const eye = { ...whole };

  // before and game are the last two steps, progress goes from 0 to 1 between them, elapsed is in ms.
  // seen lists the cars to draw with their sight: 0 for the visitor's, then 1 for the first rival, and so on.
  // followed is the car the camera follows, counted the same way. The visitor's is only there when it is that one.
  function draw({ before, game, action, rivals, progress, close, elapsed, seen = [], followed = 0 }) {
    const between = (a, b) => a + (b - a) * progress;
    const ease = (rate) => 1 - Math.exp(-elapsed / rate);
    function place({ car, front, brakes }, was, now, chosen, lane) {
      const hx = between(was.heading[0], now.heading[0]);
      const hy = between(was.heading[1], now.heading[1]);
      const wheel = between(was.wheel, now.wheel);
      // It leans out of bends and shakes on the grass.
      const shake = now.lost ? (Math.random() - 0.5) * 0.12 : 0;
      car.position.set(between(was.x, now.x) - hy * lane, 0.015, between(was.y, now.y) + hx * lane);
      car.rotation.set(wheel * now.speed * 0.9 + shake, -Math.atan2(hy, hx), 0);
      for (const tire of front) tire.rotation.y = -wheel * 0.5;
      for (const lamp of brakes) lamp.visible = chosen > 2;
    }
    place(mine, before, game, action, 0);
    mine.car.visible = !followed;
    // Cars go through each other: a small shift to the side keeps rivals visible when they are level.
    others.forEach((built, n) => place(built, rivals[n].before, rivals[n].game, rivals[n].action, [0.14, -0.14, 0.07, -0.07][n % 4]));
    for (const { group } of sights) group.visible = false;
    seen.forEach((index, n) => {
      const { car } = [mine, ...others][index];
      const now = index ? rivals[index - 1].game : game;
      drawSight(n, car, now.oval, now.sight());
      sights[n].group.visible = true;
    });

    const target = followed ? rivals[followed - 1] : { before, game };
    const x = between(target.before.x, target.game.x);
    const z = between(target.before.y, target.game.y);
    const hx = between(target.before.heading[0], target.game.heading[0]);
    const hy = between(target.before.heading[1], target.game.heading[1]);
    for (const puff of puffs) {
      puff.age += elapsed;
      const life = Math.min(1, puff.age / 700);
      puff.material.opacity = 0.35 * (1 - life);
      puff.visible = life < 1;
      puff.scale.setScalar(0.2 + 0.5 * life);
    }

    // Close to the car and a little ahead of it while driving, over the whole track otherwise.
    const wanted = close
      ? { x: x + hx, z: z + hy, width: CLOSE * (1 + 1.2 * target.game.speed) }
      : whole;
    for (const key in eye) eye[key] += (wanted[key] - eye[key]) * ease(close ? 260 : 500);
    // The lamps light up when the race starts.
    const steps = Math.max(game.steps, ...rivals.map((rival) => rival.game.steps));
    for (const { lamp, halo } of lights) {
      lamp.material.color.copy(color(steps ? '--sun' : '--steel')).multiplyScalar(steps ? 2.4 : 0.5);
      halo.material.opacity = steps ? 0.5 : 0;
    }
    if (!target.game.finished) celebrated = false;
    else if (!celebrated) {
      celebrated = true;
      if (!calm) for (const { z, burst } of sparks) burst({ x: -0.8, z }, color('--sun').lerp(color('--mist'), 0.5).multiplyScalar(4), [0.6, 0], 0.4, 1500);
    }
    for (const { update } of sparks) update(elapsed);
    breeze.value = calm ? 0 : performance.now() / 1000;
    mist.uniforms.now.value = breeze.value;
    mist.uniforms.car.value.set(x, z);
    float();
    look(eye.x, eye.z, eye.width, TILT);
    render(canvas);
  }

  return { setTrack, setRivals, clearMarks, mark, draw };
}
