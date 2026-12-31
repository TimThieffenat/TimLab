// What is written over a 3D picture: light words and lines with a dark edge, to be read on snow as well as at night.
//   const pen = createPen(canvas);            a transparent canvas over the 3D one
//   const { w, h, small } = pen.clear();      at each picture. In full screen, everything grows
//   pen.write('Hello', x, y, { size, font, weight, align, shade });   returns its width
//   pen.figures('0:12', x, y, size);          centered, each figure takes the same room
//   pen.lines([[x0, y0, x1, y1]], 2, shade);  pen.disc(x, y, 3, shade, edge);
import { inks } from './ink.js';

export function createPen(canvas) {
  const ctx = canvas.getContext('2d');
  const [mist, ink, white, text, display] = inks('--mist', '--ink', '--apple', '--text', '--display');
  let [w, h, small] = [0, 0, false];

  function clear() {
    const dense = Math.min(2, devicePixelRatio || 1);
    [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const [wide, high] = [Math.round(w * dense), Math.round(h * dense)];
    if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
    const large = Math.max(1, Math.min(1.7, w / 1100, h / 690));
    [w, h] = [w / large, h / large];
    ctx.setTransform(dense * large, 0, 0, dense * large, 0, 0);
    ctx.clearRect(0, 0, w, h);
    small = w < 560 || h < 380;
    return { w, h, small };
  }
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
  function disc(x, y, size, shade, edge = 0) {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, 2 * Math.PI);
    if (edge) {
      ctx.lineWidth = 2 * edge;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
    ctx.fillStyle = shade;
    ctx.fill();
  }
  function ring(x, y, size, wide, shade, from = 0, to = 2 * Math.PI) {
    for (const [more, color] of [[2.5, ink], [0, shade]]) {
      ctx.beginPath();
      ctx.arc(x, y, size, from, to);
      ctx.lineWidth = wide + more;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }
  return { ctx, display, clear, write, figures, lines, disc, ring };
}
