// What is written over the picture during a run: the sight, the time, the targets, where the shots landed, the course.
//   const hud = createHud(canvas);                    a transparent canvas over the 3D one
//   hud.hit(game.shoot(progress));                    at each shot
//   hud.draw({ game, progress, elapsed, ghost, rival }); at each picture. elapsed: milliseconds since the last one, 0 during a pause
//                                                     ghost: seconds behind the best run (negative: ahead), or null
//                                                     rival: how far the best run was at this moment, in meters, or null
import { number, t } from '../../translate.js';
import { inks } from '../ink.js';
import { BULL, cost, MISSED, RELOAD, RISE, SPEED, STEP_MS, WRONG } from './game.js';

const RINGS = [BULL, 0.45, 0.72]; // where the rings of the targets end, as in targets.js
const STAY = 1100; // milliseconds a message stays by the sight

export const clock = (seconds) => {
  const cents = Math.floor(seconds * 100 + 1e-6);
  const two = (n) => String(n).padStart(2, '0');
  return `${Math.floor(cents / 6000)}:${two(Math.floor(cents / 100) % 60)}.${two(cents % 100)}`;
};

// Puts marks in order at least `room` apart between 0 and `most`, as near as possible to where they belong.
export function apart(places, room, most) {
  const step = Math.min(room, most / Math.max(1, places.length - 1));
  const put = [];
  for (const place of places) put.push(Math.max(place, put.length ? put.at(-1) + step : 0));
  for (let n = put.length - 1, limit = most; n >= 0; n--, limit -= step) put[n] = Math.min(put[n], limit);
  return put;
}

// How far to the left (more than zero) or to the right of the look a target is, in radians.
export function aside(game, target, progress = 1) {
  const [x, z] = game.place(target, progress - 1);
  const [ex, , ez] = game.eye(progress);
  const turn = Math.atan2(ex - x, ez - z) - game.yaw;
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}

