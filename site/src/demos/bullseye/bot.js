// A player that knows the course and sees everything. It is not an AI: it shows the game on the home page, and tests that every
// course can be finished. calm is how long it aims, in steps, before it shoots.
import { HALF } from './game.js';

const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const clamp = (value, most) => Math.max(-most, Math.min(most, value));

// The points of the line to follow: [x, z, meters from the start].
export function line({ legs }) {
  const points = [[0, 0, 0]];
  for (const leg of legs) {
    points.push(...leg.line);
    points.push([leg.x + [0, 1, 0, -1][leg.way] * leg.long, leg.z + [-1, 0, 1, 0][leg.way] * leg.long, leg.s + leg.long]);
  }
  return points;
}

export function createBot(game, { calm = 5, quick = 0.13 } = {}) {
  const points = line(game.course);
  const solid = (x, y, z, size = 0) => game.course.boxes.some((b) => x > b[0] - size && x < b[3] + size && y > b[1] && y < b[4] && z > b[2] - size && z < b[5] + size);
  let next = 1;
  let steady = 0;
  let falls = 0;
  // Moves its eyes, and gives what to do: { ahead, aside, jump, fire }.
  return () => {
    if (game.falls > falls) [falls, next] = [game.falls, points.findIndex(([, , s]) => s > game.safe)];
    const reach = game.air ? 0.4 : 0.8;
    while (next < points.length - 1 && Math.hypot(points[next][0] - game.x, points[next][1] - game.z) < reach) next++;
    const [dx, dz] = [points[next][0] - game.x, points[next][1] - game.z];
    const far = Math.max(1e-6, Math.hypot(dx, dz));
    const [wx, wz] = [dx / far, dz / far];

    // It turns to the red target it sees, or to where it runs.
    const aims = game.targets.filter(({ red, up, over, off }) => red && up >= 0 && !over && off === null).map((target) => {
      const [x, z] = game.place(target, 1);
      const [ex, ey, ez] = game.eye();
      const flat = Math.hypot(x - ex, z - ez);
      const [yaw, pitch] = [Math.atan2(ex - x, ez - z), Math.atan2(target.y - ey, flat)];
      return { target, yaw, pitch, flat, seen: game.sight(1, yaw, pitch).target === target };
    }).filter(({ seen }) => seen).sort((a, b) => a.flat - b.flat);
    const aim = aims[0];
    const yaw = aim ? aim.yaw : Math.atan2(-wx, -wz);
    const pitch = aim ? aim.pitch : 0;
    game.yaw += clamp(turnTo(game.yaw, yaw) * 0.35, quick);
    game.pitch += clamp((pitch - game.pitch) * 0.35, quick);
    const sharp = aim && game.sight().target === aim.target && Math.abs(turnTo(game.yaw, yaw)) * aim.flat < 0.12;
    steady = sharp ? steady + 1 : 0;

    // A hole or something tall right ahead: jump. The floor under a crate is not a hole.
    const probe = (away, up) => solid(game.x + wx * away, game.y + up, game.z + wz * away);
    const hole = far > 1.2 && ![-0.2, -0.7, -1.2, -1.7, -2.2].some((up) => probe(0.45, up));
    const step = far > 0.6 && probe(HALF + 0.75, 0.4);
    const [c, s] = [Math.cos(game.yaw), Math.sin(game.yaw)];
    const late = aim && aim.flat < 7 ? 0.45 : 1; // it slows down rather than leave a target behind
    return {
      ahead: (-s * wx - c * wz) * (hole || step || game.air ? 1 : late),
      aside: (c * wx - s * wz) * (hole || step || game.air ? 1 : late),
      jump: !game.air && (hole || step),
      fire: steady > calm && !game.reload,
    };
  };
}
