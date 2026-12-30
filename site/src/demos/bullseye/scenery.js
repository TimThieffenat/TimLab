// Where each course of Bullseye takes place: what its floors, walls and crates are made of, what is around them, the sky and
// the light.
//   const scenery = buildScenery(stage, course, 'canyon');   course: what lay() of courses.js gives
//   scenery.update(elapsed, camera);                          once per picture
//   scenery.dispose();                                        before the next one
// It never changes the rules: what looks solid is in the boxes of the course, or out of reach.
import { BoxGeometry, BufferAttribute, Color, CustomBlending, CylinderGeometry, DoubleSide, DstColorFactor, Group, MathUtils, MeshBasicMaterial, OneFactor, PlaneGeometry, Vector3 } from 'three';
import { calm } from '../../calm.js';
import { createCity } from '../city.js';
import { panels, plateBox, span } from '../panels.js';
import { add, discard, merged, plant } from '../parts.js';
import { moon } from '../moon.js';
import { rocky, stone, stones } from '../rocks.js';
import { color, drawnTexture, glow, haloTexture, haze, lamplight, lettering, metal, neon, paint, worn } from '../scene.js';
import { dice, noise, stars, sunset } from '../sky.js';
import { blades, breeze, bush, foliage, leaf, tuft } from '../trees.js';
import { buildLand } from './land.js';
import { carved, CONCRETE, CONTAINER, CRATE, FENCE, MACHINE, MASONRY, ROOF, SHEETS } from './surfaces.js';

const WOOD = 0x6d5644;
const mix = (a, b, share) => color(a).lerp(color(b), share);
const surface = (lines, tone, { size = 5, relief = 0.0012, ...look } = {}) => carved(panels(worn(paint(tone, { roughness: 0.8, envMapIntensity: 0.7, ...look }), size, relief), lines));
const steel = (lines, tone, look) => surface(lines, tone, { metalness: 0.45, roughness: 0.55, ...look });

// from: where the light comes from, seen from the player.
export const PLACES = {
  forest: {
    from: [-0.75, 1, 0.45], sun: 1.9, fog: [18, 120], sky: 0.3,
    land: { high: 0.5, wide: 7, deep: 0.75, wood: 9, snow: 14, ground: ['--steel', 0.2, '--dusk', 0.06], cloud: 0 },
    lamps: { every: 6.5, high: 2.35, strength: 5 }, ivy: true,
    floor: () => surface(CONCRETE, mix('--night', '--steel', 0.42), { relief: 0.0004 }),
    wall: () => surface(FENCE, WOOD),
    crate: () => surface(CRATE, WOOD),
  },
  rooftops: {
    from: [-0.8, 0.9, -0.5], sun: 1.7, fog: [30, 170], sky: 0.34, city: true, lamps: { every: 6, high: 0.72, strength: 2 },
    floor: () => steel(ROOF, mix('--night', '--steel', 0.24), { relief: 0.0003 }),
    wall: () => surface(CONCRETE, mix('--night', '--steel', 0.4)),
    crate: () => steel(MACHINE, mix('--night', '--steel', 0.62)),
  },
  warehouse: {
    from: [-0.6, 1, -0.55], sun: 2.1, fog: [25, 140], sky: 0.4, hall: true, numbers: true,
    floor: () => surface(CONCRETE, mix('--night', '--steel', 0.4), { roughness: 0.55, relief: 0.0004 }),
    wall: () => steel(SHEETS, mix('--night', '--steel', 0.5), { size: 13 }),
    crate: (order) => (order % 2 ? surface(CRATE, WOOD) : steel(CONTAINER, mix('--night', '--steel', 0.45).lerp(color('--green'), 0.12))),
  },
  canyon: {
    from: [-0.7, 1, 0.5], sun: 2.1, fog: [20, 130], sky: 0.4, rock: true,
    land: { high: 1, wide: 0.7, deep: 0.8, bank: 4.6, ground: ['--steel', 0.34, '--ember', 0.1], tile: 4, cloud: 0, margin: 26 },
    lamps: { every: 10, high: 2.2 },
    crate: () => surface(CRATE, WOOD),
  },
  tower: {
    from: [-0.8, 0.8, 0.5], sun: 1.7, fog: [30, 190], sky: 0.42, ruins: true,
    land: { high: 0.95, wide: 21, deep: 11, drifts: 3.4, snow: 9, strata: 0.2, ground: ['--steel', 0.4, '--dusk', 0], cloud: 0.35, sea: 8.6, margin: 56 },
    lamps: { every: 5, high: 0.75 },
    floor: () => surface(MASONRY, mix('--night', '--steel', 0.62)),
    wall: () => surface(MASONRY, mix('--night', '--steel', 0.55)),
    crate: () => surface(MASONRY, mix('--night', '--steel', 0.7)),
  },
};

let pale; // slow to draw: kept from one course to the next

