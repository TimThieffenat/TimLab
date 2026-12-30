// The courses of Bullseye. Each one is a list of straight pieces, one after the other; lay() turns it into solid boxes, a line
// to follow and targets. Lengths are in meters. A piece is:
//   long      from its start to the next one, or to the middle of the corner that ends it
//   turn      at its end: 'left' or 'right'
//   gap       void to jump over before it starts; rise: how much higher it is than the piece before
//   wide      of the floor; wall: height of its walls, 0 for none
//   crates    [at, side, long, wide, high], at and side being the middle: how far along, and how far to the right of the line
//   targets   [from, at, side, up, more]: it rises when the player reaches `from` and stands at `at`, `up` meters above the
//             floor. more: size (radius) and swing, how far it slides to each side
//   line      [at, side] points where the line to follow leaves the middle, to go around a crate
// greens is how many targets of the course are green. Which ones changes at every run (game.js).
export const [THICK, WALL] = [0.6, 0.3]; // of the floors and of the walls
export const SIZE = 0.5; // radius of a target
const RUN_OUT = 3; // floor left behind the finish

export const AHEAD = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // north first, then clockwise. Its right hand is the next one
const AFTER = { left: 3, right: 1 };

export function lay({ pieces, greens }) {
  const [floors, walls, crates, targets, legs] = [[], [], [], [], []];
  let [x, y, z, way, s, skip] = [0, 0, 0, 0, 0, 0];
  pieces.forEach((piece, n) => {
    const { long, turn, gap = 0, rise = 0, wide = 4, wall = 3 } = piece;
    const next = pieces[n + 1];
    y += rise;
    const [ahead, right] = [AHEAD[way], AHEAD[(way + 1) % 4]];
    const [ox, oz] = [x, z];
    const spot = (at, side) => [ox + ahead[0] * at + right[0] * side, oz + ahead[1] * at + right[1] * side];
    const box = (a, b, left, side, low, high) => {
      const [[x0, z0], [x1, z1]] = [spot(a, left), spot(b, side)];
      return [Math.min(x0, x1), low, Math.min(z0, z1), Math.max(x0, x1), high, Math.max(z0, z1)];
    };
    const from = skip + gap;
    const corner = turn ? (next.wide ?? 4) / 2 : 0; // the corner is as wide as what comes next
    const to = long + corner;
    const half = wide / 2;
    floors.push(box(from, to, -half, half, y - THICK, y));
    if (wall) {
      const inner = long - corner;
      const start = from - (n ? 0 : WALL);
      walls.push(box(start, turn === 'left' ? inner : to, -half - WALL, -half, y - THICK, y + wall));
      walls.push(box(start, turn === 'right' ? inner : to, half, half + WALL, y - THICK, y + wall));
      if (turn || !next) walls.push(box(to, to + WALL, -half - WALL, half + WALL, y - THICK, y + wall));
      if (!n) walls.push(box(-WALL, 0, -half, half, y - THICK, y + wall));
    }
    for (const [at, side, deep, broad, high] of piece.crates ?? []) crates.push(box(at - deep / 2, at + deep / 2, side - broad / 2, side + broad / 2, y, y + high));
    for (const [start, at, side, up, { size = SIZE, swing = 0 } = {}] of piece.targets ?? []) {
      const [tx, tz] = spot(at, side);
      targets.push({ from: s + start, x: tx, y: y + up, z: tz, floor: y, way, size, swing });
    }
    legs.push({ s, x, y, z, way, from, long, to, half, line: (piece.line ?? []).map(([at, side]) => [...spot(at, side), s + at]) });
    [x, z] = spot(long, 0);
    s += long;
    skip = turn ? half : 0;
    way = (way + (AFTER[turn] ?? 0)) % 4;
  });
  return { floors, walls, crates, boxes: [...floors, ...walls, ...crates], targets: targets.sort((a, b) => a.from - b.from), legs, greens, long: s - RUN_OUT };
}

