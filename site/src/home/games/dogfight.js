import { blend } from '../../demos/dogfight/frame.js';
import { DECIDE, Dogfight, STEP } from '../../demos/dogfight/game.js';
import { brainOf, stages } from '../../demos/dogfight/networks.js';
import { createDogfightView } from '../../demos/dogfight/view.js';
import { predict } from '../../demos/neurotrain.js';

const REST = 40; // steps between the end of a duel and the next one

export function dogfight(canvas) {
  const view = createDogfightView(canvas);
  if (!view) return null;
  const brain = brainOf(stages.length - 1);
  let game, before, moves, wait, seed = 1;
  let next = new Dogfight(seed++);
  const restart = () => {
    [game, wait, moves] = [next, 0, []];
    before = game.planes;
    view.setGame(game);
  };
  restart();
  return {
    stepMs: STEP * 1000,
    step() {
      if (game.over) {
        if (++wait === 1) view.prepare((next = new Dogfight(seed++))); // its land is built while this duel ends
        return wait > REST && restart();
      }
      before = game.planes.map((plane) => plane.slice());
      if (game.steps % DECIDE === 0) moves = [0, 1].map((n) => predict(brain, game.observe(n)));
      game.step(moves);
      view.step();
    },
    draw: (progress, elapsed) => view.draw(before.map((plane, n) => blend(plane, game.planes[n], game.over ? 1 : progress)), 0, elapsed),
  };
}