export function buildScenery(stage, course, name) {
  const { scene, sun } = stage;
  const place = PLACES[name];
  const { floors, walls, crates } = course;
  const group = new Group();
  scene.add(group);
  const before = { fog: scene.fog, sky: stage.sky.intensity, sun: sun.intensity };
  scene.fog = haze(...place.fog);
  stage.sky.intensity *= 0.95;
  sun.intensity *= place.sun;

  const boxed = (boxes, material) => boxes.length && add(group, merged(boxes.map((box, n) => plateBox(box, n))), material);
  let land;
  if (place.land) {
    land = buildLand(course, place.land, 3);
    group.add(land.group);
  }
  if (place.rock) carve(group, course, place.land);
  else {
    boxed(floors, place.floor());
    boxed(walls, place.wall());
  }
  for (const odd of [0, 1]) {
    const some = crates.filter((_, n) => n % 2 === odd);
    if (some.length) boxed(some, place.crate(odd));
  }
  if (place.ivy) {
    growIvy(group, course);
    mend(group, course);
    litter(group, course);
  }
  if (place.rock) scatter(group, course);
  if (place.numbers) paintNumbers(group, course);
  if (place.lamps) hangLamps(group, course, place.lamps);
  let city;
  if (place.city) city = buildCity(group, course);
  if (place.hall) buildHall(group, course);
  const flames = place.ruins ? buildRuins(group, course) : [];
  const far = new Group(); // follows the player: it is too far to be reached
  far.add(sunset({ high: place.sky, side: 0.4 }), stars(150, 260, 120, 170));
  pale ??= moon(8); // where the light comes from, but lower, to be seen between the walls
  pale.position.set(place.from[0], 0.42 * Math.hypot(place.from[0], place.from[2]), place.from[2]).setLength(210);
  pale.lookAt(0, 0, 0);
  far.add(pale);
  group.add(far);

  // The light follows the player, by whole dots of its shadow, or the edges would tremble.
  const reach = 17;
  const dot = (2 * reach) / sun.shadow.mapSize.x;
  const from = new Vector3(...place.from).normalize().multiplyScalar(24);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.radius = 1 / dot;
  const [ahead, side, up] = [new Vector3(), new Vector3().crossVectors(from, new Vector3(0, 1, 0)).normalize(), new Vector3()];
  up.crossVectors(side, from).normalize();
  let seconds = 0;
  return {
    update(elapsed, camera) {
      seconds += elapsed / 1000;
      breeze.value = seconds;
      if (land?.mist) land.mist.uniforms.now.value = seconds;
      city?.live(elapsed);
      if (!calm) flames.forEach(({ scale, tall, beat }) => { scale.y = tall * (0.82 + 0.14 * Math.sin(seconds * 9 + beat) + 0.1 * Math.sin(seconds * 23 + 3 * beat)); });
      far.position.copy(camera.position);
      camera.getWorldDirection(ahead).setY(0).normalize().multiplyScalar(reach * 0.62).add(camera.position); // most of it in front
      const [a, b] = [ahead.dot(side), ahead.dot(up)].map((value) => Math.round(value / dot) * dot);
      const c = ahead.dot(from) / from.lengthSq();
      sun.target.position.copy(from).multiplyScalar(c).addScaledVector(side, a).addScaledVector(up, b);
      sun.position.copy(sun.target.position).add(from);
    },
    dispose() {
      far.remove(pale);
      discard(group);
      scene.fog = before.fog;
      stage.sky.intensity = before.sky;
      sun.intensity = before.sun;
    },
  };
}

