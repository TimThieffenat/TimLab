import { Flock, STEP_MS } from '../../demos/flappy/game.js';
import { brainOf, likeness, timeline as flocks } from '../../demos/flappy/networks.js';
import { createFlappyView } from '../../demos/flappy/view.js';
import { bestAction } from '../../demos/neurotrain.js';
import { REST } from '../scenes/parts.js';

export function flappy(canvas) {
  const birds = flocks.at(-2); // good, but many still fall on the way
  const view = createFlappyView(canvas, birds.genomes.length);
  if (!view) return null;
  const brains = birds.genomes.map((_, bird) => brainOf(birds, bird));
  let flock, before, wait;
  const look = () => ({ x: flock.x, y: [...flock.y], speed: [...flock.speed] });
  const restart = () => {
    flock = new Flock(brains.length);
    [before, wait] = [look(), 0];
    view.setFlock(likeness(birds));
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      before = look();
      if (!flock.done) flock.step(brains.map((brain, bird) => flock.alive[bird] && bestAction(brain, flock.observe(bird))));
      else if (++wait > REST * 5) restart();
    },
    draw: (progress, elapsed) => view.draw({ before, flock, progress, elapsed }),
  };
}
