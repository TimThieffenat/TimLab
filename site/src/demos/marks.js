// Shows in a game what is chosen in its network: a laser for a sensor, a leg for its hip, an arrow for a push.
//   showMarks(canvas, () => network, (spot) => marks, world);
// spot comes from network.focus(): { output, index, seen }. Each game says in its marks.js where that is, in the coordinates
// of its scene, or of world, a group that moves in it:
//   { line: [[x, y, z], ...], arrow, dot, wide, lost }   wide: in tiles. lost: a sensor that has found nothing
//   { ring: [x, y, z], size, share }                     share: how much of the ring is drawn
//   { floor: [[x, y, z], ...] }                          squares of one tile, from their middles
// If the game is out of sight, a click in the network brings it back.
// They are drawn over the picture, so that nothing in the game hides them.
import { Vector3 } from 'three';
import { number, t } from '../translate.js';
import { overlays } from './scene.js';

export function showMarks(canvas, network, find, world) {
  const css = getComputedStyle(document.documentElement);
  const [sun, gray, ink, white, text] = ['--sun', '--sky', '--ink', '--mist', '--text'].map((name) => css.getPropertyValue(name).trim());
  const point = new Vector3();

  function draw(ctx, camera) {
    const spot = network()?.focus();
    if (!spot) return;
    const marks = find(spot);
    if (!marks?.length) return;
    const dot = canvas.width / canvas.clientWidth; // the size of a CSS pixel
    const project = (place) => {
      point.fromArray(place);
      if (world) point.add(world.position);
      point.project(camera);
      return [((point.x + 1) / 2) * canvas.width, ((1 - point.y) / 2) * canvas.height];
    };
    // How many pixels a length covers around a place, as seen from the camera.
    const measure = (place, length) => {
      point.fromArray(place);
      if (world) point.add(world.position);
      const away = point.applyMatrix4(camera.matrixWorldInverse).z;
      return (length * camera.projectionMatrix.elements[5] * canvas.height) / 2 / -away;
    };
    const trace = (points) => {
      ctx.beginPath();
      points.forEach(([x, y], n) => ctx[n ? 'lineTo' : 'moveTo'](x, y));
    };
    // Dark around the light: it can be read on snow as well as at night.
    const stroke = (wide, color) => {
      for (const [more, value] of [[3 * dot, ink], [0, color]]) {
        ctx.lineWidth = wide + more;
        ctx.strokeStyle = value;
        ctx.stroke();
      }
    };
    const fill = (x, y, radius, color) => {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    };

    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    let label;
    for (const mark of marks) {
      const color = mark.lost ? gray : sun;
      if (mark.floor) {
        ctx.beginPath();
        for (const [x, y, z] of mark.floor) {
          [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach(([a, b], n) => ctx[n ? 'lineTo' : 'moveTo'](...project([x + a, y, z + b])));
          ctx.closePath();
        }
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = color;
        ctx.fill();
        ctx.globalAlpha = 1;
        label ??= mark.floor.length && project(mark.floor[0]);
      } else if (mark.ring) {
        const [x, y] = project(mark.ring);
        const radius = Math.max(9 * dot, measure(mark.ring, mark.size));
        ctx.beginPath();
        ctx.arc(x, y, radius, -Math.PI / 2, (2 * (mark.share ?? 1) - 0.5) * Math.PI);
        stroke(3 * dot, color);
        label ??= [x, y - radius];
      } else {
        const points = mark.line.map(project);
        const [end, before] = [points.at(-1), points.at(-2)];
        const wide = mark.wide ? Math.max(5 * dot, measure(mark.line[0], mark.wide)) : 2.5 * dot;
        const long = Math.hypot(end[0] - before[0], end[1] - before[1]);
        ctx.globalAlpha = mark.wide ? 0.75 : 1;
        trace(points);
        stroke(wide, color);
        ctx.globalAlpha = 1;
        if (mark.arrow && long > 5 * dot) {
          const [ux, uy] = [(end[0] - before[0]) / long, (end[1] - before[1]) / long];
          const head = 10 * dot;
          trace([[-1, 0.7], [0, 0], [-1, -0.7]].map(([a, b]) => [end[0] + head * (a * ux - b * uy), end[1] + head * (a * uy + b * ux)]));
          stroke(3 * dot, color);
        } else if (mark.dot || mark.arrow) {
          fill(...end, 6.5 * dot, ink);
          fill(...end, 5 * dot, color);
        }
        label ??= end;
      }
    }
    if (label) {
      const words = `${t(spot.name)} ${number(spot.value, 2).replace('-', '−')}`;
      ctx.font = `600 ${15 * dot}px ${text}`;
      const half = ctx.measureText(words).width / 2 + 8 * dot;
      const x = Math.min(Math.max(label[0], half), canvas.width - half);
      const y = Math.min(Math.max(label[1] - 24 * dot, 16 * dot), canvas.height - 16 * dot);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5 * dot;
      ctx.strokeStyle = ink;
      ctx.strokeText(words, x, y);
      ctx.fillStyle = white;
      ctx.fillText(words, x, y);
    }
    ctx.restore();
  }

  // On a phone, or with a tall network, the game may be out of sight when its network is clicked.
  document.addEventListener('look', ({ target }) => {
    const view = network();
    if (view?.canvas !== target || !view.focus()) return;
    const { top, bottom, height } = canvas.getBoundingClientRect();
    if (Math.min(bottom, innerHeight) - Math.max(top, 0) >= height / 2) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    canvas.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  });
  overlays.set(canvas, [...(overlays.get(canvas) ?? []), draw]);
}
