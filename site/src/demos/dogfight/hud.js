// The instruments over the picture, for whoever flies the plane `me`: the visitor or an AI.
//   const hud = createHud(canvas);            a transparent canvas over the 3D one
//   hud.draw({ game, me, plane, rival, camera, elapsed, aim, yours });   after camera.follow(), planes from blend()
//                                             aim: the direction the visitor shows, or null; yours: the visitor flies it, and gets the warnings
import { Vector3 } from 'three';
import { calm } from '../../calm.js';
import { number, t } from '../../translate.js';
import { inks } from '../ink.js';
import { createPen } from '../pen.js';
import { aimed, FX, FY, FZ, HEALTH, HEALTH_FULL, HEAT, HEAT_FULL, JAMMED, load, OUT, OUT_LIMIT, RANGE, ROUND, STALL, STEP, THROTTLE, UX, UY, UZ, VX, VY, VZ, X, Y, Z, ZONE } from './game.js';

const AROUND = 3200; // meters from the middle to the edge of the radar

// Whether the land comes within `room` meters on the way the plane goes, in the next seconds.
export const low = (game, p, seconds = 4, room = 40) => {
  for (let s = 0.5; s <= seconds; s += 0.5) if (p[Y] + p[VY] * s - game.ground(p[X] + p[VX] * s, p[Z] + p[VZ] * s) < room) return true;
  return false;
};

// Where to show something that is out of the picture: [x, y, angle], this far from the sides and from the top.
// The first two numbers are its place to the right of the camera and above it.
export function edge([right, up], w, h, aside, over = aside) {
  const long = Math.hypot(right, up) || 1;
  const [dx, dy] = long < 1e-6 ? [0, 1] : [right / long, -up / long];
  const far = Math.min((w / 2 - aside) / Math.max(1e-6, Math.abs(dx)), (h / 2 - over) / Math.max(1e-6, Math.abs(dy)));
  return [w / 2 + dx * far, h / 2 + dy * far, Math.atan2(dy, dx)];
}

// The place of something on the radar, the nose up: [right, ahead] in shares of its radius, never beyond the edge.
export function onRadar(p, x, z) {
  const long = Math.hypot(p[FX], p[FZ]) || 1;
  const [ax, az] = [p[FX] / long, p[FZ] / long];
  const [dx, dz] = [(x - p[X]) / AROUND, (z - p[Z]) / AROUND];
  return [-dx * az + dz * ax, dx * ax + dz * az];
}