// The walls of a canyon are cliffs: their rock starts where the box does, never in front of it, and goes on higher up.
function carve(group, { floors, walls }, { ground: [first, share, second, more], tile }) {
  const tone = color('--night').lerp(color(first), share).lerp(color(second), more);
  const fine = ([x0, y0, z0, x1, y1, z1], cell) => {
    const size = [x1 - x0, y1 - y0, z1 - z0];
    return new BoxGeometry(...size, ...size.map((long) => Math.max(1, Math.round(long / cell)))).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  };
  const covered = (shape, shade) => {
    const places = shape.getAttribute('position');
    const cover = new Float32Array(3 * places.count);
    for (let n = 0; n < places.count; n++) cover.set([-1, shade(places.getX(n), places.getY(n), places.getZ(n)), 1], 3 * n);
    return shape.setAttribute('cover', new BufferAttribute(cover, 3));
  };
  // Which way the rock steps back: away from the middle of the floor close by, so that two walls stay joined at a corner.
  const inside = (x, z) => floors.some((box) => x > box[0] && x < box[3] && z > box[2] && z < box[5]);
  const known = new Map();
  const back = (x, z) => {
    const key = `${x.toFixed(2)} ${z.toFixed(2)}`;
    if (known.has(key)) return known.get(key);
    let [sumX, sumZ] = [0, 0];
    for (let n = 0; n < 24; n++) {
      const [dx, dz] = [Math.cos(n * 0.2618), Math.sin(n * 0.2618)];
      for (const far of [0.45, 0.9]) if (inside(x + dx * far, z + dz * far)) [sumX, sumZ] = [sumX - dx, sumZ - dz];
    }
    const long = Math.hypot(sumX, sumZ) || 1;
    const front = Math.min(...floors.map((box) => Math.hypot(Math.max(box[0] - x, 0, x - box[3]), Math.max(box[2] - z, 0, z - box[5])))) < 0.05;
    known.set(key, [sumX / long, sumZ / long, front ? 0 : 1]);
    return known.get(key);
  };
  const cliffs = walls.map(([x0, y0, z0, x1, y1, z1]) => {
    const shape = fine([x0, y0, z0, x1, y1 + 2.4, z1], 0.3);
    const places = shape.getAttribute('position');
    for (let n = 0; n < places.count; n++) {
      const [x, y, z] = [places.getX(n), places.getY(n), places.getZ(n)];
      const [bx, bz, thick] = back(x, z);
      // Beds of rock, one on another, each one a little further back than the last or not.
      const level = (y - y0) * 1.25 + 4 * noise(x * 0.16 + 40, z * 0.16 + 60, 1e6);
      const bed = Math.floor(level);
      const ledge = MathUtils.lerp(dice(bed, 5), dice(bed + 1, 5), MathUtils.smoothstep(level - bed, 0.4, 1));
      const block = noise((x - z) * 0.8 + 90, y * 0.7 + 20 + 0.5 * (x + z), 1e6);
      const high = Math.max(0, y - y0 - 2.8);
      const push = 0.4 * ledge + 0.3 * block * block + high * (0.12 + 0.5 * noise((x + z) * 0.35 + 9, 5, 1e6)) + 1.1 * thick;
      places.setXYZ(n, x + bx * push, y - high * 0.9 * noise(x * 0.75 + 60, z * 0.75 + 90, 1e6) + 1.3 * thick * Math.min(1, high), z + bz * push);
    }
    // Half smooth, half broken: each face keeps some of its own way. None looks down, or it would be a black hole in the rock.
    const broken = shape.toNonIndexed();
    shape.computeVertexNormals();
    const smooth = shape.toNonIndexed().getAttribute('normal');
    broken.computeVertexNormals();
    const ways = broken.getAttribute('normal');
    for (let n = 0; n < ways.count; n++) {
      const [a, b, c] = [0.7 * ways.getX(n) + 0.3 * smooth.getX(n), Math.max(-0.12, 0.7 * ways.getY(n) + 0.3 * smooth.getY(n)), 0.7 * ways.getZ(n) + 0.3 * smooth.getZ(n)];
      const long = Math.hypot(a, b, c) || 1;
      ways.setXYZ(n, a / long, b / long, c / long);
    }
    shape.dispose();
    return covered(broken, (x, y) => 0.5 + 0.55 * MathUtils.smoothstep(y, y0 + 0.5, y0 + 2.4));
  });
  const look = { top: tone, tile, depth: 1.2, around: true };
  add(group, merged(cliffs), rocky(paint(tone, { roughness: 0.95, envMapIntensity: 0.6 }), look));
  const ground = floors.map((box) => covered(fine([box[0] - 1, box[1], box[2] - 1, box[3] + 1, box[4], box[5] + 1], 0.6), // up to the rock, behind the line of the walls
     (x, y, z) => 0.55 + 0.47 * MathUtils.smoothstep(Math.min(...walls.map((wall) => Math.hypot(Math.max(wall[0] - x, 0, x - wall[3]), Math.max(wall[2] - z, 0, z - wall[5])))), 0, 1.1)));
  add(group, merged(ground), rocky(paint(tone.clone().multiplyScalar(1.3), { roughness: 0.95, envMapIntensity: 0.6 }), { ...look, depth: 0.55 }));
}

// Places along the foot of the walls: at the inner face of one, and which way it faces.
function* alongWalls({ legs, walls }, every) {
  for (const [order, { x, y, z, way, from, to, half }] of legs.entries()) for (const side of [-1, 1]) {
    const [r, a] = [[[1, 0], [0, 1], [-1, 0], [0, -1]][way], [[0, -1], [1, 0], [0, 1], [-1, 0]][way]];
    for (let n = 0, at = from; at < to; n++, at += every * (0.4 + 1.2 * dice(n + 40 * order, side + 21))) {
      const spot = (far) => [x + a[0] * at + r[0] * side * far, z + a[1] * at + r[1] * side * far];
      const [wx, wz] = spot(half + 0.1);
      const wall = walls.find((box) => wx > box[0] && wx < box[3] && wz > box[2] && wz < box[5]);
      const [px, pz] = spot(half);
      if (wall) yield { wall, x: px, y, z: pz, tall: wall[4] - y, turn: Math.atan2(-r[0] * side, -r[1] * side), inX: -r[0] * side, inZ: -r[1] * side, luck: dice(n, 50 * order + side + 3) };
    }
  }
}

