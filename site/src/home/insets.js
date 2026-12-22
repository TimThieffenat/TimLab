// The small drawings inside the big titles of the home page. Snake is the real AI; the others only illustrate.
import { bestAction } from '../demos/neurotrain.js';
import { PADDLE, Pong, SIZE as FIELD, STEP_MS } from '../demos/pong/game.js';
import { SIZE as GRID, Snake } from '../demos/snake/game.js';

const css = getComputedStyle(document.documentElement);
const [ink, sky, sun, apple] = ['--ink', '--sky', '--sun', '--apple'].map((name) => css.getPropertyValue(name).trim());

// Each one returns draw(ctx, width, height, seconds).
export const insets = {
  snake(model) {
    let game = new Snake();
    let played = 0;
    return (ctx, w, h, t) => {
      if (t - played > 0.11) {
        played = t;
        if (game.done) game = new Snake();
        else game.step(bestAction(model, game.observe()));
      }
      const cell = w / GRID;
      const center = (n) => (n + 0.5) * cell;
      if (game.food) dot(ctx, center(game.food[0]), center(game.food[1]), cell * 0.45, apple);
      ctx.strokeStyle = sun;
      ctx.lineWidth = cell * 0.8;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const [x, y] of game.body) ctx.lineTo(center(x), center(y));
      ctx.stroke();
    };
  },

  // A sensor signal: the bursts are gestures, and turn green once recognized.
  motion() {
    return (ctx, w, h, t) => {
      const step = w / 90;
      ctx.lineWidth = h / 16;
      ctx.lineJoin = 'round';
      for (let x = 0; x < w; x += step) {
        const y = (at) => {
          const s = at / h + t * 0.5;
          const burst = Math.max(0, Math.sin(s * 2.4)) ** 4;
          return { burst, y: h / 2 + h * (0.03 * Math.sin(s * 23) + 0.34 * burst * Math.sin(s * 31)) };
        };
        const [from, to] = [y(x), y(x + step)];
        ctx.strokeStyle = from.burst > 0.08 ? sun : sky;
        ctx.beginPath();
        ctx.moveTo(x, from.y);
        ctx.lineTo(x + step * 1.2, to.y);
        ctx.stroke();
      }
    };
  },

  // Rows of tubes seen from the front: a scan finds them one column after another.
  vision() {
    return (ctx, w, h, t) => {
      const gap = h / 3;
      const columns = Math.floor(w / gap);
      const left = (w - columns * gap) / 2;
      const scan = ((t * 0.3) % 1.4) * w;
      for (let i = 0; i < columns * 3; i++) {
        const x = left + ((i % columns) + 0.5) * gap;
        const y = (Math.floor(i / columns) + 0.5) * gap;
        dot(ctx, x, y, gap * 0.24, sky);
        if (x > scan) continue;
        ctx.strokeStyle = sun;
        ctx.lineWidth = h / 28;
        ctx.strokeRect(x - gap * 0.37, y - gap * 0.37, gap * 0.74, gap * 0.74);
      }
    };
  },

  beacon() {
    return (ctx, w, h, t) => {
      ctx.strokeStyle = sky;
      ctx.lineWidth = h / 22;
      for (const offset of [0, 1 / 3, 2 / 3]) {
        const age = (t * 0.35 + offset) % 1;
        ctx.globalAlpha = 1 - age;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, h * (0.1 + 0.42 * age), 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      dot(ctx, w / 2, h / 2, h * 0.1, sun);
    };
  },

  // A closed track with a car going round. Only a drawing: the real game is in demos/racer.
  track() {
    const at = (w, h, turn) => {
      const a = turn * 2 * Math.PI;
      const r = 1 + 0.18 * Math.sin(3 * a + 1) + 0.1 * Math.cos(5 * a);
      return [w / 2 + w * 0.34 * r * Math.cos(a), h / 2 + h * 0.29 * r * Math.sin(a)];
    };
    return (ctx, w, h, t) => {
      ctx.strokeStyle = sky;
      ctx.lineWidth = h * 0.15;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < 120; i++) ctx.lineTo(...at(w, h, i / 120));
      ctx.closePath();
      ctx.stroke();
      dot(ctx, ...at(w, h, t * 0.16), h * 0.075, apple);
    };
  },

  pong() {
    let game = new Pong();
    let played = 0;
    const chase = (player) => {
      const gap = game.y + 0.5 - (game.paddles[player] + PADDLE / 2);
      return gap < -0.3 ? 1 : gap > 0.3 ? 2 : 0;
    };
    return (ctx, w, h, t) => {
      if ((t - played) * 1000 > STEP_MS) {
        played = t;
        if (game.done) game = new Pong();
        game.step([chase(0), chase(1)]);
      }
      const unit = w / FIELD;
      ctx.fillStyle = sun;
      ctx.fillRect(0, game.paddles[0] * unit, unit, PADDLE * unit);
      ctx.fillStyle = sky;
      ctx.fillRect(w - unit, game.paddles[1] * unit, unit, PADDLE * unit);
      ctx.fillStyle = apple;
      ctx.fillRect(game.x * unit, game.y * unit, unit * 1.3, unit * 1.3);
    };
  },
};

function dot(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

// Draws every inset on the page while it is on screen. Returns a function that pauses or resumes them.
export function start(snakeModel) {
  const visible = new Set();
  const views = [...document.querySelectorAll('[data-inset]')].map((canvas) => ({
    canvas,
    draw: insets[canvas.dataset.inset](snakeModel),
  }));
  const watcher = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) visible[isIntersecting ? 'add' : 'delete'](target);
  });
  views.forEach(({ canvas }) => watcher.observe(canvas));

  let running = true;
  let seconds = 1.5; // a first image with something to see, even when paused
  let last = performance.now();
  function frame(now) {
    if (running) seconds += Math.min(now - last, 100) / 1000;
    last = now;
    for (const { canvas, draw } of views) {
      if (!visible.has(canvas)) continue;
      const width = Math.round(canvas.clientWidth * devicePixelRatio);
      const height = Math.round(canvas.clientHeight * devicePixelRatio);
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = ink;
      ctx.fillRect(0, 0, width, height);
      draw(ctx, width, height, seconds);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return (value) => (running = value);
}
