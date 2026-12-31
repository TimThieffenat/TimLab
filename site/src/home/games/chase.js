import { aim } from '../../demos/blocks/physics.js';
import { createBlocksView } from '../../demos/blocks/view.js';
import { Chase, STEP_MS } from '../../demos/chase/game.js';
import { brainOf, stages } from '../../demos/chase/networks.js';
import { drawing, placeOf, snapshot } from '../../demos/chase/players.js';
import rooms from '../../demos/chase/rooms.json';
import { predict } from '../../demos/neurotrain.js';
import { REST } from '../scenes/parts.js';

export function chase(canvas) {
  const view = createBlocksView(canvas);
  if (!view) return null;
  const brains = [0, 1].map((side) => brainOf(side, stages.length - 1, 0));
  const places = Object.values(rooms);
  let game, before, after, wait, round = 0;
  const restart = () => {
    const room = places[round++ % places.length];
    game = new Chase(room);
    [before, wait] = [after = snapshot(game), 0];
    view.setPlace(placeOf(room));
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      before = after;
      if (game.done) return ++wait > REST * 5 && restart();
      game.step(brains.map((brain, side) => {
        const { seen, dx, dz } = game.observe(side);
        return aim(predict(brain, seen), dx, dz);
      }));
      after = snapshot(game);
    },
    draw: (progress, elapsed) => view.draw({ ...drawing(before, after, progress), close: true, elapsed }),
  };
}
