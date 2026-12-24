// Draws the board, and beside it the whole network at work: a picture for each filter of the first layer, next to its
// filter, then one for each filter of the second layer, then the ten answers. Links light up with what goes through them:
// green for, white against. All in 3D, seen almost from above.
//   const view = createDigitsView(canvas, model);      null without 3D support. Another model must have as many filters
//   view.setModel(model);                              its filters are drawn too
//   view.show(picture, layers);                        the board, and the outputs of cnn.js. The light follows by itself
//   view.warm(heat);                                   where the board turns green, 0 to 1 for each square
//   view.draw(elapsed);                                once per frame
//   view.place()                                       where the board is on the canvas: { left, top, right, bottom }, 0 to 1
//   view.toBoard(x, y)                                 the point of the board under a point of the canvas
import { BoxGeometry, DynamicDrawUsage, InstancedMesh, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { color, createStage, drawnTexture, metal, paint } from '../scene.js';
import { shares } from './cnn.js';
import { links } from './links.js';
import { SIDE } from './pen.js';

const SIZE = 20; // of the stage
const [SECOND, DIGITS] = [6, 10]; // the side of the pictures of the second layer, and the answers
const BOARD = SIDE ** 2;
const TILT = 0.2;

// Where things go, by the shape of the canvas and the number of filters of the two layers: [x, z, size of a square], in
// squares of the board. Without links, only the pictures show.
const LAYOUTS = {
  wide: (few, many) => ({
    width: 56.6, depth: 28, links: true, across: true,
    kernel: (n) => [30.4, (28 / few) * (n + 0.5) - 3.1, 0.3],
    first: (n) => [32.4, (28 / few) * (n + 0.5) - 3.1, 0.26],
    second: (n) => [43.4, (28 / many) * (n + 0.5) - 1.8, 0.6],
    answer: (n) => [54.2, 2.8 * (n + 0.5) - 1.2, 2.4],
  }),
  tall: (few, many) => ({ // the page puts a button between the board and the network
    width: 28, depth: 57.4, links: true, across: false,
    kernel: (n) => [(28 / few) * (n + 0.5) - 3.5, 36.4, 0.24],
    first: (n) => [(28 / few) * (n + 0.5) - 2.1, 36.4, 0.22],
    second: (n) => [(28 / many) * (n + 0.5) - 1.8, 45.8, 0.6],
    answer: (n) => [2.8 * (n + 0.5) - 1.2, 54.9, 2.4],
  }),
  square: (few, many) => ({
    width: 34.4, depth: 34.4, links: false,
    kernel: () => [0, 0, 0], // too small to see there
    first: (n) => [(34.4 / few) * (n + 0.5) - 2.4, 29.2, 0.2],
    second: (n) => [30, (28 / many) * (n + 0.5) - 2, 0.67],
    answer: () => [0, 0, 0],
  }),
};

export function createDigitsView(canvas, model) {
  const [{ weight: small }, , , { weight: large }] = model.layers;
  const [few, many, kernel] = [small.length, large.length, small[0][0].length];
  const FIRST = SIDE - kernel + 1; // the side of the pictures of the first layer
  const KERNELS = few * kernel ** 2;
  const stage = createStage(SIZE, 1024, { bloom: 0.12, daylight: 0.62 });
  if (!stage) return null;
  const { scene, camera, look, render } = stage;
  Object.assign(camera, { fov: 13, far: 200 }); // from far away, so that the pictures on the side do not lean
  camera.updateProjectionMatrix();
  const [ink, night, green, sun, mist] = ['--ink', '--night', '--green', '--sun', '--mist'].map(color);

  function write(ctx, digit) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = `#${mist.getHexString()}`;
    ctx.font = `800 92px ${getComputedStyle(document.documentElement).getPropertyValue('--display')}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(digit, 64, 70);
  }

  // Squares that rise and light up. Each one keeps its place: only its height and its color change.
  function crowd(geometry, material, count, shadow) {
    const mesh = new InstancedMesh(geometry.translate(0, 0.5, 0), material, count);
    for (let n = 0; n < count; n++) mesh.setColorAt(n, night); // colors must exist before the first picture
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.instanceColor.setUsage(DynamicDrawUsage);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }
  const board = crowd(new RoundedBoxGeometry(0.94, 1, 0.94, 1, 0.06), metal(0xffffff, { metalness: 0.25, roughness: 0.5 }), BOARD, true);
  const maps = crowd(new BoxGeometry(0.94, 1, 0.94), paint(0xffffff, { roughness: 0.7 }), KERNELS + few * FIRST ** 2 + many * SECOND ** 2 + DIGITS, false);
  const wires = crowd(new BoxGeometry(1, 0.02, 1), new MeshBasicMaterial(), few * many + many * DIGITS, false);
  const names = Array.from({ length: DIGITS }, (_, digit) => {
    const map = drawnTexture(128, (ctx) => write(ctx, digit));
    document.fonts?.ready.then(() => { write(map.image.getContext('2d'), digit); map.needsUpdate = true; });
    const name = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    scene.add(name);
    return name;
  });

  // The light of each group of squares, and the time it takes: the farther in the network, the later.
  const group = (mesh, from, count, ease, high, tint) => ({ mesh, from, ease, high, tint, now: new Float32Array(count), goal: new Float32Array(count), still: false });
  const [dim, faint] = [night.clone().multiplyScalar(0.8), ink.clone().lerp(night, 0.55)];
  const toGreen = (shade, value) => shade.copy(faint).lerp(green, Math.min(1, value * 1.6)).lerp(sun, Math.max(0, value * 1.4 - 0.4));
  const warmth = { now: new Float32Array(BOARD), goal: new Float32Array(BOARD), on: 0 }; // on: the ink turns gray, for the green to stand out
  const groups = {
    board: group(board, 0, BOARD, 45, 1.1, (shade, value, n) => shade.copy(dim).lerp(mist, value * (1 - 0.7 * warmth.on)).lerp(sun, warmth.now[n] ** 0.7)),
    kernels: group(maps, 0, KERNELS, 260, 0.5, (shade, value) => shade.copy(night).lerp(value > 0 ? sun : mist, Math.abs(value))),
    first: group(maps, KERNELS, few * FIRST ** 2, 130, 2, toGreen),
    second: group(maps, KERNELS + few * FIRST ** 2, many * SECOND ** 2, 280, 1.4, toGreen),
    answers: group(maps, KERNELS + few * FIRST ** 2 + many * SECOND ** 2, DIGITS, 360, 0.6, (shade, value) => shade.copy(night).lerp(green, Math.min(1, value * 1.4))),
  };

  let layout;
  let named; // its name
  let unit; // of the board, in the units of the stage
  function arrange() {
    const shape = canvas.clientWidth / canvas.clientHeight || 1;
    const wanted = shape > 1.4 ? 'wide' : shape < 0.8 ? 'tall' : 'square';
    if (named === wanted) return;
    named = wanted;
    layout = LAYOUTS[named](few, many);
    unit = SIZE / Math.max(layout.width, layout.depth);
    const [left, top] = [(SIZE - layout.width * unit) / 2, (SIZE - layout.depth * unit) / 2];
    const lay = ({ mesh, from }, count, side, spot) => {
      const all = mesh.instanceMatrix.array;
      for (let n = 0; n < count; n++) {
        const [x, z, tile] = spot(n);
        for (let k = 0; k < side ** 2; k++) {
          const at = 16 * (from + n * side ** 2 + k);
          all.fill(0, at, at + 16);
          all[at] = all[at + 10] = tile * unit;
          all[at + 12] = left + (x + ((k % side) + 0.5) * tile) * unit;
          all[at + 14] = top + (z + (Math.floor(k / side) + 0.5) * tile) * unit;
          all[at + 15] = 1;
        }
      }
    };
    lay(groups.board, 1, SIDE, () => [0, 0, 1]);
    lay(groups.kernels, few, kernel, layout.kernel);
    lay(groups.first, few, FIRST, layout.first);
    lay(groups.second, many, SECOND, layout.second);
    lay(groups.answers, DIGITS, 1, layout.answer);
    names.forEach((name, n) => {
      const [x, z, tile] = layout.answer(n);
      name.visible = layout.links;
      name.position.set(left + (x + tile / 2) * unit, 0.9 * unit, top + (z + tile / 2) * unit);
      name.scale.setScalar(tile * unit);
    });
    // Links go from the edge of a picture to the edge of the next one.
    const edge = ([x, z, tile], side, far) => (layout.across
      ? [left + (x + (far ? side * tile + 0.15 : -0.15)) * unit, top + (z + (side * tile) / 2) * unit]
      : [left + (x + (side * tile) / 2) * unit, top + (z + (far ? side * tile + 0.15 : -0.15)) * unit]);
    for (let to = 0; to < many; to++) for (let from = 0; from < few; from++) ends[to * few + from] = [edge(layout.first(from), FIRST, true), edge(layout.second(to), SECOND, false)];
    for (let to = 0; to < DIGITS; to++) for (let from = 0; from < many; from++) ends[few * many + to * many + from] = [edge(layout.second(from), SECOND, true), edge(layout.answer(to), 1, false)];
    wires.visible = layout.links;
    flow.still = false;
    for (const part of Object.values(groups)) part.still = false;
  }

  const ends = []; // of each link: [[x, z], [x, z]]
  const flow = { now: new Float32Array(few * many + many * DIGITS), goal: new Float32Array(few * many + many * DIGITS), still: true };
  const shade = color('--ink');
  function lightWires(elapsed) {
    if (flow.still || !layout.links) return;
    const blend = 1 - Math.exp(-elapsed / 220);
    let left = 0;
    ends.forEach(([[ax, az], [bx, bz]], n) => {
      const gap = flow.goal[n] - flow.now[n];
      left = Math.max(left, Math.abs(gap));
      const value = (flow.now[n] = Math.abs(gap) < 0.003 ? flow.goal[n] : flow.now[n] + gap * blend);
      const [strength, thick] = [Math.abs(value), (0.05 + 0.3 * Math.abs(value)) * unit];
      const [dx, dz] = [bx - ax, bz - az];
      const length = Math.hypot(dx, dz);
      // Along the link, up, and across it. The strongest links lie on top.
      wires.instanceMatrix.array.set([dx, 0, dz, 0, 0, 1, 0, 0, (-dz / length) * thick, 0, (dx / length) * thick, 0, (ax + bx) / 2, (0.02 + 0.25 * strength) * unit, (az + bz) / 2, 1], 16 * n);
      shade.copy(ink).lerp(night, 0.8).lerp(value > 0 ? sun : mist, strength * (value > 0 ? 1 : 0.55)).toArray(wires.instanceColor.array, 3 * n);
    });
    flow.still = left < 0.003;
    wires.instanceMatrix.needsUpdate = wires.instanceColor.needsUpdate = true;
  }

  function light(part, elapsed) {
    if (part.still) return;
    const { mesh, from, now, goal } = part;
    const blend = 1 - Math.exp(-elapsed / part.ease);
    const [places, tints] = [mesh.instanceMatrix.array, mesh.instanceColor.array];
    let left = 0;
    if (part === groups.board) {
      warmth.now.forEach((value, n) => {
        const gap = warmth.goal[n] - value;
        left = Math.max(left, Math.abs(gap));
        warmth.now[n] = Math.abs(gap) < 0.003 ? warmth.goal[n] : value + gap * (1 - Math.exp(-elapsed / 90));
      });
    }
    for (let n = 0; n < now.length; n++) {
      const gap = goal[n] - now[n];
      left = Math.max(left, Math.abs(gap));
      now[n] = Math.abs(gap) < 0.003 ? goal[n] : now[n] + gap * blend;
      const at = 16 * (from + n);
      places[at + 5] = (0.25 + part.high * Math.abs(now[n])) * unit;
      part.tint(shade, now[n], n).toArray(tints, 3 * (from + n));
    }
    part.still = left < 0.003;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  }

  function aim(part, values) {
    let top = 1e-6;
    for (const value of values) top = Math.max(top, Math.abs(value));
    values.forEach((value, n) => (part.goal[n] = value / top));
    part.still = false;
  }

  const corner = new Vector3();
  function draw(elapsed) {
    arrange();
    for (const part of Object.values(groups)) light(part, elapsed);
    lightWires(elapsed);
    const shape = canvas.clientWidth / canvas.clientHeight || 1;
    if (camera.aspect !== shape) { // now and not at the first picture: place() needs it
      camera.aspect = shape;
      camera.updateProjectionMatrix();
    }
    look(SIZE / 2, SIZE / 2 + 0.05, 1.03 * unit * Math.max(layout.width, layout.depth * shape), TILT);
    render(canvas);
  }

  let now = model;
  return {
    draw,
    setModel(next) {
      now = next;
      aim(groups.kernels, now.layers[0].weight.flat(3));
    },
    show(picture, layers) {
      groups.board.goal.set(picture);
      groups.board.still = false;
      aim(groups.first, layers[1]); // after the activations: what a filter has not found stays dark
      aim(groups.second, layers[4]);
      const empty = !layers.at(-1).some(Boolean);
      groups.answers.goal.set(empty ? new Float32Array(DIGITS) : shares(layers.at(-1)));
      groups.answers.still = false;
      if (!layout?.links && layout) return;
      const { deep, last } = links(now, layers);
      let from = 0;
      for (const rows of [deep, last]) {
        const top = Math.max(1e-6, ...rows.flat().map(Math.abs));
        for (const value of rows.flat()) flow.goal[from++] = value / top;
      }
      flow.still = false;
    },
    warm(heat) {
      warmth.goal.set(heat);
      warmth.on = Number(heat.some(Boolean));
      groups.board.still = false;
    },
    // From a point of the canvas, 0 to 1, to a point of the board, 0 to 28.
    toBoard(x, y) {
      camera.updateMatrixWorld();
      corner.set(2 * x - 1, 1 - 2 * y, 0.5).unproject(camera).sub(camera.position);
      const share = (0.4 * unit - camera.position.y) / corner.y;
      const [left, top] = [(SIZE - layout.width * unit) / 2, (SIZE - layout.depth * unit) / 2];
      return [(camera.position.x + corner.x * share - left) / unit, (camera.position.z + corner.z * share - top) / unit];
    },
    // The box around the board on the canvas, as shares of its size: { left, top, right, bottom }.
    place() {
      camera.updateMatrixWorld();
      const [left, top] = [(SIZE - layout.width * unit) / 2, (SIZE - layout.depth * unit) / 2];
      const [xs, ys] = [[], []];
      for (const [x, z] of [[0, 0], [SIDE, 0], [0, SIDE], [SIDE, SIDE]]) {
        corner.set(left + x * unit, 0, top + z * unit).project(camera);
        xs.push((corner.x + 1) / 2);
        ys.push((1 - corner.y) / 2);
      }
      return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
    },
  };
}
