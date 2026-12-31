import { Rocket, STEP_MS } from '../../demos/rocket/game.js';
import { createRocketView } from '../../demos/rocket/view.js';
import { REST } from '../scenes/parts.js';

// Nobody speaks here: the rocket is told where the way is free.
export function rocket(canvas) {
  const view = createRocketView(canvas);
  if (!view) return null;
  let game, before, wait;
  const restart = () => {
    game = new Rocket();
    [before, wait] = [{ x: 0, height: 0 }, 0];
    view.reset();
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      before = { x: game.x, height: game.height };
      if (game.done) return ++wait > REST * 8 && restart();
      if (!game.launched && ++wait > REST * 4) [game.launched, wait] = [true, 0];
      const word = game.x === game.lane && game.advice;
      if (word) game.say(word);
      game.step();
    },
    draw: (progress, elapsed) => view.draw({ before, game, progress, elapsed }),
  };
}