// Ivy that hangs from the top of the walls, flat against them.
function growIvy(group, course) {
  const strands = [0, 1, 2].map((kind) => merged([[2.6, 1, 0, -0.06], [1.1, 2.6, 0.4 * dice(kind, 1) - 0.2, -0.42 - 0.2 * dice(kind, 2)]].map(([wide, tall, side, up]) => bush().scale(wide, tall, 0.22).translate(side, up, 0))));
  const spots = [[], [], []];
  for (const { x, y, z, tall, turn, inX, inZ, luck } of alongWalls(course, 1.5)) {
    if (tall < 2 || noise(x * 0.3 + 70, z * 0.3 + 70, 1e6) < 0.42) continue;
    spots[Math.floor(luck * 3)].push({ x: x + 0.01 * inX, y: y + tall + 0.02, z: z + 0.01 * inZ, turn, size: 0.7 + 1.2 * dice(luck * 90, 2), shade: leaf(0.45) });
  }
  const leaves = foliage(0.004);
  spots.forEach((some, n) => some.length && (plant(group, strands[n], leaves, some).castShadow = false));
}

// Posts that hold the walls of boards, and old canvas nailed over some of them.
function mend(group, course) {
  const [posts, sheets] = [[], []];
  for (const { x, y, z, tall, turn, inX, inZ, luck } of alongWalls(course, 3.1)) {
    if (tall < 1.6) continue;
    posts.push(new BoxGeometry(0.17, tall + 0.12 + 0.2 * luck, 0.1).rotateY(turn).translate(x + 0.005 * inX, y + (tall + 0.12 + 0.2 * luck) / 2, z + 0.005 * inZ));
    if (luck < 0.72) continue;
    const [wide, high] = [1.7 + 1.1 * dice(luck * 60, 3), Math.min(tall - 0.5, 1.3 + 0.8 * dice(luck * 60, 4))];
    const cloth = new PlaneGeometry(wide, high, 18, 8);
    const places = cloth.getAttribute('position');
    for (let n = 0; n < places.count; n++) {
      const [px, down] = [places.getX(n), 0.5 - places.getY(n) / high]; // 0 at the top, where the nails are
      places.setXYZ(n, px * (1 - 0.07 * Math.sin(Math.PI * down)), places.getY(n) + 0.05 * (1 - down) * Math.cos((px / wide) * 6 * Math.PI) + 0.06 * down * Math.sin(px * 3 + 9 * luck), 0.02 + 0.045 * (0.3 + down) * (1 + Math.sin(px * 8 + 2.5 * down + 20 * luck)));
    }
    cloth.computeVertexNormals();
    sheets.push(cloth.rotateY(turn).translate(x + 0.03 * inX, y + tall - high / 2 + 0.02, z + 0.03 * inZ));
  }
  if (posts.length) add(group, merged(posts), worn(paint(new Color(WOOD).multiplyScalar(0.55), { roughness: 0.9 }), 0.8, 0.004));
  if (sheets.length) add(group, merged(sheets), worn(paint(mix('--night', '--steel', 0.3).lerp(color('--green'), 0.1), { roughness: 0.95, side: DoubleSide }), 0.9, 0.002));
}

// The number of each stretch, painted large on the wall at its beginning.
function paintNumbers(group, { legs, walls }) {
  const [WIDE, HIGH] = [5, 4]; // of the picture, in numbers
  const map = drawnTexture(640, (ctx) => {
    ctx.font = lettering(112);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    for (let n = 0; n < WIDE * HIGH; n++) ctx.fillText(String(n + 1).padStart(2, '0'), (n % WIDE + 0.5) * 128, (Math.floor(n / WIDE) + 0.5) * 160);
    // The paint has worn off here and there.
    ctx.globalCompositeOperation = 'destination-out';
    for (let n = 0; n < 1500; n++) ctx.fillRect(640 * dice(n, 1), 640 * dice(n, 2), 1 + 5 * dice(n, 3), 1 + 14 * dice(n, 4) ** 3);
  });
  const signs = [];
  legs.forEach(({ x, y, z, way, from, half }, order) => {
    const [r, a] = [[[1, 0], [0, 1], [-1, 0], [0, -1]][way], [[0, -1], [1, 0], [0, 1], [-1, 0]][way]];
    for (const side of [-1, 1]) {
      const at = from + 3.2;
      const [px, pz] = [x + a[0] * at + r[0] * side * (half - 0.02), z + a[1] * at + r[1] * side * (half - 0.02)];
      const wall = walls.find((box) => px + r[0] * side * 0.1 > box[0] && px + r[0] * side * 0.1 < box[3] && pz + r[1] * side * 0.1 > box[2] && pz + r[1] * side * 0.1 < box[5]);
      if (!wall || wall[4] - y < 3) continue;
      const sign = new PlaneGeometry(1.5, 1.9).rotateY(Math.atan2(-r[0] * side, -r[1] * side)).translate(px, y + 1.85, pz);
      const cut = sign.getAttribute('uv');
      const n = order % (WIDE * HIGH);
      for (let k = 0; k < 4; k++) cut.setXY(k, (n % WIDE + cut.getX(k)) / WIDE, 1 - (Math.floor(n / WIDE) + 1 - cut.getY(k)) / HIGH);
      signs.push(sign);
    }
  });
  if (signs.length) Object.assign(add(group, merged(signs), paint(color('--steel'), { map, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })), { castShadow: false });
}

