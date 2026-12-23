// The rooms of Mover drawn at random: each one keeps the idea of its model in mover-rooms.json, but none of its sizes or places.
// The same rules as workshop/games/mover_random.py, where the networks practice.

const END = 5; // half a side, before the stretch
const UP = 0.8; // one jump
const FLOOR = [0, -END, END]; // a height, and from which x to which x

// Each kind returns its platforms, and where the cube, the green block, the button and maybe the gray block may be.
const KINDS = {
  wall(any) {
    const [x, z] = [any(-1.5, 1), any(0, 3)];
    const left = [0, -END, x];
    return { blocks: [[x, 0, -END, x + 0.6, 3 * UP, z]], start: left, cargo: left, button: [0, x + 0.6, END] };
  },
  step(any) {
    const x = any(-0.5, 2.5);
    return { blocks: [[x, 0, -END, END, UP, END]], start: FLOOR, cargo: FLOOR, button: [UP, x, END] };
  },
  gap(any) {
    const [back, left] = [any(-1.5, 0.3), any(-2, -0.5)];
    const right = left + any(1.3, 2.3);
    const blocks = [[-END, 0, back, -END + any(2.2, 3), UP, back + any(1.8, 2.8)], [-END, 0, -END, left, 2 * UP, back], [right, 0, -END, END, 2 * UP, back]];
    return { blocks, start: FLOOR, cargo: FLOOR, button: [2 * UP, right, END] };
  },
  stairs(any) {
    const [side, one, last] = [END - any(2.4, 3.4), END - any(2.2, 2.9), -END + any(2.2, 2.6)];
    const two = one - any(0, 1.2);
    const far = side - any(1.2, 1.8);
    const blocks = [
      [side, 0, one, END, UP, END], [side, 0, last + any(0.2, 1.3), END, 2 * UP, two],
      [side, 0, -END, END, 3 * UP, last], [-END, 0, -END, far, 3 * UP, last],
    ];
    return { blocks, start: FLOOR, cargo: FLOOR, button: [3 * UP, -END, far] };
  },
  ledge(any) {
    return { blocks: [[-END, 0, -END, END, 2 * UP, any(-2.5, -0.5)]], start: FLOOR, cargo: FLOOR, button: [2 * UP, -END, END], helper: FLOOR };
  },
  shelf(any) {
    const x = END - any(2, 3.5);
    return { blocks: [[x, 0, -END, END, 2 * UP, -END + any(2, 3.5)]], start: FLOOR, cargo: [2 * UP, x, END], button: FLOOR, helper: FLOOR };
  },
  tower(any) {
    const left = -END + any(2.2, 3.4);
    const right = left + any(0, 1.2);
    const blocks = [[-END, 0, -END, left, 2 * UP, -END + any(3, 6)], [right, 0, -END, END, 3 * UP, -END + any(2.2, 2.8)]];
    return { blocks, start: FLOOR, cargo: [2 * UP, -END, left], button: [3 * UP, right, END], helper: FLOOR };
  },
};

const far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

export function randomRoom(name, rng = Math.random) {
  const any = (a, b) => a + (b - a) * rng();
  // A place in this zone where something this wide is all on the same floor. taken: spots to stay away from.
  const place = ({ blocks }, [height, from, to], half, taken) => {
    for (let tries = 0; tries < 100; tries++) {
      const [x, z] = [any(Math.max(from, -END) + half, Math.min(to, END) - half), any(-END + half, END - half)];
      const under = blocks.filter(([a, , b, c, , d]) => x + half > a && x - half < c && z + half > b && z - half < d);
      const flat = height === 0 ? !under.length : under.length === 1 && under[0][4] === height
        && x - half >= under[0][0] && x + half <= under[0][3] && z - half >= under[0][2] && z + half <= under[0][5];
      if (flat && taken.every((spot) => far(spot, [x, 0, z]) > 1.2)) return [x, height, z];
    }
    return null;
  };
  for (;;) {
    const kind = KINDS[name](any);
    const cargo = place(kind, kind.cargo, 0.5, []);
    const button = cargo && place(kind, kind.button, 0.6, [cargo]);
    const helpers = kind.helper && button ? [place(kind, kind.helper, 0.5, [cargo, button])] : [];
    const start = button && !helpers.includes(null) && place(kind, kind.start, 0.45, [cargo, ...helpers]);
    if (!start) continue;
    // Any side of the room can be the back one.
    const swap = rng() < 0.5;
    const turn = ([x, y, z]) => (swap ? [z, y, x] : [x, y, z]);
    return {
      name, start: turn(start), cargo: turn(cargo), button: turn(button), helpers: helpers.map(turn),
      blocks: kind.blocks.map((block) => [...turn(block.slice(0, 3)), ...turn(block.slice(3))]),
    };
  }
}

// Its size too, and a mirror.
export const randomStretch = (rng = Math.random) => [(1 + 0.15 * rng()) * (rng() < 0.5 ? -1 : 1), 0.9 + 0.14 * rng(), 1 + 0.15 * rng()];
