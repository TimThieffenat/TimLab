import { STEP_MS } from '../../demos/maze/game.js';
import { Learner } from '../../demos/maze/learner.js';
import { mazesOf } from '../../demos/maze/mazes.js';
import { createMazeView } from '../../demos/maze/view.js';
import { REST } from '../scenes/parts.js';

export function maze(canvas) {
  const view = createMazeView(canvas);
  if (!view) return null;
  const learner = new Learner(mazesOf(8)[0]);
  let from = 0, move = -1, wait = 0;
  const restart = () => {
    learner.goTo(20); // the light is still on its way to the start
    view.setMaze(learner.maze);
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      from = learner.maze.square;
      if (!learner.maze.done) return void (move = learner.step());
      move = -1;
      if (++wait < REST) return;
      if (learner.game < 60) learner.next();
      else restart();
      from = wait = 0;
    },
    draw: (progress, elapsed) => view.draw({ maze: learner.maze, from, move, progress, elapsed, learner }),
  };
}