// Dead leaves on the ground, more of them along the walls.
function litter(group, { legs }) {
  const leaves = [];
  const brown = new Color(WOOD);
  legs.forEach(({ x, y, z, way, from, to, half }, order) => {
    const [r, a] = [[[1, 0], [0, 1], [-1, 0], [0, -1]][way], [[0, -1], [1, 0], [0, 1], [-1, 0]][way]];
    for (let n = 0; n < 9 * (to - from); n++) {
      const [at, side] = [from + (to - from) * dice(n, order), (dice(n, order + 40) < 0.5 ? -1 : 1) * (half - 0.03) * (1 - dice(n, order + 80) ** 2.2)];
      const px = x + a[0] * at + r[0] * side;
      const pz = z + a[1] * at + r[1] * side;
      if (noise(px * 0.5 + 60, pz * 0.5 + 130, 1e6) < 0.45) continue;
      leaves.push({ x: px, y: y + 0.004 + 0.004 * dice(n, 5), z: pz, turn: 6.28 * dice(n, 6), size: 0.05 + 0.06 * dice(n, 7), shade: brown.clone().lerp(color('--night'), 0.75 * dice(n, 8)) });
    }
  });
  const shape = new PlaneGeometry(1, 1, 2, 1).rotateX(-Math.PI / 2); // a fold in the middle, and pointed ends
  const places = shape.getAttribute('position');
  for (let n = 0; n < places.count; n++) if (places.getX(n)) places.setXYZ(n, places.getX(n), 0.16, 0.25 * places.getZ(n));
  shape.computeVertexNormals();
  plant(group, shape, paint(0xffffff, { side: DoubleSide, roughness: 0.9 }), leaves).castShadow = false;
}

// Dry grass and pebbles at the foot of the rocks, too small to stop anyone.
function scatter(group, course) {
  const [grass, pebbles] = [[], []];
  const dry = color('--night').lerp(color('--ember'), 0.28).lerp(color('--steel'), 0.3);
  for (const { x, y, z, turn, inX, inZ, luck } of alongWalls(course, 0.5)) {
    const far = 0.02 + 0.16 * dice(luck * 70, 1);
    const spot = { x: x + far * inX, y, z: z + far * inZ, turn: turn + 6 * luck };
    if (luck < 0.4 && noise(x * 0.4 + 20, z * 0.4 + 30, 1e6) > 0.4) grass.push({ ...spot, size: 0.2 + 0.28 * dice(luck * 80, 4), shade: dry.clone().multiplyScalar(0.7 + 0.8 * dice(luck * 60, 5)) });
    else if (luck > 0.6) pebbles.push({ ...spot, size: 0.1 + 0.26 * dice(luck * 50, 6) ** 2, shade: dry.clone().lerp(color('--steel'), 0.3).multiplyScalar(0.6 + 0.6 * dice(luck * 40, 7)) });
  }
  if (grass.length) plant(group, tuft(), blades(0.12), grass).castShadow = false;
  if (pebbles.length) plant(group, stones(), stone(), pebbles);
}

// Small lamps on the walls, or at the edge of the floors where there are none. Their light is painted: it multiplies what it
// falls on, which costs nothing like a true lamp. every: meters between two of them, high: above the floor.
function hangLamps(group, { legs, walls }, { every, high, strength = 3.6 }) {
  const [bodies, bulbs, pools] = [[], [], []];
  const [right, ahead] = [[[1, 0], [0, 1], [-1, 0], [0, -1]], [[0, -1], [1, 0], [0, 1], [-1, 0]]];
  legs.forEach(({ x, y, z, way, from, to, half }, order) => {
    const [r, a] = [right[way], ahead[way]];
    const count = Math.max(1, Math.round((to - from) / every));
    const facing = (side) => Math.atan2(-r[0] * side, -r[1] * side);
    for (let n = 0; n < count; n++) {
      const at = from + ((n + 0.5) / count) * (to - from);
      const side = (n + order) % 2 ? 1 : -1;
      const spot = (far) => [x + a[0] * at + r[0] * side * far, z + a[1] * at + r[1] * side * far];
      const [wx, wz] = spot(half + 0.1);
      const wall = walls.find((box) => wx > box[0] && wx < box[3] && wz > box[2] && wz < box[5]);
      if (!wall || wall[4] < y + high + 0.2) continue;
      const put = (shape, far, up) => {
        const [px, pz] = spot(far);
        return shape.rotateY(facing(side)).translate(px, y + up, pz);
      };
      bodies.push(put(new BoxGeometry(0.36, 0.06, 0.6), half + 0.25, high + 0.04)); // it goes into the wall
      bulbs.push(put(new BoxGeometry(0.3, 0.02, 0.035), half - 0.02, high));
      // On the wall, never above it, then on the floor.
      const [low, top] = [0.02, Math.min(wall[4] - y - 0.02, high + 1.6)];
      const patch = new PlaneGeometry(4.4, top - low);
      const [share, around] = [patch.getAttribute('uv'), 2.2];
      for (let k = 0; k < 4; k++) share.setY(k, 0.5 + ((share.getY(k) ? top : low) - high + 0.15) / (2 * around));
      pools.push(put(patch, half - 0.012, (low + top) / 2));
      pools.push(put(new PlaneGeometry(5.5, 2 * half).rotateX(-Math.PI / 2), 0, 0.012));
      const floor = pools.at(-1).getAttribute('uv');
      for (let k = 0; k < 4; k++) floor.setY(k, floor.getY(k) ? 1 : 0.42); // brightest along the wall
      const halo = glow(lamplight(), 0.8, 0.3);
      const [gx, gz] = spot(half - 0.12);
      halo.position.set(gx, y + high - 0.03, gz);
      group.add(halo);
    }
  });
  if (!bodies.length) return;
  add(group, merged(bodies), metal(color('--night')));
  add(group, merged(bulbs), neon(lamplight(), 4));
  Object.assign(add(group, merged(pools), poolOfLight(strength)), { castShadow: false, receiveShadow: false });
}

