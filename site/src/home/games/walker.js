import walkerAI from '../../data/timelines/walker/person-human-2.json';
import { predict } from '../../demos/neurotrain.js';
import { STEP_MS, Walker } from '../../demos/walker/game.js';
import { createWalkerView } from '../../demos/walker/view.js';
import { REST } from '../scenes/parts.js';

export function walker(canvas) {
  const view = createWalkerView(canvas);
  if (!view) return null;
  let game, before, wait;
  const look = () => ({ x: [...game.x], y: [...game.y] });
  const restart = () => {
    game = new Walker({ body: 'person', legs: 'human', count: 2 });
    [before, wait] = [look(), 0];
    view.setWalker(game, 'person');
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      before = look();
      if (!game.done) game.step(predict(walkerAI.at(-1).model, game.observe()));
      else if (++wait > REST * 5) restart();
    },
    draw: (progress, elapsed) => view.draw({ before, game, progress, elapsed }),
  };
}