const forest = {
  greens: 5,
  pieces: [
    { long: 22, targets: [[2, 14, -1, 1.5], [9, 21, 1.1, 1.5]] },
    { long: 14, turn: 'right', crates: [[4, -1.2, 1.2, 1.6, 1.1]], targets: [[1, 15.4, -1, 1.6], [1, 15.4, 1.1, 1.6]] },
    { long: 18, crates: [[9, 0, 0.9, 4, 0.8]], targets: [[2, 13, 1.2, 1.7], [9, 17.5, -1.2, 1.5]] },
    { long: 12, turn: 'left', gap: 2, wall: 1.1, targets: [[-5, 13.4, 0, 1.6], [3, 13.4, 1.2, 2]] },
    { long: 16, wall: 1.1, targets: [[-1, 11, -1.2, 1.5], [6, 15, 1.2, 1.5]] },
    { long: 16, turn: 'left', targets: [[-2, 11, 1.3, 1.5], [3, 17.4, -1, 1.6], [3, 17.4, 1, 1.6]] },
    { long: 14, wide: 5, crates: [[8, 1.3, 1.4, 2.2, 1.4]], line: [[6, -1], [10, -1]], targets: [[-2, 13, -1.6, 1.5], [6, 13.4, 1.6, 1.5]] },
    { long: 14, wide: 5, turn: 'right', gap: 2.2, wall: 1.1, targets: [[-3, 15.4, 0, 1.7], [3, 15.4, 1.6, 1.6]] },
    { long: 22, targets: [[0, 11, -1.2, 1.5], [6, 18, 1.2, 1.5], [9, 20, 0, 2.2]] },
  ],
};

const rooftops = {
  greens: 7,
  pieces: [
    { long: 12, wall: 1, targets: [[1, 11, 1.3, 1.6]] },
    { long: 11, gap: 2.5, wall: 0, wide: 5, targets: [[-3, 9, -1.6, 1.5], [2, 10, 1.6, 1.5]] },
    { long: 12, gap: 3, rise: 0.6, wall: 0, wide: 5, turn: 'left', crates: [[7, 1.4, 1.4, 1.4, 1.4]], targets: [[-2, 13.8, 0, 1.6], [3, 13.8, -1.8, 1.6]] },
    { long: 12, gap: 2.5, wall: 0, targets: [[3, 14.6, 0, 2.6], [6, 11, 1.4, 1.5]] },
    { long: 11, gap: 3, rise: -0.8, wall: 0, targets: [[-3, 9, -1.4, 1.5], [3, 10, 1.4, 1.5]] },
    { long: 13, gap: 3, wall: 1, turn: 'right', targets: [[-1, 14.4, 1, 1.6], [4, 14.4, -1, 1.6]] },
    { long: 12, gap: 3, rise: 0.7, wall: 0, wide: 5, targets: [[-1, 10, 1.7, 1.5], [2, 11, -1.7, 1.5]] },
    { long: 15, gap: 3.2, wall: 1, turn: 'right', wide: 6, crates: [[9, 0, 1.6, 2.4, 1.2]], line: [[7.4, 1.9], [10.6, 1.9]], targets: [[-1, 16.4, -1.8, 1.6], [4, 16.4, 1.8, 1.6]] },
    { long: 13, gap: 2.4, wall: 0, rise: 0.6, targets: [[-2, 11, 0, 1.6], [4, 12, 1.4, 1.6]] },
    { long: 11, gap: 3.2, wall: 0, rise: -0.6, targets: [[-3, 9, 1.4, 1.5], [1, 10, -1.4, 1.5]] },
    { long: 12, gap: 3.2, wall: 0, turn: 'left', targets: [[-1, 13.4, -1, 1.6], [-1, 13.4, 1, 1.6]] },
    { long: 18, gap: 3, wall: 1, rise: 0.6, targets: [[-1, 11, 0, 1.6], [5, 15, 1.4, 1.6], [8, 17, -1.4, 1.6]] },
  ],
};

const warehouse = {
  greens: 8,
  pieces: [
    { long: 16, wide: 7, wall: 4, crates: [[7, -1.8, 2, 2.4, 1.6], [12, 1.9, 2, 2.6, 1.6]], line: [[5, 0.9], [9, 0.6], [12, -1], [14, -1]], targets: [[2, 13.6, -2.4, 1.5], [3, 9, 2.6, 1.5], [6, 12, 2, 2.4]] },
    { long: 14, wide: 7, wall: 4, turn: 'left', crates: [[4, 0, 1.2, 7, 1], [10, 2.4, 2, 2, 2.2]], targets: [[1, 9, -2.4, 1.6], [4, 16.4, 0, 2.4], [5, 16.4, 2.4, 1.5]] },
    { long: 20, wide: 6, wall: 4, crates: [[7, 1.4, 1.6, 3.2, 2.2], [13, -1.4, 1.6, 3.2, 2.2]], line: [[5, -1.6], [9, -1.6], [11, 1.6], [15, 1.6]], targets: [[3, 11, -1.6, 1.6], [7.5, 16, 1.9, 1.5], [12, 19, -1.7, 1.6]] },
    { long: 14, wide: 6, wall: 4, turn: 'left', crates: [[5, 0, 1.4, 6, 0.9], [6.4, 0, 1.4, 6, 1.8]], targets: [[1, 15, -1.6, 2.6], [1, 15, 1.6, 2.6], [6.5, 15, 0, 1.5]] },
    { long: 20, wide: 6, wall: 4, crates: [[9, -1.6, 2, 2.6, 1.6], [15, 1.6, 2, 2.6, 1.6]], line: [[7, 1.2], [11, 1.2], [13, -1.2], [17, -1.2]], targets: [[3, 12, 1.6, 1.5], [6, 9, -1.6, 2.4], [10, 19, -1.6, 1.5]] },
    { long: 18, wide: 6, wall: 4, turn: 'right', crates: [[4, 0, 1, 6, 0.9], [11, 1.8, 1.6, 2.2, 2.4]], line: [[9, -1], [13, -1]], targets: [[-2, 9, -2, 1.5], [3, 20, 0, 2.6], [7, 20, -2, 1.5]] },
    { long: 24, wide: 7, wall: 4, crates: [[7, -2, 1.6, 3, 2.2], [12, 2, 1.6, 3, 2.2], [17, -2, 1.6, 3, 2.2]], line: [[5, 1.7], [9, 1.7], [11, -1.7], [13, -1.7], [15, 1.7], [18, 1.7]], targets: [[0, 10, 2, 1.6], [5, 15, -2, 1.5], [10, 19, 2.4, 1.6], [15, 23, 0, 1.6]] },
  ],
};

