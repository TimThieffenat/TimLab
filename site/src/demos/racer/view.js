// Draws Racer in 3D. The rules are in game.js: nothing here changes them.
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, NormalBlending,
  Object3D, PlaneGeometry, Shape, ShapeGeometry, SpotLight, Sprite, SpriteMaterial, Vector2,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { color, createStage, drawnTexture, floatingLights, glow, grain, haloTexture, metal, neon, paint } from '../scene.js';
import { oval, ROAD, SIZE } from './game.js';

const RAYS_MAX = 32;
const MARKS = 500; // tyre marks kept on the road
const TILT = 0.42;
const PUFFS = 40; // clouds of dust
const CLOSE = 4.6; // tiles seen while driving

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
    vertexColors: true, roughness: 0.8, side: DoubleSide, map: map ?? null, transparent: Boolean(fade), depthWrite: !fade,
  }));
  mesh.receiveShadow = true;
  return mesh;
}

// Gives each corner of a solid a shade that goes from dark at the bottom to light at the top.
function shaded(geometry, dark, light) {
  const solid = geometry.index ? geometry.toNonIndexed() : geometry;
  solid.computeBoundingBox();
  const { min, max } = solid.boundingBox;
  const spots = solid.getAttribute('position');
  const colors = [];
  for (let n = 0; n < spots.count; n++) {
    const shade = dark.clone().lerp(light, (spots.getY(n) - min.y) / (max.y - min.y));
    colors.push(shade.r, shade.g, shade.b);
  }
  return solid.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

// Trees stand on y = 0. Their shades multiply the green of each one.
const grey = (value) => new Color(value, value, value);
const trunk = (height) => shaded(new CylinderGeometry(0.022, 0.036, height, 6).translate(0, height / 2, 0), new Color(0.5, 0.36, 0.28), new Color(0.7, 0.5, 0.4));
const pine = () => mergeGeometries([
  trunk(0.16),
  ...[[0.21, 0.2, 0.2], [0.175, 0.19, 0.31], [0.135, 0.18, 0.42], [0.09, 0.17, 0.53]].map(([radius, height, y], n) =>
    shaded(new ConeGeometry(radius, height, 9).rotateY(n * 1.1).translate(0, y, 0), grey(0.45 + n * 0.1), grey(1.15 + n * 0.2))),
]);
const oak = () => mergeGeometries([
  trunk(0.22),
  ...[[0.17, 0, 0.32, 0], [0.12, 0.11, 0.27, 0.06], [0.125, -0.1, 0.29, -0.07], [0.11, 0.02, 0.44, 0.03]].map(([radius, x, y, z]) =>
    shaded(new IcosahedronGeometry(radius, 1).rotateY(x * 30).translate(x, y, z), grey(0.4), grey(1.2))),
]);

// Bends whatever is drawn with this material in the wind, more at the top. time is shared by all.
const time = { value: 0 };
function inTheWind(material, strength) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = `uniform float time;\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 root = instanceMatrix[3].xyz;
      transformed.xz += position.y * ${strength} * vec2(sin(time * 1.6 + root.x * 0.9 + root.z * 0.6), sin(time * 1.1 + root.z)) ;`)}`;
  };
  return material;
}

// Smooth random heights between 0 and 1, for the patches of the grass.
function patches(x, z) {
  const dice = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const [a, b] = [Math.floor(x), Math.floor(z)];
  const ease = (t) => t * t * (3 - 2 * t);
  const [u, v] = [ease(x - a), ease(z - b)];
  return (dice(a, b) * (1 - u) + dice(a + 1, b) * u) * (1 - v) + (dice(a, b + 1) * (1 - u) + dice(a + 1, b + 1) * u) * v;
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

// Points towards +x.
function buildCar(value) {
  const car = new Group();
  const body = metal(value, { metalness: 0.35, roughness: 0.45 });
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
  const tyre = new CylinderGeometry(0.052, 0.052, 0.05, 20).rotateX(Math.PI / 2);
  const rubber = paint(color('--ink'), { roughness: 0.9 });
  const rim = new CylinderGeometry(0.03, 0.03, 0.054, 5).rotateX(Math.PI / 2);
  const alloy = metal(color('--mist'), { roughness: 0.2, flatShading: true });
  const wheels = [[0.125, 0.1], [0.125, -0.1], [-0.125, 0.1], [-0.125, -0.1]].map(([x, z]) => {
    const wheel = new Mesh(tyre, rubber);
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

// null without 3D support.
export function createRacerView(canvas) {
  const stage = createStage(SIZE, 2048, { bloom: 0.45, daylight: 0.72, vignette: 0.4 });
  if (!stage) return null;
  const { scene, sun, look, render } = stage;
  sun.color.set(0xfff1de); // late in the day
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ground = new Mesh(
    new PlaneGeometry(60, 60, 100, 100).rotateX(-Math.PI / 2),
    paint(0xffffff, { roughness: 1, map: grain(24, 0.4), vertexColors: true }),
  );
  const [dry, lush] = [color('--night').lerp(color('--green'), 0.08), color('--night').lerp(color('--green'), 0.34)];
  const spots = ground.geometry.getAttribute('position');
  const greens = [];
  for (let n = 0; n < spots.count; n++) {
    const [x, z] = [spots.getX(n), spots.getZ(n)];
    const shade = dry.clone().lerp(lush, 0.65 * patches(x * 0.45, z * 0.45) + 0.35 * patches(x * 1.3 + 40, z * 1.3));
    greens.push(shade.r, shade.g, shade.b);
  }
  ground.geometry.setAttribute('color', new Float32BufferAttribute(greens, 3));
  ground.position.set(SIZE / 2, 0, SIZE / 2);
  ground.receiveShadow = true;
  scene.add(ground);

  const float = floatingLights(scene, SIZE, 60, color('--sun'), 0.16, 0.8);
  const tar = grain(1.6, 0.5);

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
    const kerb = [color('--sun'), color('--steel')];
    scenery.add(band(line, -ROAD, ROAD, 0.012, () => asphalt, { map: tar }));
    for (const side of [-1, 1]) {
      scenery.add(
        // Bare earth next to the road, and the rubber left where most wheels go.
        band(line, side * ROAD, side * (ROAD + 0.2), 0.008, () => earth, { fade: [0.9, 0] }),
        band(line, side * 0.1, side * 0.19, 0.013, () => black, { fade: [0.32, 0] }),
        band(line, side * 0.1, side * 0.01, 0.013, () => black, { fade: [0.32, 0] }),
        band(line, side * (ROAD - 0.03), side * ROAD, 0.016, () => white),
        band(line, side * ROAD, side * (ROAD + 0.09), 0.02, (p) => (p.bend ? kerb[Math.floor((p.k - 1) / 2) % 2] : null)),
      );
    }
    scenery.add(band(line, -0.012, 0.012, 0.016, (p) => (p.k % 4 === 1 ? color('--sky') : null)));

    // The run ends when the car enters the last tile: a checkered line under an arch.
    const [fx, fy] = track.tiles.at(-1);
    const [dx, dy] = track.exits.at(-1);
    const finish = new Group();
    const squares = 8;
    const square = (2 * ROAD) / squares;
    for (let row = 0; row < 2; row++) {
      for (let n = 0; n < squares; n++) {
        const tile = new Mesh(new PlaneGeometry(square, square).rotateX(-Math.PI / 2), paint((row + n) % 2 ? white : color('--ink')));
        tile.position.set(row * square, 0.024, -ROAD + (n + 0.5) * square);
        tile.receiveShadow = true;
        finish.add(tile);
      }
    }
    const post = metal(color('--steel'));
    finish.add(
      box(0.08, 0.62, 0.08, post, 0, 0.31, ROAD + 0.12),
      box(0.08, 0.62, 0.08, post, 0, 0.31, -ROAD - 0.12),
      box(0.1, 0.14, 2 * ROAD + 0.36, post, 0, 0.62, 0),
      box(0.12, 0.05, 2 * ROAD + 0.2, neon(color('--sun'), 2.2), 0, 0.64, 0),
    );
    for (const z of [-0.35, 0, 0.35]) {
      const light = glow(color('--sun'), 0.9, 0.35);
      light.position.set(0, 0.6, z);
      finish.add(light);
    }
    finish.position.set(fx + 0.5 - dx / 2, 0, fy + 0.5 - dy / 2);
    finish.rotation.y = -Math.atan2(dy, dx);
    scenery.add(finish);

    // Trees, rocks and grass everywhere but on the track, and around the field so the camera never sees its edge.
    const free = [];
    for (let x = -5; x < SIZE + 5; x++) {
      for (let y = -5; y < SIZE + 5; y++) if (track.at(x + 0.5, y + 0.5) === undefined) free.push([x, y]);
    }
    // A few of the tiles in the field hold a glowing monolith instead.
    const near = free.filter(([x, y]) => x >= 0 && y >= 0 && x < SIZE && y < SIZE);
    const monoliths = new Set(Array.from({ length: 9 }, () => near[Math.floor(Math.random() * near.length)]));
    for (const [x, y] of monoliths) scenery.add(monolith(x + 0.5, y + 0.5));

    const scatter = (count, lowest, spread) => free.filter((tile) => !monoliths.has(tile)).flatMap(([x, y]) =>
      Array.from({ length: Math.floor(Math.random() * (count + 1)) }, () => (
        [x + 0.15 + Math.random() * 0.7, y + 0.15 + Math.random() * 0.7, lowest + Math.random() * spread]
      )));
    const [from, to] = [0.12, 0.5].map((share) => color('--night').lerp(color('--green'), share));
    const crop = (geometry, spots, height, { shade = () => from.clone().lerp(to, Math.random()), wind = 0 } = {}) => {
      const material = paint(0xffffff, { flatShading: true, roughness: 0.9, vertexColors: geometry.hasAttribute('color') });
      const mesh = new InstancedMesh(geometry, wind ? inTheWind(material, wind) : material, spots.length);
      spots.forEach(([x, z, scale], n) => {
        pose.rotation.set(0, x * 40, 0);
        pose.scale.setScalar(scale);
        pose.position.set(x, height * scale, z);
        pose.updateMatrix();
        mesh.setMatrixAt(n, pose.matrix);
        mesh.setColorAt(n, shade());
      });
      mesh.castShadow = geometry.type !== 'ConeGeometry'; // the grass is too thin for one
      mesh.receiveShadow = true;
      scenery.add(mesh);
    };
    const trees = scatter(2, 0.6, 0.7);
    // Woods of pines, with rounder trees between them.
    const isPine = ([x, z]) => patches(x * 0.35 + 9, z * 0.35) > 0.42;
    crop(pine(), trees.filter(isPine), 0, { wind: 0.05 });
    crop(oak(), trees.filter((tree) => !isPine(tree)), 0, { wind: 0.04 });
    crop(new DodecahedronGeometry(0.09), scatter(1, 0.4, 0.9), 0.05, { shade: () => color('--night').lerp(color('--steel'), 0.3 + Math.random() * 0.4) });
    crop(new ConeGeometry(0.014, 0.1, 3), scatter(18, 0.6, 0.8), 0.045, { wind: 0.25 });
    // The ground is darker at the foot of the trees.
    const shades = new InstancedMesh(
      new PlaneGeometry(0.75, 0.75).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: 0x000000, map: haloTexture(), transparent: true, opacity: 0.6, depthWrite: false }),
      trees.length,
    );
    trees.forEach(([x, z, scale], n) => {
      pose.rotation.set(0, 0, 0);
      pose.scale.setScalar(scale);
      pose.position.set(x, 0.006, z);
      pose.updateMatrix();
      shades.setMatrixAt(n, pose.matrix);
    });
    scenery.add(shades);
    clearMarks();
  }

  function clearMarks() {
    marked = 0;
    marks.count = 0;
  }

  // Leaves tyre marks behind a car that slides, and dust behind one on the grass. Call it once per step.
  function mark(game) {
    const [hx, hy] = game.heading;
    if ((game.lost && game.speed > 0.035) || Math.abs(game.slide) > 0.016) { // dust, or smoke from the tyres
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

  const eye = { x: SIZE / 2, z: SIZE / 2, width: SIZE + 0.6 };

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
      for (const tyre of front) tyre.rotation.y = -wheel * 0.5;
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
      : { x: SIZE / 2, z: SIZE / 2, width: SIZE + 0.6 };
    for (const key in eye) eye[key] += (wanted[key] - eye[key]) * ease(close ? 260 : 500);
    time.value = calm ? 0 : performance.now() / 1000;
    float();
    look(eye.x, eye.z, eye.width, TILT);
    render(canvas);
  }

  return { setTrack, setRivals, clearMarks, mark, draw };
}
