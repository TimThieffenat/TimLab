// The sounds of a duel, heard from the plane that the camera follows. They are made in src/sounds.js.
//   const sounds = createSounds(root);
//   sounds.step(game, me);             after each step of the rules; me: the plane followed, even when nobody flies it
//   sounds.update(game, planes, me, playing);   at each picture, planes from blend(); playing: the visitor flies it, with alarms
// After the end the survivor flies on and its engine fades slowly, as the camera leaves it.
//   sounds.stop();                     pause, end of a duel, picture off the screen: call it at each picture as long as it lasts
import { gameSounds } from '../../sounds.js';
import { CRUISE, FX, JAMMED, load, OUT, STALL, THROTTLE, UX, VX, X, Z } from './game.js';
import { low } from './hud.js';

const three = (p, at) => [p[at], p[at + 1], p[at + 2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const less = (a, b) => a.map((value, n) => value - b[n]);

// Where `other` is for the pilot of `p`: meters, from -1 at the left to 1 at the right, and how fast it comes.
export function toward(p, other) {
  const [gap, [fx, fy, fz], [ux, uy, uz]] = [less(three(other, X), three(p, X)), three(p, FX), three(p, UX)];
  const far = Math.hypot(...gap) || 1;
  const wing = [fy * uz - fz * uy, fz * ux - fx * uz, fx * uy - fy * ux];
  return { far, side: dot(gap, wing) / far, closing: -dot(less(three(other, VX), three(p, VX)), gap) / far };
}

// The same warnings as the instruments, in the same order.
export function danger(game, p) {
  const speed = Math.hypot(...three(p, VX));
  if (low(game, p)) return 'ground';
  if (p[OUT]) return 'zone';
  return speed < 70 || -dot(three(p, VX), three(p, UX)) / speed > 0.95 * STALL ? 'slow' : '';
}

export function createSounds(root) {
  const sounds = gameSounds(root);
  let hot = 0;
  return {
    step(game, me) {
      const [own, rival] = [game.planes[me], game.planes[1 - me]];
      const { far, side } = toward(own, rival);
      if (game.fired[me]) sounds.gun();
      if (game.fired[1 - me]) sounds.gun(far, side);
      if (game.hit[me]) sounds.touched(side);
      if (game.hit[1 - me]) sounds.struck();
      if (own[JAMMED] > hot) sounds.jammed();
      hot = own[JAMMED];
      if (!game.over || (game.why !== 'shot' && game.why !== 'crash')) return;
      game.planes.forEach((p, n) => {
        if (game.winner === n) return;
        const wet = game.why === 'crash' && game.ground(p[X], p[Z]) === 0;
        if (n === me) sounds.explosion(0, 0, wet);
        else sounds.explosion(Math.min(far, 300), side, wet); // the camera goes there at once
      });
    },
    update(game, planes, me, playing) {
      const p = planes[me];
      if (game.over && game.winner !== me && (game.why === 'shot' || game.why === 'crash')) return this.stop();
      sounds.jet(() => ({ throttle: p[THROTTLE], speed: Math.hypot(...three(p, VX)) / CRUISE, g: load(p), ...toward(p, planes[1 - me]), leaving: game.over }));
      const what = playing && !game.over && danger(game, p);
      if (what) sounds.alarm(what);
    },
    stop: () => sounds.jet(() => null),
  };
}
