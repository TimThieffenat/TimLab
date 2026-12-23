// Draws the maze in 3D, seen from above and slightly tilted. The rules are in game.js: nothing here changes them.
//   const view = createMazeView(canvas);               null without 3D support
//   view.setMaze(maze);                                a new maze
//   view.draw({ maze, from, move, progress, elapsed, learner });
// from: the square before the last move; progress goes from 0 to 1 between the two. With a learner, every square shows
// what it is worth. Without one the maze is dark, and only what is near the walker shows.
import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Shape, ShapeGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BODY, buildBodies } from '../blocks/view.js';
import { color, createSparks, createStage, glow, metal, neon, paint, worn } from '../scene.js';
import { MOVES } from './game.js';

const SIDE = 12; // of the board, whatever the number of squares
const MOST = 16; // squares on a side
const WALLS = 2 * MOST * (MOST + 1);
const REACH = 2.6; // how far the walker sees in the dark, in squares
const TILT = 0.34;
const BACK = 0.32; // the walker leans back: from above, its face would not show

const mix = (a, b, share) => a + (b - a) * share;
const clamp = (value) => Math.max(0, Math.min(1, value));

export function createMazeView(canvas) {
  const stage = createStage(SIDE, 2048, { bloom: 0.15, daylight: 0.62 });
  if (!stage) return null;
  const { scene, look, render } = stage;
  const board = new Group();
  scene.add(board);

  const crowd = (geometry, material, count, shadow = false) => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let n = 0; n < count; n++) mesh.setColorAt(n, color('--steel')); // colors must exist before the first picture
    mesh.instanceColor.setUsage(DynamicDrawUsage);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    board.add(mesh);
    return mesh;
  };

  // Each square lights up in its own color.
  const light = paint(0xffffff, { roughness: 0.45, metalness: 0.35, emissive: 0xffffff, emissiveIntensity: 0.22 });
  light.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;');
  };
  const pads = crowd(new RoundedBoxGeometry(0.92, 0.5, 0.92, 2, 0.04).translate(0, -0.25, 0), light, MOST ** 2);
  const head = new Shape([[-0.2, 0.1], [0, -0.12], [0.2, 0.1], [0.2, 0.19], [0, -0.02], [-0.2, 0.19]].map(([x, y]) => new Vector3(x, -y)));
  const arrows = crowd(new ShapeGeometry(head).rotateX(-Math.PI / 2), paint(0xffffff, { roughness: 0.8 }), MOST ** 2);
  const walls = crowd(new RoundedBoxGeometry(1.1, 0.42, 0.1, 2, 0.03).translate(0, 0.21, 0), worn(metal(0xffffff, { metalness: 0.55, roughness: 0.42 }), 1.5), WALLS, true);

  const walker = buildBodies().runner; // it faces +x
  const aura = glow(color('--mist'), 2.4, 0.35);

  const door = new Group();
  const frame = [[0, -0.42, 0], [0, 0.42, 0], [-0.42, 0, 1], [0.42, 0, 1]].map(([x, z, turned]) => new RoundedBoxGeometry(turned ? 0.07 : 0.91, 0.07, turned ? 0.91 : 0.07, 2, 0.02).translate(x, 0.2, z));
  const beacon = glow(color('--sun'), 2.2, 0.4);
  beacon.position.y = 0.4;
  door.add(new Mesh(mergeGeometries(frame), neon(color('--mist'), 1)), beacon);
  board.add(walker, aura, door);
  const sparks = createSparks(scene, 40);

  const [ink, night, steel, green, sun, mist] = ['--ink', '--night', '--steel', '--green', '--sun', '--mist'].map(color);
  const [unknown, tired] = [ink.clone().lerp(night, 0.5), night.clone().lerp(steel, 0.1)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let size = 0;
  let side = 0; // of the walker
  let heading = -Math.PI / 2; // it starts facing the visitor
  let aim = heading;
  let last = 0; // its square on the last picture: a slow screen may skip the move itself
  let places = []; // of the walls: { x, z, turned }
  let shown = []; // the worth of each square on the picture, which follows the real one smoothly
  let flash = []; // a square that has just learned shines for a moment
  let seen = { squares: [], walls: [] }; // what the visitor has already seen, from 0 to 1
  let clock = 0;

  function setMaze(maze) {
    size = maze.size;
    places = [];
    for (let square = 0; square < size ** 2; square++) {
      const [x, z] = [square % size, Math.floor(square / size)];
      const closed = (move) => !maze.open[square].includes(String(move));
      if (closed(0)) places.push({ x, z: z - 0.5 });
      if (closed(3)) places.push({ x: x - 0.5, z, turned: true });
      if (z === size - 1) places.push({ x, z: z + 0.5 });
      if (x === size - 1) places.push({ x: x + 0.5, z, turned: true });
    }
    board.scale.setScalar(SIDE / size);
    side = 0.5 + 0.015 * (size - 8); // larger in its square when squares are smaller
    walker.scale.setScalar(side / BODY);
    aura.scale.setScalar(2.4 * (size / 8));
    board.position.set(SIDE / size / 2, 0, SIDE / size / 2); // the middle of the first square is 0, 0
    pads.count = arrows.count = size ** 2;
    walls.count = places.length;
    shown = Array(size ** 2).fill(0);
    flash = Array(size ** 2).fill(0);
    forget();
    door.position.set(size - 1, 0, size - 1);
  }

  function forget() {
    seen = { squares: Array(size ** 2).fill(0), walls: Array(places.length).fill(0) };
  }

  const matrix = new Matrix4();
  const [spot, turn, scale, up] = [new Vector3(), new Quaternion(), new Vector3(), new Vector3(0, 1, 0)];
  const shade = color('--ink');

  function draw({ maze, from, move = -1, progress, elapsed, learner }) {
    clock += elapsed;
    const blend = 1 - Math.exp(-elapsed / 90);
    const [fx, fz] = [from % size, Math.floor(from / size)];
    const [tx, tz] = [maze.square % size, Math.floor(maze.square / size)];
    let [x, z] = [mix(fx, tx, progress), mix(fz, tz, progress)];
    const [dx, dz] = MOVES[move] ?? [0, 0];
    let lean = BACK;
    if (from !== maze.square) lean -= 0.12 * Math.sin(progress * 2 * Math.PI); // forward when it leaves, back when it brakes
    else if (progress < 1) { // it knocks on a wall
      const knock = Math.sin(progress * Math.PI);
      const reach = 0.45 - 0.57 * side; // from its visor to the wall
      x += dx * reach * knock;
      z += dz * reach * knock;
      lean -= 0.25 * knock;
    }
    const gone = MOVES.find(([mx, mz]) => mx + mz * size === maze.square - last);
    const [wx, wz] = dx || dz ? [dx, dz] : gone ?? [0, 0];
    if (wx || wz) aim = Math.atan2(-wz, wx);
    last = maze.square;
    heading += Math.atan2(Math.sin(aim - heading), Math.cos(aim - heading)) * (1 - Math.exp(-elapsed / 45)); // the short way around
    const top = (square) => (learner ? 0.05 + 0.16 * clamp(shown[square]) : 0.05); // the squares rise with their worth
    walker.position.set(x, mix(top(from), top(maze.square), progress) + (side / 2) * Math.sin(lean), z);
    walker.rotation.set(0, heading, lean);
    aura.position.set(x, 0.45, z);
    aura.material.opacity = learner ? 0.02 * size : 0.35;

    // In the dark: 1 next to the walker, a dim memory of what was seen, 0 for the rest.
    const lit = (memory, n, px, pz) => {
      if (learner) return 1;
      const near = clamp((REACH - Math.hypot(px - x, pz - z)) / (REACH - 1));
      memory[n] = Math.max(memory[n], near);
      return Math.max(near, 0.3 * memory[n]);
    };

    for (let square = 0; square < size ** 2; square++) {
      const [px, pz] = [square % size, Math.floor(square / size)];
      const bright = lit(seen.squares, square, px, pz);
      const worth = learner ? learner.value(square) : 0;
      if (worth > shown[square] + 0.02 && worth > 0) flash[square] = 1;
      flash[square] *= Math.exp(-elapsed / 260);
      shown[square] += (worth - shown[square]) * (worth < 0 ? 1 : blend);
      const share = clamp(shown[square]);
      if (square === maze.exit) shade.copy(sun);
      else if (!learner) shade.copy(tired).multiplyScalar(bright);
      else if (worth > 0) shade.copy(green).multiplyScalar(0.4).lerp(sun, share ** 1.6).lerp(mist, 0.35 * flash[square]);
      else shade.copy(worth < 0 ? tired : unknown);
      pads.setColorAt(square, shade);
      const high = 0.05 + 0.16 * share;
      pads.setMatrixAt(square, matrix.compose(spot.set(px, high, pz), turn.identity(), scale.setScalar(bright > 0.02 ? 1 : 0)));

      // The way it would go from here, once it knows one.
      let best = -1;
      if (worth > 0 && square !== maze.exit) for (let n = 0; n < 4; n++) if (learner.table[4 * square + n] === worth) best = n;
      arrows.setMatrixAt(square, matrix.compose(spot.set(px, high + 0.006, pz), turn.setFromAxisAngle(up, (-best * Math.PI) / 2), scale.setScalar(best < 0 ? 0 : 1)));
      arrows.setColorAt(square, shade.copy(ink));
    }
    places.forEach((wall, n) => {
      const bright = lit(seen.walls, n, wall.x, wall.z);
      walls.setMatrixAt(n, matrix.compose(spot.set(wall.x, 0, wall.z), turn.setFromAxisAngle(up, wall.turned ? Math.PI / 2 : 0), scale.setScalar(bright > 0.02 ? 1 : 0)));
      walls.setColorAt(n, shade.copy(steel).multiplyScalar(bright));
    });
    for (const mesh of [pads, arrows, walls]) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;

    beacon.material.opacity = 0.35 + (calm ? 0 : 0.12 * Math.sin(clock / 500));
    sparks.update(elapsed);
    look(SIDE / 2, SIDE / 2 + 0.1, 14.1 * Math.max(1, canvas.clientWidth / canvas.clientHeight || 1), TILT);
    render(canvas);
  }

  const celebrate = () => sparks.burst({ x: SIDE - SIDE / size / 2, z: SIDE - SIDE / size / 2 }, sun, undefined, 0.6, 700);

  return { setMaze, forget, draw, celebrate };
}
