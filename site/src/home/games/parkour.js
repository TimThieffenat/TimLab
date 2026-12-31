import parkourAI from '../../data/timelines/parkour.json';
import { STEP_MS } from '../../demos/blocks/physics.js';
import { createBlocksView } from '../../demos/blocks/view.js';
import { predict } from '../../demos/neurotrain.js';
import { blocks, COURSES, Runner } from '../../demos/parkour/game.js';
import { mix, REST } from '../scenes/parts.js';

export function parkour(canvas) {
  const view = createBlocksView(canvas);
  if (!view) return null;
  let game, before, wait;
  const restart = () => {
    game = new Runner(COURSES.slalom);
    [before, wait] = [[...game.slider], 0];
    view.setPlace({ blocks: blocks(game.course) });
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      before = [...game.slider];
      if (game.done) return ++wait > REST * 3 && restart();
      game.step(predict(parkourAI.at(-1).model, game.observe()));
    },
    draw(progress, elapsed) {
      const [x, y, z, vx, , vz] = game.slider.map((value, i) => mix(before[i], value, progress));
      view.draw({ players: [{ kind: 'runner', at: [x, y, z], way: [vx, vz] }], goal: game.course[game.target]?.slice(0, 3), elapsed });
    },
  };
}
