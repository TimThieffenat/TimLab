// Draws the chessboard in 3D. The rules are in game.js: nothing here changes them.
//   const view = createChessView(canvas);              null without 3D support
//   view.draw({ board, from, to, progress, turned, tint, elapsed, mood, watched });
//   view.squareAt(clientX, clientY)                    the square under a point of the page, or -1
//   chessSet(parent).draw(...)                         the board and its pieces alone, 9 by 9, to put in another scene
//   chessSet(parent, { taken: true, sides: 32 })       with the taken pieces lined up on the frame, and rounder pieces
// board: 64 pieces seen by white, positive for white. The piece on `to` comes from `from` while progress goes from 0 to 1.
// turned: black is at the bottom. tint(square) gives { green, mark }: how green the square is, from 0 to 1, and whether a move
// can end there. mood: the one of Hoot, who plays on the other side, see hoot/owl.js. watched: the square it looks at, or -1.
import { CylinderGeometry, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { calm } from '../../calm.js';
import { createOwl } from '../hoot/owl.js';
import { box, crowd, merged } from '../parts.js';
import { color, createStage, drawnTexture, fill, glow, lamplight, lettering, metal, paint, worn } from '../scene.js';
import { pieceShapes } from './pieces.js';

const SIZE = 9; // the 8 squares, and half a square around them for the letters
const TILT = 0.84; // enough to see who sits on the other side
const HOOT = { x: SIZE / 2, z: -1.75, size: 3.3 };
const MOST = 10; // pieces of one kind: two and eight promoted pawns
const START = [8, 2, 2, 2, 1, 1]; // pieces of each kind when a game starts
const TABLE = 12.6; // the light on it, from side to side
const SETTLE = 20; // pictures still drawn once nothing moves
const SMALL = 0.4; // size of a taken piece
const ease = (share) => share * share * (3 - 2 * share);

export function chessSet(scene, { taken = false, sides = 20 } = {}) {
  const [ink, night, steel, green, sun, mist] = ['--ink', '--night', '--steel', '--green', '--sun', '--mist'].map(color);
  const SQUARES = [night.clone().lerp(steel, 0.2), steel.clone().lerp(mist, 0.04)];
  const tone = (square) => 0.95 + 0.1 * ((square * 0.618) % 1); // each one was cut from another stone

  const frame = new Mesh(new RoundedBoxGeometry(SIZE, 0.34, SIZE, 3, 0.07).translate(SIZE / 2, -0.21, SIZE / 2), worn(paint(night.clone().lerp(steel, 0.12), { roughness: 0.55 }), 5));
  frame.receiveShadow = true;
  scene.add(frame);
  // A thin line of metal around the squares.
  const line = [0, 1, 2, 3].map((n) => box(8.14, 0.06, 0.035, 0, -0.03, 4.052).rotateY((n * Math.PI) / 2));
  scene.add(new Mesh(merged(line).translate(SIZE / 2, 0, SIZE / 2), metal(steel, { roughness: 0.3 })));
  const squares = crowd(scene, new RoundedBoxGeometry(0.985, 0.1, 0.985, 1, 0.012).translate(0, -0.05, 0), paint(0xffffff, { roughness: 0.42 }), 64, { tint: night });
  const dots = crowd(scene, new CylinderGeometry(0.15, 0.15, 0.02, 32), paint(sun, { roughness: 0.6 }), 64);
  const materials = [paint(mist.clone().lerp(steel, 0.28), { roughness: 0.36 }), paint(ink.clone().lerp(night, 0.35), { roughness: 0.26, metalness: 0.15 })];
  const shapes = pieceShapes(sides).map((build) => build());
  const pieces = materials.map((material) => shapes.map((shape) => crowd(scene, shape, material, MOST, { shadow: true })));

  // The names of the columns and rows, on the frame.
  const names = [...'abcdefgh', ...'12345678'].map((letter) => {
    const write = (ctx) => {
      ctx.clearRect(0, 0, 64, 64);
      ctx.fillStyle = `#${steel.getHexString()}`;
      ctx.font = lettering(44, 700);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter, 32, 34);
    };
    const map = drawnTexture(64, write);
    document.fonts?.ready.then(() => { write(map.image.getContext('2d')); map.needsUpdate = true; });
    const name = new Mesh(new PlaneGeometry(0.36, 0.36).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    scene.add(name);
    return name;
  });

  const matrix = new Matrix4();
  const [spot, turn, scale, up] = [new Vector3(), new Quaternion(), new Vector3(1, 1, 1), new Vector3(0, 1, 0)];
  const shade = color('--ink');
  let flipped = false;
  const place = (square) => {
    const [x, y] = [square % 8, square >> 3];
    return flipped ? [8 - x, y + 1] : [x + 1, 8 - y];
  };

  // Where the taken pieces stand: on the right of the board, each side next to the player who took them.
  function rowsOf(board) {
    return [1, -1].map((sign, side) => {
      const left = START.map((_, kind) => board.reduce((sum, piece) => sum + (piece === sign * (kind + 1)), 0));
      const promoted = left.reduce((sum, count, kind) => sum + (kind ? Math.max(0, count - START[kind]) : 0), 0);
      const row = START.flatMap((count, kind) => Array(Math.max(0, count - left[kind] - (kind ? 0 : promoted))).fill(kind)).reverse();
      const near = (side === 1) !== flipped; // black pieces were taken by white, who is at the bottom
      const step = Math.min(0.42, 3.7 / row.length);
      return row.map((kind, n) => ({ kind, x: 8.77, z: near ? 8.3 - n * step : 0.7 + n * step }));
    });
  }

  let [before, latest] = [null, null]; // the boards of the last two moves

  function draw({ board, from = -1, to = -1, progress = 1, turned: black = false, tint }) {
    flipped = black;
    if (latest?.some((piece, square) => piece !== board[square])) before = latest;
    if (!latest || before === latest) latest = [...board];
    const eased = ease(progress);
    const counts = pieces.map((side) => side.map(() => 0));
    const put = (piece, square, x, y, z, size = 1) => {
      const [side, kind] = [piece > 0 ? 0 : 1, Math.abs(piece) - 1];
      const n = counts[side][kind]++;
      if (n >= MOST) return;
      turn.setFromAxisAngle(up, kind === 1 ? (x < SIZE / 2 ? Math.PI - 0.35 : 0.35) : 0); // the knights look at the middle
      pieces[side][kind].userData[n] = square;
      pieces[side][kind].setMatrixAt(n, matrix.compose(spot.set(x, y, z), turn, scale.setScalar(size)));
    };

    const moves = from >= 0 && progress < 1;
    const castles = moves && Math.abs(board[to]) === 6 && Math.abs(to - from) === 2;
    let marks = 0;
    for (let square = 0; square < 64; square++) {
      const [x, z] = place(square);
      const { green: share = 0, mark = false } = tint?.(square) ?? {};
      shade.copy(SQUARES[(square + (square >> 3)) % 2 ? 1 : 0]).multiplyScalar(tone(square)).lerp(green, Math.min(1, share * 1.5)).lerp(sun, Math.max(0, share * 1.5 - 0.5));
      squares.setColorAt(square, shade);
      squares.setMatrixAt(square, matrix.makeTranslation(x, 0, z));
      if (mark) dots.setMatrixAt(marks++, matrix.compose(spot.set(x, 0.02, z), turn.identity(), scale.setScalar(board[square] ? 2.9 : 1).setY(1)));
      const piece = board[square];
      if (!piece) continue;
      const comes = !moves ? -1 : square === to ? from : castles && square === (from + to) / 2 ? (to > from ? to + 1 : to - 2) : -1;
      if (comes < 0) {
        put(piece, square, x, 0, z);
        continue;
      }
      const [fx, fz] = place(comes);
      const high = Math.abs(piece) === 2 || square !== to ? 1.1 : 0.14; // over the others, or barely lifted
      put(piece, square, fx + (x - fx) * eased, Math.sin(Math.PI * eased) * high, fz + (z - fz) * eased);
    }

    if (taken) {
      const rows = rowsOf(board);
      const was = moves && before ? rowsOf(before) : rows;
      const gone = moves && before ? before.findIndex((piece, square) => piece * board[to] < 0 && (square === to || !board[square])) : -1;
      rows.forEach((row, side) => {
        const seen = {};
        for (const { kind, x, z } of row) {
          const rank = (seen[kind] = (seen[kind] ?? -1) + 1);
          const old = was[side].filter((one) => one.kind === kind)[rank];
          const piece = (side ? -1 : 1) * (kind + 1);
          if (old) put(piece, -1, x, -0.04, old.z + (z - old.z) * eased, SMALL);
          else if (gone < 0) put(piece, -1, x, -0.04, z, SMALL);
          else { // just taken: it jumps out of the way
            const [fx, fz] = place(gone);
            put(piece, -1, fx + (x - fx) * eased, -0.04 * eased + 1.5 * Math.sin(Math.PI * eased), fz + (z - fz) * eased, 1 + (SMALL - 1) * eased);
          }
        }
      });
    }

    dots.count = marks;
    pieces.forEach((side, s) => side.forEach((mesh, k) => {
      mesh.count = Math.min(MOST, counts[s][k]);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null; // measured again at the next click
    }));
    dots.instanceMatrix.needsUpdate = squares.instanceMatrix.needsUpdate = squares.instanceColor.needsUpdate = true;
    names.forEach((name, n) => {
      const [x, z] = place(n < 8 ? n : (n - 8) * 8);
      name.position.set(n < 8 ? x : 0.24, -0.028, n < 8 ? SIZE - 0.24 : z);
    });
  }

  return { draw, pieces: pieces.flat(), isTurned: () => flipped, place };
}

export function createChessView(canvas) {
  const stage = createStage(SIZE, 2048, { bloom: 0.1, daylight: 0.8 });
  if (!stage) return null;
  const { scene, camera, look, render } = stage;
  fill(scene, 1.1, [SIZE + 5, 5, -6], [SIZE / 2, 0, SIZE / 2]); // from behind: it draws the outline of the black pieces
  scene.background = null;
  const set = chessSet(scene, { taken: true, sides: 32 });

  // Hoot, on the other side of a table that fades into the night, with a soft light behind it.
  const fading = drawnTexture(256, (ctx) => {
    const light = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [share, opacity] of [[0, 1], [0.55, 0.9], [0.8, 0.35], [1, 0]]) light.addColorStop(share, `rgb(255 255 255 / ${opacity})`);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 256, 256);
  });
  const table = new Mesh(new PlaneGeometry(TABLE, TABLE).rotateX(-Math.PI / 2), paint(color('--night').lerp(lamplight(), 0.1), { map: fading, transparent: true, depthWrite: false, roughness: 0.8 }));
  table.position.set(SIZE / 2, -0.38, 2);
  table.receiveShadow = true;
  const halo = glow(lamplight(), 7, 0.22);
  halo.position.set(HOOT.x, 0.8, HOOT.z - 2.5);
  const owl = createOwl();
  owl.group.position.set(HOOT.x, -0.38, HOOT.z);
  owl.group.scale.setScalar(HOOT.size);
  scene.add(table, halo, owl.group);

  // Most of the time only Hoot moves, slowly: half of the pictures are enough then, and none for those who want less motion.
  let shown = '';
  let steady = 0;
  let waited = 0; // ms since Hoot last moved
  document.fonts?.ready.then(() => (shown = ''));

  function draw(position) {
    const { board, from, to, progress = 1, turned, tint, elapsed = 0, mood, watched = -1 } = position;
    const shape = canvas.clientWidth / canvas.clientHeight || 1;
    const tints = tint && Array.from(board, (_, square) => Object.values(tint(square) ?? {}).map((value) => Math.round(value * 100)));
    const now = [board, from, to, progress, turned, tints, mood, watched, canvas.clientWidth, canvas.clientHeight, devicePixelRatio].join();
    if (now !== shown) [shown, steady] = [now, 0];
    waited += elapsed;
    // It takes the shape of its place with its first picture.
    if (Math.abs(canvas.width / canvas.height - shape) < 0.02 && ++steady > SETTLE && (calm || steady % 2)) return;
    set.draw(position);
    const [x, z] = watched < 0 ? [HOOT.x, SIZE + 8] : set.place(watched);
    owl.update({ elapsed: waited, mood, look: [Math.atan2(x - HOOT.x, z - HOOT.z) * 0.8, watched < 0 ? 0.12 : -0.7 + 0.04 * z] });
    waited = 0;
    // The whole board, whatever the shape of the canvas. Tilted, what is near looks larger.
    look(SIZE / 2, SIZE / 2 - 1.55, Math.max(11.4, 10.4 * shape), TILT);
    render(canvas);
  }

  const rays = new Raycaster();
  function squareAt(clientX, clientY) {
    const area = canvas.getBoundingClientRect();
    rays.setFromCamera(new Vector2(((clientX - area.left) / area.width) * 2 - 1, 1 - ((clientY - area.top) / area.height) * 2), camera);
    const [hit] = rays.intersectObjects(set.pieces);
    if (hit) return hit.object.userData[hit.instanceId];
    const { origin, direction } = rays.ray;
    const at = origin.addScaledVector(direction, -origin.y / direction.y);
    const [x, z] = [Math.floor(at.x - 0.5), Math.floor(at.z - 0.5)];
    if (x < 0 || x > 7 || z < 0 || z > 7) return -1;
    return set.isTurned() ? 7 - x + 8 * z : x + 8 * (7 - z);
  }

  return { draw, squareAt };
}
