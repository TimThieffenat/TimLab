// The small drawings inside the titles: Snake, played by the real AI.
import { bestAction } from '../demos/neurotrain.js';
import { SIZE as GRID, Snake } from '../demos/snake/game.js';

const css = getComputedStyle(document.documentElement);
const [ink, sun, apple] = ['--ink', '--sun', '--apple'].map((name) => css.getPropertyValue(name).trim());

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
