// What the training view needs to know about each game. To add one, publish its timeline and describe it here.
import { SIZE, Snake } from '../snake/game.js';

export const games = {
  snake: {
    unit: 'apples on average',
    stepMs: 110,
    labels: {
      inputs: [
        'Danger ahead', 'Danger right', 'Danger left',
        'Heading up', 'Heading right', 'Heading down', 'Heading left',
        'Apple left', 'Apple right', 'Apple above', 'Apple below',
      ],
      outputs: ['Straight on', 'Turn right', 'Turn left'],
    },
    create: () => new Snake(),
    draw(ctx, width, game, color) {
      const cell = width / SIZE;
      const center = (n) => (n + 0.5) * cell;
      if (game.food) {
        ctx.fillStyle = color('--apple');
        ctx.beginPath();
        ctx.arc(center(game.food[0]), center(game.food[1]), cell * 0.36, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.strokeStyle = color('--sun');
      ctx.lineWidth = cell * 0.72;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const [x, y] of game.body) ctx.lineTo(center(x), center(y));
      ctx.stroke();
    },
  },
};