export function createHud(canvas) {
  const ctx = canvas.getContext('2d');
  const [sun, red, mist, ink, gray, white, text, display] = inks('--sun', '--red', '--mist', '--ink', '--sky', '--apple', '--text', '--display');
  let [w, h, small] = [0, 0, false];
  let message = null; // the last one only: { words, shade, hit, age }  hit: how far from the sight its four strokes start, 0 for none
  let kick = 0; // from 1 just after a shot to 0
  let loose = 0; // how far running and jumping open the sight, from 0 to 1
  let last = null; // the red target hit last
  let known; // the run on screen
  let missed = 0;
  let seen = new Set(); // the targets that have been on the picture

  function resize() {
    const dense = Math.min(2, devicePixelRatio || 1);
    [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const [wide, high] = [Math.round(w * dense), Math.round(h * dense)];
    if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
    const large = Math.max(1, Math.min(1.7, w / 1100, h / 690)); // full screen: everything grows
    [w, h] = [w / large, h / large];
    ctx.setTransform(dense * large, 0, 0, dense * large, 0, 0);
    small = w < 560 || h < 380;
  }

  // Dark around the light, to be read on snow as well as at night.
  function write(words, x, y, { size = small ? 14 : 16, font = text, weight = 700, align = 'left', shade = mist } = {}) {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = ink;
    ctx.strokeText(words, x, y);
    ctx.fillStyle = shade;
    ctx.fillText(words, x, y);
    return ctx.measureText(words).width;
  }
  // Every figure takes the same room, or the time would shake.
  function figures(words, x, y, size) {
    ctx.font = `800 ${size}px ${display}`;
    const wide = Math.max(...[...'0123456789'].map((figure) => ctx.measureText(figure).width));
    const rooms = [...words].map((letter) => (/\d/.test(letter) ? wide : 0.55 * wide));
    let left = x - rooms.reduce((sum, room) => sum + room, 0) / 2;
    [...words].forEach((letter, n) => {
      write(letter, left + rooms[n] / 2, y, { size, font: display, weight: 800, align: 'center', shade: white });
      left += rooms[n];
    });
  }
  function lines(paths, wide, shade) {
    for (const [more, color] of [[2.5, ink], [0, shade]]) {
      ctx.beginPath();
      for (const [a, b, c, d] of paths) {
        const long = Math.hypot(c - a, d - b) || 1;
        const [u, v] = [((c - a) / long) * (more / 2), ((d - b) / long) * (more / 2)];
        ctx.moveTo(a - u, b - v);
        ctx.lineTo(c + u, d + v);
      }
      ctx.lineCap = 'butt';
      ctx.lineWidth = wide + more;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }
  function disc(x, y, size, shade, edge = 0, around = ink) {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, 2 * Math.PI);
    if (edge) {
      ctx.lineWidth = 2 * edge;
      ctx.strokeStyle = around;
      ctx.stroke();
    }
    ctx.fillStyle = shade;
    ctx.fill();
  }
  const cross = (x, y, from, to) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [x + a * from, y + b * from, x + a * to, y + b * to]);

  const under = () => h / 2 + Math.max(58, 0.2 * h); // where words go: over the floor, or they would hide the next target

  // It opens with a shot, a run or a jump. A ring closes around it while the carbine loads.
  function sight(game) {
    const [x, y] = [w / 2, h / 2];
    const from = 6 + 7 * kick + 5 * loose;
    const to = from + (small ? 7 : 9);
    lines([[x, y - from, x, y - to], [x, y + from, x, y + to], [x - from, y, x - to, y], [x + from, y, x + to, y]], 2, white);
    disc(x, y, 1.4, white, 1.2);
    if (game.reload) {
      ctx.beginPath();
      ctx.arc(x, y, small ? 21 : 27, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * game.ready);
      ctx.lineWidth = 2;
      ctx.strokeStyle = white;
      ctx.globalAlpha = 0.7;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (!message) return;
    const { words, shade, hit, age } = message;
    if (hit && age < 300) lines(cross(x, y, hit, hit + 7 - age / 50), 2.5, white);
    ctx.globalAlpha = Math.min(1, (STAY - age) / 300);
    write(words, x, under(), { size: small ? 14 : 17, font: display, align: 'center', shade });
    ctx.globalAlpha = 1;
  }

  // An arrow at the edge for each side where a target has risen out of sight, until it has been seen. It does not say if it is red.
  function beyond(game, progress) {
    const half = Math.atan((Math.tan(((w < h ? 75 : 62) * Math.PI) / 360) * w) / h); // as in view.js
    const hidden = [];
    game.targets.forEach((target, n) => {
      if (target.up < RISE || target.over || target.off !== null || seen.has(n)) return;
      const turn = aside(game, target, progress);
      if (Math.abs(turn) < half) seen.add(n);
      else hidden.push(turn);
    });
    for (const side of [1, -1]) {
      if (!hidden.some((turn) => turn * side > 0)) continue;
      const [x, y, size] = [side > 0 ? 18 : w - 18, h / 2, small ? 9 : 12];
      lines([[x, y, x + side * size, y - size], [x, y, x + side * size, y + size]], 3.5, white);
    }
  }

  // Every shot that touched a red target, on one target.
  function card(game, x, y, size) {
    disc(x, y, size, ink, 1);
    const ring = (from, to) => { // the drawing of the targets of the course
      ctx.beginPath();
      ctx.arc(x, y, (size * (from + to)) / 2, 0, 2 * Math.PI);
      ctx.lineWidth = size * (to - from);
      ctx.strokeStyle = red;
      ctx.stroke();
    };
    ring(0.93, 1);
    ctx.globalAlpha = 0.6;
    ring(RINGS[1], RINGS[2]);
    ctx.globalAlpha = 1;
    disc(x, y, size * RINGS[0], red);
    const put = ({ spot }) => [x + spot[0] * size, y - spot[1] * size];
    for (const hit of game.hits) if (hit !== last) disc(...put(hit), 2.2, mist, 1);
    if (last) disc(...put(last), 3.4, white, 1.5);
  }

  // The course from start to finish, with its targets, at the top: at the bottom, the carbine would hide it.
  function course(game, rival) {
    const { targets, course: { long } } = game;
    const wide = Math.min(small ? 520 : 640, w - 40);
    const [x, y] = [(w - wide) / 2, small ? 14 : 18];
    const spot = (s) => x + wide * Math.min(1, s / long);
    const runner = spot(game.s);
    lines([[x, y, x + wide, y]], 2, gray);
    lines([[x, y, runner, y]], 3, white);
    lines([[x + wide, y - 7, x + wide, y + 7]], 3, white);
    // From the player to the best run: green in front of it, red behind.
    if (rival !== null) lines([[spot(rival), y, runner, y]], 5, game.s < rival ? red : sun);
    const places = apart(targets.map(({ from }) => (from / long) * wide), 11, wide - 8);
    targets.forEach(({ red: wanted, up, off, over }, n) => {
      const at = x + places[n];
      if (off !== null && wanted) disc(at, y, 4.4, red, 1.8);
      else if (off !== null) { // the drawing on the green targets
        disc(at, y, 5.5, ink);
        lines([[at - 4.5, y, at + 4.5, y], [at, y - 4.5, at, y + 4.5]], 2.5, sun);
      } else if (over && wanted) {
        disc(at, y, 5, ink);
        lines(cross(at, y, 0, 3.6), 2, white);
      } else if (up >= 0 && !over) disc(at, y, 4, white, 1.8);
      else disc(at, y, 1.8, gray, 1.5);
    });
    // Both run along the line, the player in front.
    const arrow = (at, size, shade) => {
      ctx.beginPath();
      ctx.moveTo(at + size, y);
      ctx.lineTo(at - 0.7 * size, y - size);
      ctx.lineTo(at - 0.7 * size, y + size);
      ctx.closePath();
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.fillStyle = shade;
      ctx.fill();
    };
    if (rival !== null) arrow(spot(rival), 6, gray);
    arrow(runner, 8, white);
  }

  const say = (words, shade, hit = 0) => { message = { words, shade, hit, age: 0 }; };
  const seconds = (value) => t('+{n} s', { n: number(value, Math.round(10 * value) % 10 ? 1 : 0) });

  return {
    hit(hit) {
      if (!hit) return; // too early
      kick = 1;
      if (!hit.target) return;
      if (!hit.target.red) return say(t('Green target: {cost}', { cost: seconds(WRONG) }), red);
      last = hit.target;
      say(hit.off <= BULL ? t('Bullseye!') : seconds(Math.max(0.1, cost(hit.off))), white, hit.off <= BULL ? 6 : 12);
    },
    draw({ game, progress = 1, elapsed, ghost = null, rival = null }) {
      resize();
      ctx.clearRect(0, 0, w, h);
      if (!w) return;
      if (known !== game) [known, missed, message, last, kick, loose, seen] = [game, 0, null, null, 0, 0, new Set()];
      if (message && (message.age += elapsed) >= STAY) message = null;
      kick = Math.max(0, kick - elapsed / (RELOAD * STEP_MS));
      const open = game.done ? 0 : game.air ? 1 : 0.45 * Math.min(1, Math.hypot(game.vx, game.vz) / SPEED);
      loose += (open - loose) * (1 - Math.exp(-elapsed / 70));
      if (game.missed > missed) say(t('Red target missed: {cost}', { cost: seconds(MISSED * (game.missed - missed)) }), red);
      missed = game.missed;

      const edge = small ? 12 : 22;
      const big = small ? 22 : 30;
      const [top, line] = small ? [50, 18] : [70, 22];
      const running = game.begun && !game.done ? progress : 1;
      figures(clock(Math.max(0, game.time - (1 - running) * (STEP_MS / 1000))), w / 2, top, small ? 26 : 38);
      const lost = game.total - game.time;
      if (lost >= 0.05) write(t('{cost} of penalties', { cost: seconds(lost) }), w / 2, top + (ghost === null ? 1 : 2) * line, { align: 'center', shade: red });
      if (ghost !== null) write(t(ghost < 0 ? (small ? '{n} s ahead' : '{n} s ahead of the record') : small ? '{n} s behind' : '{n} s behind the record', { n: number(Math.abs(ghost), 1) }), w / 2, top + line, { align: 'center', weight: 500 });

      const many = write(String(game.hits.length), edge, top, { size: big, font: display, weight: 800, shade: white });
      write(` / ${game.targets.filter(({ red }) => red).length}`, edge + many, top, { size: 0.65 * big, font: display });
      write(t(small ? 'Red ones' : 'Red targets hit'), edge, top + line);

      const size = small ? 21 : 38;
      card(game, w - edge - size, (small ? 28 : 36) + size, size);
      course(game, rival);
      if (!game.done) beyond(game, running);
      if (!game.begun && elapsed) write(t('The clock starts when you move.'), w / 2, under(), { size: small ? 14 : 17, align: 'center', shade: white });
      sight(game);
    },
  };
}