export function createHud(canvas) {
  const pen = createPen(canvas);
  const { ctx, write, lines, disc, ring } = pen;
  const [sun, red, mist, ink, gray, white] = inks('--sun', '--red', '--mist', '--ink', '--sky', '--apple');
  const point = new Vector3();
  let [w, h, small] = [0, 0, false];
  let clock = 0;
  let struck = Infinity; // ms since a round of this plane touched
  let steps = -1;

  // The place of a point on the picture, and in front of the camera.
  function project(camera, x, y, z) {
    point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const [right, up, far] = [point.x, point.y, -point.z];
    point.applyMatrix4(camera.projectionMatrix);
    return { x: ((point.x + 1) / 2) * w, y: ((1 - point.y) / 2) * h, far, side: [right, up] };
  }
  const inside = (spot, room = 0) => spot.far > 1 && spot.x > room && spot.x < w - room && spot.y > room && spot.y < h - room;

  // Where the rounds go, as far as the rival is. Around it, the heat of the gun.
  function sight(camera, plane, rival, yours) {
    const far = Math.min(RANGE, Math.max(150, Math.hypot(rival[X] - plane[X], rival[Y] - plane[Y], rival[Z] - plane[Z])));
    const spot = project(camera, plane[X] + plane[FX] * far, plane[Y] + plane[FY] * far, plane[Z] + plane[FZ] * far);
    if (!inside(spot)) return;
    const { x, y } = spot;
    const good = aimed(plane, rival);
    const shade = good ? sun : white;
    const [from, to] = small ? [6, 13] : [8, 18];
    lines([[x - to, y, x - from, y], [x + from, y, x + to, y], [x, y - to, x, y - from], [x, y + from, x, y + to]], 2, shade);
    disc(x, y, 1.5, shade, 1.2);
    if (struck < 180) lines([[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [x + 9 * a, y + 9 * b, x + 16 * a, y + 16 * b]), 2.5, sun);
    const heat = plane[JAMMED] ? 1 : plane[HEAT] / HEAT_FULL;
    if (yours && heat > 0.04) ring(x, y, small ? 20 : 27, 3, plane[JAMMED] || heat > 0.75 ? red : mist, Math.PI / 2, Math.PI / 2 + 2 * Math.PI * heat);
    if (plane[JAMMED] && yours) write(t('Gun too hot'), x, y + (small ? 40 : 52), { align: 'center', shade: white });
  }

  // Corners around the rival with its distance, or an arrow on the edge toward it.
  function mark(camera, plane, rival) {
    const spot = project(camera, rival[X], rival[Y], rival[Z]);
    const far = Math.hypot(rival[X] - plane[X], rival[Y] - plane[Y], rival[Z] - plane[Z]);
    const words = far < 995 ? t('{n} m', { n: number(Math.round(far / 10) * 10) }) : t('{n} km', { n: number(far / 1000, 1) });
    const near = far < RANGE;
    const shade = aimed(plane, rival) ? sun : near ? white : mist;
    if (inside(spot, 12)) {
      const size = Math.max(small ? 11 : 14, Math.min(60, ((10 / spot.far) * h) / (2 * Math.tan((camera.fov * Math.PI) / 360))));
      const { x, y } = spot;
      const leg = size * 0.4;
      lines([[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([a, b]) => [[x + a * size, y + b * size, x + a * (size - leg), y + b * size], [x + a * size, y + b * size, x + a * size, y + b * (size - leg)]]), near ? 2.5 : 1.5, shade);
      write(words, x, y > 110 ? y - size - 9 : y + size + 20, { align: 'center', shade }); // above, for the sight is often right below
      return;
    }
    const [x, y, angle] = edge(spot.side, w, h, small ? 95 : 190, small ? 60 : 90);
    const size = small ? 10 : 14;
    const tip = (turn, long) => [x + long * Math.cos(angle + turn), y + long * Math.sin(angle + turn)];
    const [ahead, left, right] = [tip(0, size), tip(2.4, size), tip(-2.4, size)];
    lines([[...left, ...ahead], [...right, ...ahead]], 3.5, shade);
    const [wx, wy] = tip(Math.PI, size + (small ? 12 : 16) + 24 * Math.abs(Math.cos(angle))); // words are wider than high
    write(words, wx, wy + 5, { align: 'center', shade });
  }

  // The horizon, open in the middle, and a small mark where the plane really goes.
  function attitude(camera, plane) {
    const speed = Math.hypot(plane[VX], plane[VY], plane[VZ]);
    const [cx, cy, cz] = camera.position.toArray();
    const level = Math.hypot(plane[FX], plane[FZ]);
    if (level > 0.1) {
      const [ax, az] = [plane[FX] / level, plane[FZ] / level];
      const at = (turn) => project(camera, cx + 1000 * (ax - turn * az), cy, cz + 1000 * (az + turn * ax));
      const [a, b, c, d] = [-0.3, -0.12, 0.12, 0.3].map(at);
      ctx.globalAlpha = 0.8;
      if ([a, b, c, d].every((spot) => inside(spot))) lines([[a.x, a.y, b.x, b.y], [c.x, c.y, d.x, d.y]], 1, white);
      ctx.globalAlpha = 1;
    }
    const way = project(camera, plane[X] + (plane[VX] / speed) * RANGE, plane[Y] + (plane[VY] / speed) * RANGE, plane[Z] + (plane[VZ] / speed) * RANGE);
    if (!small && inside(way)) {
      ring(way.x, way.y, 5, 1.5, mist);
      lines([[way.x - 13, way.y, way.x - 6, way.y], [way.x + 6, way.y, way.x + 13, way.y], [way.x, way.y - 11, way.x, way.y - 6]], 1.5, mist);
    }
  }

  // As many bars as the hits a plane can take.
  function health(x, y, value, shade, way) {
    const high = small ? 10 : 13;
    const wide = (small ? 80 : 112) / HEALTH_FULL - 3;
    for (let n = 0; n < HEALTH_FULL; n++) {
      const left = x + way * n * (wide + 3);
      const full = n < value;
      ctx.globalAlpha = full ? 1 : 0.4;
      lines([[left, y, left + way * wide, y]], full ? high : 3, full ? shade : gray);
    }
    ctx.globalAlpha = 1;
  }

  function radar(plane, rival, x, y, size) {
    ctx.globalAlpha = 0.55;
    disc(x, y, size, ink);
    ctx.globalAlpha = 1;
    ring(x, y, size, 1.5, gray);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, size - 1, 0, 2 * Math.PI);
    ctx.clip();
    const put = (px, pz) => { const [right, ahead] = onRadar(plane, px, pz); return [x + right * size, y - ahead * size]; };
    const corners = [[-ZONE, -ZONE], [ZONE, -ZONE], [ZONE, ZONE], [-ZONE, ZONE]].map(([px, pz]) => put(px, pz));
    lines(corners.map((from, n) => [...from, ...corners[(n + 1) % 4]]), 1.5, plane[OUT] ? red : mist);
    ctx.restore();
    const [right, ahead] = onRadar(plane, rival[X], rival[Z]);
    const far = Math.max(1, Math.hypot(right, ahead) / 0.9);
    disc(x + (right / far) * size, y - (ahead / far) * size, small ? 3 : 4, red, 1.5);
    lines([[x, y - 6, x - 4, y + 4], [x, y - 6, x + 4, y + 4]], 2, white); // the plane itself
  }

  function warning(game, plane) {
    const speed = Math.hypot(plane[VX], plane[VY], plane[VZ]);
    const rise = -(plane[VX] * plane[UX] + plane[VY] * plane[UY] + plane[VZ] * plane[UZ]) / speed;
    if (low(game, plane)) return t('Pull up!');
    if (plane[OUT]) return t('Back to the fight: {n} s', { n: Math.max(0, Math.ceil((OUT_LIMIT - plane[OUT]) * STEP)) });
    if (speed < 70 || rise > 0.95 * STALL) return t('Too slow');
    return '';
  }

  return {
    draw({ game, me, plane, rival, camera, elapsed, aim = null, yours = false }) {
      ({ w, h, small } = pen.clear());
      if (!w) return;
      clock += elapsed;
      struck += elapsed;
      if (game.steps !== steps) {
        if (game.hit[me]) struck = 0;
        steps = game.steps;
      }
      const side = small ? 14 : 26;
      if (!game.over) {
        if (yours) attitude(camera, plane); // whoever watches would take it for debris
        mark(camera, plane, rival);
        sight(camera, plane, rival, yours);
        if (aim) {
          const spot = project(camera, plane[X] + aim[0] * 2000, plane[Y] + aim[1] * 2000, plane[Z] + aim[2] * 2000);
          if (inside(spot)) ring(spot.x, spot.y, small ? 12 : 16, 2, sun);
        }
      }

      const left = Math.max(0, Math.ceil((ROUND - game.steps) * STEP));
      pen.figures(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, w / 2, small ? 28 : 42, small ? 22 : 30);
      health(w / 2 - (small ? 38 : 62), small ? 20 : 31, plane[HEALTH], white, -1);
      health(w / 2 + (small ? 38 : 62), small ? 20 : 31, rival[HEALTH], red, 1);
      if (game.over) return;

      // Speed on the left, height on the right.
      const speed = Math.hypot(plane[VX], plane[VY], plane[VZ]);
      const big = small ? 20 : 28;
      const style = { size: big, font: pen.display, weight: 800, shade: white };
      const middle = !small ? h / 2 : w > h ? 0.42 * h : h - 52; // on a phone, out of the way of the fight and above the thumbs
      const under = small ? 17 : 21;
      write(number(Math.round(speed * 3.6)), side, middle, style);
      write('km/h', side, middle + under, { weight: 500 });
      write(`${number(Math.max(0, load(plane)), 1)} g`, side, middle + 2 * under, load(plane) > 7 ? { weight: 800, shade: white } : { weight: 500 });
      const high = h * (small ? 0.16 : 0.2);
      const foot = middle - big - 8;
      lines([[side + 3, foot, side + 3, foot - high]], 3, gray); // the throttle
      lines([[side + 3, foot, side + 3, foot - high * plane[THROTTLE]]], 5, white);
      write(number(Math.round(plane[Y] / 10) * 10), w - side, middle, { ...style, align: 'right' });
      write(t('altitude, m'), w - side, middle + under, { align: 'right', weight: 500 });
      if (!small) write(t('{n} above ground', { n: number(Math.max(0, Math.round((plane[Y] - game.ground(plane[X], plane[Z])) / 10) * 10)) }), w - side, middle + 2 * under, { align: 'right', weight: 500 });
      const size = small ? 34 : 62;
      radar(plane, rival, w - side - size, small ? 44 + size : h - side - size, size);

      const words = yours && warning(game, plane);
      if (words && (calm || clock % 600 < 450)) {
        // Dark on red: red letters get lost in the sunset.
        const y = Math.max(h * 0.27, small ? 118 : 168); // below the arrow toward the rival and its distance
        const tall = small ? 18 : 26;
        ctx.font = `800 ${tall}px ${pen.display}`;
        const wide = ctx.measureText(words).width + tall;
        ctx.fillStyle = red;
        ctx.fillRect(w / 2 - wide / 2, y - tall * 1.05, wide, tall * 1.45);
        ctx.fillStyle = ink;
        ctx.textAlign = 'center';
        ctx.fillText(words, w / 2, y);
      }
    },
  };
}