const poolOfLight = (strength) => new MeshBasicMaterial({ color: lamplight().multiplyScalar(strength), map: haloTexture(), transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false, blending: CustomBlending, blendSrc: DstColorFactor, blendDst: OneFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });

// Each floor is the top of a building, and the others are far enough not to hide anything.
function buildCity(group, course) {
  const { floors } = course;
  const city = createCity();
  const [left, back] = [0, 2].map((axis) => Math.min(...floors.map((box) => box[axis])));
  const [right, near] = [3, 5].map((axis) => Math.max(...floors.map((box) => box[axis])));
  const low = Math.min(...floors.map((box) => box[1]));
  add(group, merged(floors.map(([x0, y0, z0, x1, , z1], n) => plateBox([x0 + 0.12, low - 42, z0 + 0.12, x1 - 0.12, y0, z1 - 0.12], n + 3))), city.tower);
  city.build(group, { left, right, back, near, low, under: false });
  const clear = (x0, z0, x1, z1) => floors.every((box) => x0 > box[3] + 4 || x1 < box[0] - 4 || z0 > box[5] + 4 || z1 < box[2] - 4);
  const towers = [];
  for (let n = 0; n < 260 && towers.length < 90; n++) {
    const [wide, deep] = [5 + 7 * dice(n, 1), 5 + 7 * dice(n, 2)];
    const [x, z] = [left - 45 + dice(n, 3) * (right - left + 90), back - 45 + dice(n, 4) * (near - back + 90)];
    if (!clear(x, z, x + wide, z + deep) || towers.some((box) => x < box[3] + 2 && x + wide > box[0] - 2 && z < box[5] + 2 && z + deep > box[2] - 2)) continue;
    const away = Math.min(...floors.map((box) => Math.hypot(Math.max(box[0] - x - wide, 0, x - box[3]), Math.max(box[2] - z - deep, 0, z - box[5]))));
    towers.push([x, low - 42, z, x + wide, low - 9 + Math.min(1, away / 34) * 26 * dice(n, 5) ** 1.5 + 4 * dice(n, 6), z + deep]);
  }
  equip(group, course, city.raise(group, towers).filter((box) => box[3] - box[0] > 3.2 && box[5] - box[2] > 3.2 && floors.some((floor) => gapBetween(floor, box) < 40)));
  return city;
}

const gapBetween = (a, b) => Math.hypot(Math.max(a[0] - b[3], 0, b[0] - a[3]), Math.max(a[2] - b[5], 0, b[2] - a[5]));

