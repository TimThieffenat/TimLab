import { createBot } from '../../demos/bullseye/bot.js';
import { COURSES, lay } from '../../demos/bullseye/courses.js';
import { Bullseye, STEP_MS } from '../../demos/bullseye/game.js';
import { createBullseyeView } from '../../demos/bullseye/view.js';
import { REST } from '../scenes/parts.js';

export function bullseye(canvas) {
  const view = createBullseyeView(canvas);
  if (!view) return null;
  const course = lay(COURSES.rooftops);
  view.setCourse(course, 'rooftops');
  let game, bot, wait;
  const restart = () => {
    [game, wait] = [new Bullseye(course), 0];
    bot = createBot(game, { calm: 7, quick: 0.07 });
    view.reset(game);
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      if (game.done) return ++wait > REST * 5 && restart();
      const input = bot();
      const hit = input.fire && game.shoot();
      if (hit) view.fire(hit);
      game.step(input);
    },
    draw: (progress, elapsed) => view.draw({ game, progress: game.done ? 1 : progress, elapsed, soft: true }),
  };
}
