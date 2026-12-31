import { botAction } from '../../demos/racer/bots.js';
import { Racer, STEP_MS } from '../../demos/racer/game.js';
import { createRacerView } from '../../demos/racer/view.js';
import { REST } from '../scenes/parts.js';

export function racer(canvas) {
  const view = createRacerView(canvas);
  if (!view) return null;
  let game, before, action, wait;
  const look = () => ({ x: game.x, y: game.y, heading: game.heading, wheel: game.wheel });
  const restart = () => {
    game = new Racer(Math.random, undefined, true);
    [before, action, wait] = [look(), 0, 0];
    view.setTrack(game.track);
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      if (game.done) {
        before = look();
        if (++wait > REST * 5) restart();
        return;
      }
      const was = look();
      action = botAction(game, 0.09);
      game.step(action);
      view.mark(game);
      // A car put back on the road does not slide there.
      before = Math.hypot(game.x - was.x, game.y - was.y) > 0.2 ? look() : was;
    },
    draw: (progress, elapsed) => view.draw({ before, game, action, rivals: [], progress, close: true, elapsed }),
  };
}
