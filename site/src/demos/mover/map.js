// The room seen from above, as the head marks it: each place it could go to, or put its block on, is as bright as its mark.
import { GO, PUT } from './game.js';

export function drawMap(canvas, game, { errands, marks }) {
  const css = getComputedStyle(document.documentElement);
  const [bright, gray, white] = ['--sun', '--steel', '--apple'].map((name) => css.getPropertyValue(name).trim());
  const side = Math.round(canvas.clientWidth * devicePixelRatio);
  if (!side) return;
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d');
  const [wide, deep] = game.size;
  const [sx, sz] = [side / (2 * wide), side / (2 * deep)];
  const square = (x, z, half) => [(x + wide - half) * sx, (z + deep - half) * sz, 2 * half * sx, 2 * half * sz];
  ctx.fillStyle = gray;
  ctx.globalAlpha = 0.18;
  for (const [x0, , z0, x1, height, z1] of game.blocks) {
    ctx.globalAlpha = 0.1 + 0.08 * height;
    ctx.fillRect((x0 + wide) * sx, (z0 + deep) * sz, (x1 - x0) * sx, (z1 - z0) * sz);
  }
  const kind = game.held >= 0 ? PUT : GO;
  const [low, top] = [Math.min(...marks), Math.max(...marks)];
  const light = (mark) => ((mark - low) / (top - low || 1)) ** 3; // only the best places stand out
  const half = kind === PUT ? wide / 20 : wide / 10;
  ctx.fillStyle = bright;
  errands.forEach(([what, , x, , z], n) => {
    if (what !== kind) return;
    ctx.globalAlpha = 0.9 * light(marks[n]);
    ctx.fillRect(...square(x, z, half * 0.92));
  });
  ctx.globalAlpha = 1;
  ctx.lineWidth = Math.max(1, side / 110);
  game.world.falling.forEach((_, block) => {
    const [x, , z] = game.where(block);
    ctx.strokeStyle = block ? gray : bright;
    ctx.strokeRect(...square(x, z, 0.4));
  });
  ctx.fillStyle = white;
  ctx.beginPath();
  ctx.arc((game.slider[0] + wide) * sx, (game.slider[2] + deep) * sz, 0.3 * sx, 0, 2 * Math.PI);
  ctx.fill();
  const [, , x, , z] = game.errand;
  ctx.strokeStyle = white;
  ctx.strokeRect(...square(x, z, 0.55));
}