const canyon = {
  greens: 9,
  pieces: [
    { long: 10, turn: 'right', wide: 3.4, targets: [[0, 11.3, -0.8, 1.6], [0, 11.3, 0.8, 1.6]] },
    { long: 10, turn: 'left', wide: 3.4, targets: [[-2, 11.3, 0, 1.6, { swing: 1 }]] },
    { long: 12, turn: 'left', wide: 3.4, crates: [[6, 0, 0.8, 3.4, 0.8]], targets: [[-2, 13.3, -0.9, 1.6], [-2, 13.3, 0.9, 2.2]] },
    { long: 12, turn: 'right', wide: 3.4, targets: [[-2, 8, 1, 1.5], [1, 13.3, -0.8, 1.6, { size: 0.4 }]] },
    { long: 13, turn: 'right', wide: 3.4, targets: [[-2, 14.3, 0, 1.7, { swing: 1.1 }], [4, 14.3, 0, 2.6]] },
    { long: 12, turn: 'left', wide: 3.4, crates: [[5, -0.9, 1, 1.6, 1.3]], line: [[3, 0.8], [7, 0.8]], targets: [[-2, 13.3, 1, 1.6], [2, 8, -1, 1.5]] },
    { long: 12, turn: 'left', wide: 3.4, targets: [[-2, 13.3, -0.9, 1.5], [-2, 13.3, 0.9, 1.5], [2, 13.3, 0, 2.4]] },
    { long: 11, turn: 'right', wide: 3.4, targets: [[-2, 12.3, 0, 1.6, { swing: 1.1 }]] },
    { long: 14, turn: 'right', wide: 3.4, crates: [[7, 0.9, 1, 1.6, 1.3]], line: [[5, -0.8], [9, -0.8]], targets: [[-1, 11, -1, 1.5], [3, 15.3, 1, 1.8]] },
    { long: 12, turn: 'left', wide: 3.4, targets: [[-2, 13.3, 0, 2.2, { swing: 1 }], [3, 9, -1, 1.5, { size: 0.4 }]] },
    { long: 12, turn: 'left', wide: 3.4, crates: [[6, 0, 0.8, 3.4, 0.9]], targets: [[-2, 13.3, 1, 1.6], [-2, 13.3, -1, 2.4]] },
    { long: 11, turn: 'right', wide: 3.4, targets: [[-2, 12.3, 0.8, 1.6], [2, 12.3, -0.9, 1.6]] },
    { long: 18, wide: 3.4, targets: [[-1, 10, -1, 1.5], [2, 13, 1, 1.5], [6, 17, 0, 2, { size: 0.4 }]] },
  ],
};

