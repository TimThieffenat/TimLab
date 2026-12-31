import snakeAI from '../../data/snake/00200.json';
import { bestAction } from '../../demos/neurotrain.js';
import { color } from '../../demos/scene.js';
import { Snake } from '../../demos/snake/game.js';
import { createSnakeView } from '../../demos/snake/view.js';
import { REST } from '../scenes/parts.js';

export function snake(canvas) {
  const view = createSnakeView(canvas, color('--sun'));
  if (!view) return null;
  let game, tail, food, wait;
  const restart = () => {
    game = new Snake();
    [tail, food, wait] = [game.body.at(-1), game.food, 0];
  };
  restart();
  return {
    stepMs: 110,
    step() {
      if (game.done) return ++wait > REST && restart();
      const last = game.body.at(-1);
      const { length } = game.body;
      const before = game.food;
      game.step(bestAction(snakeAI.model, game.observe()));
      if (game.done && game.food) return; // it died without moving
      food = before;
      tail = game.body.length > length ? null : last;
    },
    draw: (progress) => view({ game, tail, food, progress: game.done ? 1 : progress }),
  };
}