// What roofs are covered with: machines behind the low walls and on the other roofs, water tanks, stairs that lead down, masts,
// and cables that run along the walls. Nothing stands on the way.
function equip(group, course, roofs) {
  const [machines, pipes, doors] = [[], [], []];
  const tube = (wide, tall, x, y, z) => pipes.push(new CylinderGeometry(wide, wide, tall, 10).translate(x, y + tall / 2, z));
  const machine = (x, y, z, wide, high, deep, n) => machines.push(plateBox([x - wide / 2, y, z - deep / 2, x + wide / 2, y + high, z + deep / 2], n));
  for (const { wall, x, y, z, tall, inX, inZ, luck } of alongWalls(course, 2.6)) {
    const outside = Math.abs(inX) > 0.5 ? (inX > 0 ? x - wall[0] : wall[3] - x) : inZ > 0 ? z - wall[2] : wall[5] - z; // how thick the wall is
    const spot = (far, along = 0) => [x + inX * far + Math.abs(inZ) * along, z + inZ * far + Math.abs(inX) * along];
    const has = ([px, pz]) => px > wall[0] - 0.01 && px < wall[3] + 0.01 && pz > wall[2] - 0.01 && pz < wall[5] + 0.01;
    if (has(spot(-0.02, 1.2)) && has(spot(-0.02, -1.2)) && tall > 0.6) { // cables, and a box where they split
      const [px, pz] = spot(0.012);
      const long = (high, thick) => new BoxGeometry(Math.abs(inX) > 0.5 ? thick : 2.6, thick, Math.abs(inX) > 0.5 ? 2.6 : thick).translate(px, y + high, pz);
      pipes.push(long(0.3, 0.035), long(0.35, 0.025));
      if (luck < 0.35) pipes.push(new BoxGeometry(Math.abs(inX) > 0.5 ? 0.07 : 0.26, 0.34, Math.abs(inX) > 0.5 ? 0.26 : 0.07).translate(px, y + 0.42, pz));
    }
    const size = 1 + 0.9 * dice(luck * 77, 1);
    const [mx, mz] = spot(-outside - 0.15 - size / 2);
    const room = [mx - size / 2, 0, mz - size / 2, mx + size / 2, 0, mz + size / 2];
    if (tall > 2 || course.floors.some((floor) => gapBetween(floor, room) < (gapBetween(floor, [x, 0, z, x, 0, z]) < 0.01 ? 0.01 : 1.2))) continue;
    if (luck < 0.62) {
      machine(mx, y - 1, mz, size, 1 + tall + 0.1 + 0.4 * dice(luck * 91, 2), size, Math.floor(luck * 99));
      if (luck < 0.2) tube(0.13, 1 + tall + 1, mx + 0.25 * size, y - 1, mz);
    } else tube(0.022, 3 + tall + 2.5 * luck, mx + inX * 0.4 * size, y - 1, mz + inZ * 0.4 * size); // a mast
  }
  for (const [n, [x0, , z0, x1, top, z1]] of roofs.entries()) {
    const [wide, deep] = [x1 - x0, z1 - z0];
    const at = (share, other) => [x0 + wide * share, z0 + deep * other];
    const [a, b] = at(0.75, 0.68);
    if (dice(n, 40) < 0.4) { // a tank on its feet
      tube(0.95, 1.9, a, top + 0.9, b);
      pipes.push(new CylinderGeometry(0.05, 1.02, 0.45, 14).translate(a, top + 3, b));
      for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) tube(0.05, 0.95, a + 0.6 * dx, top, b + 0.6 * dz);
    } else { // the stairs, with a lamp over the door
      machines.push(plateBox([a - 1, top, b - 1.2, a + 1, top + 2.3, b + 1.2], n));
      doors.push(span(a - 0.4, top + 2.02, b + 1.2, a + 0.4, top + 2.07, b + 1.24), span(a - 1.04, top + 2.02, b - 0.4, a - 1, top + 2.07, b + 0.4));
    }
    for (let k = 0; k < 3; k++) {
      const [mx, mz] = at(0.2 + 0.24 * k, 0.86 - 0.3 * dice(n, 41 + k) * (k < 2 ? 1 : 0.2));
      machine(mx, top + 0.12, mz, 0.8 + 0.5 * dice(n, 44 + k), 0.6 + 0.6 * dice(n, 47 + k), 0.8, n + k);
    }
    tube(0.03, 2.5 + 3 * dice(n, 50), ...[at(0.9, 0.2)].flatMap(([px, pz]) => [px, top, pz]));
  }
  if (machines.length) add(group, merged(machines), steel(MACHINE, mix('--night', '--steel', 0.5)));
  if (pipes.length) add(group, merged(pipes), metal(mix('--night', '--steel', 0.3), { roughness: 0.6 }));
  if (doors.length) add(group, merged(doors), neon(lamplight(), 3)).castShadow = false;
}

// A large hall without a roof: its beams still cross the sky, and draw their shadow on the floor.
function buildHall(group, { floors, legs }) {
  const [left, back] = [0, 2].map((axis) => Math.min(...floors.map((box) => box[axis])) - 9);
  const [right, near] = [3, 5].map((axis) => Math.max(...floors.map((box) => box[axis])) + 9);
  const [low, high] = [-0.6, 11];
  const tone = mix('--night', '--steel', 0.3);
  const ring = [[left - 0.4, low, back, left, high, near], [right, low, back, right + 0.4, high, near], [left, low, back - 0.4, right, high, back], [left, low, near, right, high, near + 0.4]];
  add(group, merged(ring.map((box, n) => plateBox(box, n + 5))), steel(SHEETS, tone, { size: 13 }));
  add(group, plateBox([left, low - 0.1, back, right, low, near], 2), surface(CONCRETE, tone));
  const beams = [];
  for (let x = left + 3; x < right; x += 6.5) {
    for (const y of [8.4, 9.9]) beams.push(span(x - 0.11, y, back, x + 0.11, y + 0.2, near));
    for (let z = back; z < near - 1.5; z += 3) for (const way of [1, -1]) {
      beams.push(span(-0.05, -0.05, -1.05, 0.05, 0.05, 1.05).rotateX(way * 0.785).translate(x, 9.25, z + (way > 0 ? 0.75 : 2.25)));
    }
  }
  for (let z = back + 8; z < near; z += 13) beams.push(span(left, 10.1, z - 0.08, right, 10.26, z + 0.08));
  add(group, merged(beams), metal(tone.clone().multiplyScalar(1.2), { roughness: 0.6 }));
  // Large lamps under the beams, and what they light on the floor.
  const [bodies, bulbs, pools] = [[], [], []];
  for (const { x, y, z, way, from, to, half } of legs) for (let at = from + 2; at < to; at += 7) {
    const [px, pz] = [x + [0, 1, 0, -1][way] * at, z + [-1, 0, 1, 0][way] * at];
    bodies.push(span(px - 0.5, 6.3, pz - 0.5, px + 0.5, 6.42, pz + 0.5), span(px - 0.02, 6.4, pz - 0.02, px + 0.02, 8.5, pz + 0.02));
    bulbs.push(span(px - 0.42, 6.27, pz - 0.42, px + 0.42, 6.31, pz + 0.42));
    pools.push(new PlaneGeometry(2 * half, 2 * half).rotateX(-Math.PI / 2).translate(px, y + 0.012, pz));
  }
  Object.assign(add(group, merged(bodies), metal(color('--night'))), { castShadow: false });
  add(group, merged(bulbs), neon(lamplight(), 3));
  Object.assign(add(group, merged(pools), poolOfLight(1.4)), { castShadow: false, receiveShadow: false });
}

