// What the visitor draws: strokes, lists of [x, y] points on a board of 28 by 28 squares, turned into pictures.
export const SIDE = 28;
const RADIUS = 1.15; // half the width of the line, in squares: about as thick as in MNIST

// How much ink each square holds, from 0 to 1.
export function ink(strokes, radius = RADIUS) {
  const picture = new Float64Array(SIDE ** 2);
  const reach = radius + 0.5;
  for (const stroke of strokes) {
    stroke.forEach(([bx, by], n) => {
      const [ax, ay] = stroke[Math.max(0, n - 1)];
      const [dx, dy] = [bx - ax, by - ay];
      const length = dx * dx + dy * dy;
      const first = (a, b) => Math.max(0, Math.floor(Math.min(a, b) - reach));
      const last = (a, b) => Math.min(SIDE - 1, Math.floor(Math.max(a, b) + reach));
      for (let row = first(ay, by); row <= last(ay, by); row++) {
        for (let column = first(ax, bx); column <= last(ax, bx); column++) {
          const [px, py] = [column + 0.5 - ax, row + 0.5 - ay];
          const along = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
          const far = Math.hypot(px - along * dx, py - along * dy);
          const at = row * SIDE + column;
          picture[at] = Math.max(picture[at], Math.min(1, reach - far));
        }
      }
    });
  }
  return picture;
}

// The picture the network gets. The digits of MNIST fill 20 squares and have their weight in the middle: so does this one,
// wherever and however large it was drawn.
export const prepared = (strokes) => {
  const { zoom, dx, dy } = placing(strokes);
  return ink(moved(strokes, zoom, dx, dy));
};

// How the drawing moves on the way: a point goes to zoom * x + dx, zoom * y + dy.
const moved = (strokes, zoom, dx, dy) => strokes.map((stroke) => stroke.map(([x, y]) => [x * zoom + dx, y * zoom + dy]));
export function placing(strokes) {
  const points = strokes.flat();
  if (!points.length) return { zoom: 1, dx: 0, dy: 0 };
  const [xs, ys] = [0, 1].map((axis) => points.map((point) => point[axis]));
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const zoom = Math.min(4, (20 - 2 * RADIUS) / Math.max(right - left, bottom - top, 0.01)); // a dot stays a dot
  const [dx, dy] = [SIDE / 2 - (zoom * (left + right)) / 2, SIDE / 2 - (zoom * (top + bottom)) / 2];
  let [sum, x, y] = [0, 0, 0];
  ink(moved(strokes, zoom, dx, dy)).forEach((value, n) => {
    sum += value;
    x += value * ((n % SIDE) + 0.5);
    y += value * (Math.floor(n / SIDE) + 0.5);
  });
  return { zoom, dx: dx + SIDE / 2 - x / sum, dy: dy + SIDE / 2 - y / sum };
}

// The digits the page writes by itself, one or two strokes each.
const line = (...points) => points;
const arc = (x, y, width, height, from, to) => Array.from({ length: 19 }, (_, n) => {
  const turn = ((from + ((to - from) * n) / 18) * Math.PI) / 180; // 0 on the right, 90 at the bottom
  return [x + width * Math.cos(turn), y + height * Math.sin(turn)];
});
export const WRITTEN = [
  [arc(14, 14, 6, 9, -80, -445)],
  [line([10.5, 8.5], [14.5, 5], [14, 23])],
  [[...arc(13.5, 10, 5, 5, -165, 35), ...line([8, 23], [20.5, 22.5])]],
  [[...arc(13, 9.5, 5, 4.5, -150, 80), ...arc(13, 18.5, 5.8, 4.8, -80, 150)]],
  [line([11.5, 5], [8, 16], [20, 15.5]), line([17, 9.5], [16, 23.5])],
  [[...line([11, 5.5], [9.5, 13]), ...arc(13, 17.5, 6, 5.5, -120, 145)], line([11, 5.5], [19.5, 5])],
  [[...line([17, 5], [11.5, 10.5]), ...arc(14, 17.5, 5.2, 5.3, -170, -520)]],
  [line([8, 6], [20, 5.5], [13, 23.5])],
  [[...arc(14, 9.5, 4.3, 4.3, 60, -240), ...arc(14, 18.5, 5.2, 4.8, -120, 240)]],
  [[...arc(13.5, 10, 4.8, 4.8, -10, -350), ...line([18.3, 11], [17, 23.5])]],
];

// Writes digits one after another. next(ms) returns the strokes so far.
const PACE = 0.022; // squares per ms
const REST = 2600; // ms before the next one
export function createWriter(random = Math.random) {
  let digit = Math.floor(random() * 10);
  let time = 0;
  let strokes;
  let length;
  function write(value) {
    digit = value;
    time = 0;
    // Never twice the same: a little slanted, larger or smaller.
    const [slant, wide, high] = [(random() - 0.5) * 0.3, 0.9 + random() * 0.3, 0.9 + random() * 0.2];
    strokes = WRITTEN[digit].map((stroke) => stroke.map(([x, y]) => [14 + (x - 14) * wide - (y - 14) * slant, 14 + (y - 14) * high]));
    length = strokes.reduce((sum, stroke) => sum + stroke.reduce((far, [x, y], n) => far + (n && Math.hypot(x - stroke[n - 1][0], y - stroke[n - 1][1])), 0), 0);
  }
  write(digit);
  return {
    write,
    get whole() { return strokes; },
    next(ms) {
      time += ms;
      if (time * PACE > length + REST * PACE) write((digit + 1 + Math.floor(random() * 9)) % 10);
      let left = time * PACE;
      const shown = [];
      for (const stroke of strokes) {
        if (left <= 0) break;
        const part = [stroke[0]];
        for (let n = 1; n < stroke.length && left > 0; n++) {
          const [[ax, ay], [bx, by]] = [stroke[n - 1], stroke[n]];
          const step = Math.hypot(bx - ax, by - ay);
          const share = Math.min(1, left / step);
          part.push([ax + (bx - ax) * share, ay + (by - ay) * share]);
          left -= step;
        }
        shown.push(part);
      }
      return shown;
    },
  };
}
