// The rooms of Mover drawn at random: each one keeps the idea of its model in mover-rooms.json, but none of its sizes or places.
// The route is drawn with it: it says where each leg ends, as in the models.
import { LOOSE } from '../blocks/physics.js';

const END = 5; // half a side, before the stretch
const UP = 0.8; // one jump
const FLOOR = [0, -END, END]; // a height, and from which x to which x
const middle = ([a, , b, c, y, d]) => [(a + c) / 2, y, (b + d) / 2];

// Each kind returns its platforms, where the cube, the green block, the goal and maybe the gray block may be, and the route.
const KINDS = {
  wall(any) {
    const [x, z] = [any(-1.5, 1), any(0, 3)];
    const left = [0, -END, x];
    return { blocks: [[x, 0, -END, x + 0.6, 3 * UP, z]], start: left, cargo: left, goal: [0, x + 0.6, END], route: () => [{ take: 0 }, { to: [x + 0.3, 0, (z + END) / 2] }, { put: 0 }] };
  },
  step(any) {
    const x = any(-0.5, 2.5);
    return { blocks: [[x, 0, -END, END, UP, END]], start: FLOOR, cargo: FLOOR, goal: [UP, x, END], route: () => [{ take: 0 }, { put: 0 }] };
  },
  gap(any) {
    const [back, left] = [any(-1.5, 0.3), any(-2, -0.5)];
    const right = left + any(1.3, 2.3);
    const blocks = [[-END, 0, back, -END + any(2.2, 3), UP, back + any(1.8, 2.8)], [-END, 0, -END, left, 2 * UP, back], [right, 0, -END, END, 2 * UP, back]];
    return { blocks, start: FLOOR, cargo: FLOOR, goal: [2 * UP, right, END], route: () => [{ take: 0 }, { to: middle(blocks[0]) }, { to: middle(blocks[1]) }, { put: 0 }] };
  },
  stairs(any) {
    const [side, one, last] = [END - any(2.4, 3.4), END - any(2.2, 2.9), -END + any(2.2, 2.6)];
    const two = one - any(0, 1.2);
    const far = side - any(1.2, 1.8);
    const blocks = [
      [side, 0, one, END, UP, END], [side, 0, Math.max(last, two - 2.4), END, 2 * UP, two],
      [side, 0, -END, END, 3 * UP, last], [-END, 0, -END, far, 3 * UP, last],
    ];
    return { blocks, start: FLOOR, cargo: FLOOR, goal: [3 * UP, -END, far], route: () => [{ take: 0 }, ...blocks.slice(0, 3).map((block) => ({ to: middle(block) })), { put: 0 }] };
  },
  ledge(any) {
    const edge = any(-2.5, -0.5);
    return {
      blocks: [[-END, 0, -END, END, 2 * UP, edge]], start: FLOOR, cargo: FLOOR, goal: [2 * UP, -END, END], helper: FLOOR,
      route: ({ goal }) => [{ take: 1 }, { put: 1, to: [Math.max(-4, Math.min(4, goal[0] + any(-1.5, 1.5))), 0, edge + LOOSE / 2 + 0.05] }, { take: 0 }, { on: 1 }, { put: 0 }],
    };
  },
  shelf(any) {
    const [x, edge] = [END - any(2, 3.5), -END + any(2, 3.5)];
    return {
      blocks: [[x, 0, -END, END, 2 * UP, edge]], start: FLOOR, cargo: [2 * UP, x, END], goal: FLOOR, helper: FLOOR,
      route: ({ cargo }) => [{ take: 1 }, { put: 1, to: [cargo[0], 0, edge + LOOSE / 2 + 0.05] }, { on: 1 }, { take: 0 }, { put: 0 }],
    };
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
    const goal = cargo && place(kind, kind.goal, 0.6, [cargo]);
    const helpers = kind.helper && goal ? [place(kind, kind.helper, 0.5, [cargo, goal])] : [];
    if (!goal || helpers.includes(null)) continue;
    const route = kind.route({ cargo, goal });
    const spots = [cargo, ...helpers, ...route.filter((leg) => leg.to && 'put' in leg).map((leg) => leg.to)];
    if (spots.length === 3 && Math.min(far(spots[2], cargo), far(spots[2], helpers[0])) < 1.2 && spots[2][1] === cargo[1]) continue;
    const start = place(kind, kind.start, 0.45, spots);
    if (!start) continue;
    // Any side of the room can be the back one.
    const swap = rng() < 0.5;
    const turn = ([x, y, z]) => (swap ? [z, y, x] : [x, y, z]);
    return {
      name, start: turn(start), cargo: turn(cargo), goal: turn(goal), helpers: helpers.map(turn),
      blocks: kind.blocks.map((block) => [...turn(block.slice(0, 3)), ...turn(block.slice(3))]),
      route: route.map((leg) => (leg.to ? { ...leg, to: turn(leg.to) } : leg)),
    };
  }
}

// Its size too, and a mirror.
export const randomStretch = (rng = Math.random) => [(1 + 0.15 * rng()) * (rng() < 0.5 ? -1 : 1), 0.9 + 0.14 * rng(), 1 + 0.15 * rng()];