// Everything stands on tall piers that go down into the clouds, and others stand alone.
function buildRuins(group, { floors }) {
  const low = Math.min(...floors.map((box) => box[1])) - 26;
  const piers = floors.flatMap(([x0, y0, z0, x1, , z1], n) => {
    const long = Math.max(x1 - x0, z1 - z0);
    const count = Math.max(1, Math.round(long / 6));
    return Array.from({ length: count }, (_, k) => {
      const share = (k + 0.5) / count;
      const [x, z] = x1 - x0 > z1 - z0 ? [MathUtils.lerp(x0, x1, share), (z0 + z1) / 2] : [(x0 + x1) / 2, MathUtils.lerp(z0, z1, share)];
      const half = 0.36 * Math.min(x1 - x0, z1 - z0);
      // Never through a piece of the course that passes below.
      const free = floors.every((box) => box[4] > y0 - 0.5 || Math.hypot(Math.max(box[0] - x, 0, x - box[3]), Math.max(box[2] - z, 0, z - box[5])) > half * 1.42 + 1.7);
      return [...(free ? [[x - half, low, z - half, x + half, y0, z + half]] : []), [x - half - 0.25, y0 - 0.45, z - half - 0.25, x + half + 0.25, y0 + 0.01, z + half + 0.25]].map((box) => plateBox(box, 10 * n + k));
    }).flat();
  });
  // Broken towers around, none of them high enough to hide anything.
  const [left, back] = [0, 2].map((axis) => Math.min(...floors.map((box) => box[axis])) - 24);
  const [right, near] = [3, 5].map((axis) => Math.max(...floors.map((box) => box[axis])) + 24);
  const fires = [];
  for (let n = 0, stood = 0; n < 200 && stood < 26; n++) {
    const [x, z] = [MathUtils.lerp(left, right, dice(n, 31)), MathUtils.lerp(back, near, dice(n, 32))];
    const half = 0.7 + 1.5 * dice(n, 33);
    const far = floors.map((box) => Math.hypot(Math.max(box[0] - x, 0, x - box[3]), Math.max(box[2] - z, 0, z - box[5])));
    const nearest = Math.min(...far);
    if (nearest < half + 2.5) continue;
    stood++;
    const beside = floors[far.indexOf(nearest)][4];
    const high = beside - 1.2 - 4 * dice(n, 34) + (nearest > 12 ? 9 * dice(n, 35) : 0);
    piers.push(plateBox([x - half, low, z - half, x + half, high, z + half], n + 50));
    piers.push(plateBox([x - half - 0.2, high - 1.7, z - half - 0.2, x + half + 0.2, high - 1.3, z + half + 0.2], n + 51));
    if (stood % 2) fires.push([x, high, z]);
    // What is left of its top.
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const up = 1.8 * dice(n + dx, 36 + dz) - 0.5;
      if (up > 0.1) piers.push(plateBox([x + dx * half * 0.55 - half * 0.45, high, z + dz * half * 0.55 - half * 0.45, x + dx * half * 0.55 + half * 0.45, high + up, z + dz * half * 0.55 + half * 0.45], n + 52));
    }
  }
  add(group, merged(piers), surface(MASONRY, mix('--night', '--steel', 0.5)));
  const warm = new Color(0xffa458);
  // A thin line of light under the edge of each floor, to see where it ends.
  const edges = floors.flatMap(([x0, y0, z0, x1, , z1]) => [span(x0 - 0.02, y0 + 0.08, z0 - 0.02, x1 + 0.02, y0 + 0.11, z1 + 0.02)]);
  Object.assign(add(group, merged(edges), neon(warm, 0.7)), { castShadow: false });
  // Fires still burn on some of the towers.
  add(group, merged(fires.map(([x, y, z]) => new CylinderGeometry(0.42, 0.24, 0.32, 10).translate(x, y + 0.16, z))), metal(color('--night')));
  const flames = [];
  for (const [x, y, z] of fires) {
    for (const [wide, tall, up, strength, force] of [[0.8, 0.9, 0.45, 2.2, 1], [0.42, 1.7, 0.85, 1.6, 1], [8, 8, 0.7, 0.8, 0.35]]) {
      const flame = glow(warm.clone().multiplyScalar(strength), 1, force);
      flame.scale.set(wide, tall, 1);
      flame.position.set(x, y + up, z);
      if (force === 1) flames.push({ scale: flame.scale, tall, beat: x + 2 * z });
      group.add(flame);
    }
  }
  return flames;
}