const tower = {
  greens: 9,
  pieces: [
    { long: 12, wide: 5, wall: 1, turn: 'right', targets: [[0, 14, -1.4, 1.6], [0, 14, 1.4, 1.6]] },
    { long: 12, gap: 1, rise: 0.8, wide: 5, wall: 0, targets: [[-2, 11, 1.6, 1.5, { size: 0.4 }]] },
    { long: 14, gap: 2.2, rise: 0.9, wide: 5, wall: 0, turn: 'right', targets: [[-2, 16, 0, 1.8, { swing: 1.6 }], [4, 16, 0, 3]] },
    { long: 12, gap: 1, rise: 0.8, wide: 5, wall: 0, crates: [[7, 0, 1, 5, 0.8]], targets: [[-2, 11, -1.7, 1.6], [-2, 11, 1.7, 1.6]] },
    { long: 14, gap: 2.4, rise: 0.9, wide: 5, wall: 0, turn: 'right', targets: [[-2, 16, 1.4, 1.6], [3, 16, 0, 2.4, { swing: 1.6 }]] },
    { long: 9, gap: 1, rise: 0.8, wide: 4, wall: 0, targets: [[-2, 8, -1.3, 1.5, { size: 0.4 }]] },
    { long: 11, gap: 2.6, rise: 0.9, wide: 4, wall: 0, turn: 'right', targets: [[-2, 12.6, 0, 1.6, { swing: 1.4 }], [3, 12.6, 1.2, 2.4]] },
    { long: 12, gap: 1, rise: 0.8, wide: 4, wall: 0, targets: [[-2, 11, 1.3, 1.5], [1, 11, -1.3, 1.5]] },
    { long: 9, gap: 3, rise: 0.8, wide: 4, wall: 0, turn: 'left', targets: [[-2, 10.6, 0, 2, { swing: 1.4 }]] },
    { long: 12, gap: 1, rise: 0.9, wide: 4, wall: 0, targets: [[-2, 10, 1.3, 1.5], [0, 11, -1.3, 1.5, { size: 0.4 }]] },
    { long: 11, gap: 3, rise: 0.8, wide: 4, wall: 0, turn: 'left', targets: [[-2, 12.6, 0, 1.6, { swing: 1.4 }], [2, 12.6, 0, 2.8]] },
    { long: 12, gap: 1, rise: 0.8, wide: 4, wall: 0, targets: [[-2, 10, -1.3, 1.6], [1, 11, 1.3, 1.6]] },
    { long: 16, gap: 3, rise: 0.6, wide: 5, wall: 1, targets: [[-2, 9, 0, 1.6, { swing: 1.6 }], [3, 14, 1.6, 1.6], [3, 14, -1.6, 1.6]] },
  ],
};

export const COURSES = { forest, rooftops, warehouse, canyon, tower };

// Random numbers from 0 to 1 that come back in the same order for the same seed: 32 bits, as easy to copy in Python.
export function dice(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const mixed = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) >>> 0;
    return ((mixed ^ (mixed >>> 13)) >>> 0) / 2 ** 32;
  };
}

// A course nobody has ever seen. The same seed always gives the same one.
export function randomCourse(seed) {
  const roll = dice(seed);
  const pick = (list) => list[Math.floor(roll() * list.length)];
  const PIECES = 11;
  const some = (from, to) => from + Math.round(roll() * (to - from) * 10) / 10;
  for (;;) {
    const pieces = Array.from({ length: PIECES }, (_, n) => {
      const last = n === PIECES - 1;
      const wide = pick([4, 5, 6]);
      const piece = { long: some(12, 16) + (last ? 5 : 0), wide, wall: pick([0, 1, 3]), targets: [] };
      if (n && roll() < 0.5) Object.assign(piece, { gap: some(1.5, 3), rise: some(-0.8, 0.8) });
      if (!last && roll() < 0.6) piece.turn = pick(['left', 'right']);
      const what = n ? roll() : 1;
      const side = pick([-1, 1]);
      if (what < 0.25) piece.crates = [[8, 0, 1, wide, some(0.7, 1)]];
      else if (what < 0.55) Object.assign(piece, { crates: [[8, (side * wide) / 4, 1.4, wide / 2, some(1.2, 2)]], line: [[6.5, (-side * wide) / 4], [9.5, (-side * wide) / 4]] });
      const end = piece.long + (piece.turn ? 1.2 : -1.5);
      const count = 1 + Math.floor(roll() * 2.5);
      for (let k = 0; k < count; k++) {
        const across = count === 1 ? some(-1, 1) : (k / (count - 1) - 0.5) * (wide - 1.4);
        piece.targets.push([n ? some(-2, 1) + 2 * k : 1, end, across, pick([1.5, 1.7, 2.3]), { size: pick([0.5, 0.5, 0.4]), swing: count === 1 && roll() < 0.5 ? wide / 2 - 0.8 : 0 }]);
      }
      return piece;
    });
    const count = pieces.reduce((sum, { targets }) => sum + targets.length, 0);
    const course = lay({ pieces, greens: Math.round(count * 0.35) });
    if (apart(course)) return course;
  }
}

// Two pieces that do not follow each other must not cross, or come close enough to jump from one to the other.
export function apart({ floors }) {
  const room = 5;
  return floors.every((a, n) => floors.every((b, m) => m < n + 2 || a[0] > b[3] + room || b[0] > a[3] + room || a[2] > b[5] + room || b[2] > a[5] + room));
}
