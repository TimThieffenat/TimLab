// Everything in 3D on the pages outside the games: the scenes (scenes/) and the small games of the home page (games.js).
// They are drawn by the engine of the website, demos/scene.js.
import { createStage, watchVisible } from '../demos/scene.js';
import { games } from './games.js';
import * as axis from './scenes/axis.js';
import * as beacons from './scenes/beacons.js';
import * as boosting from './scenes/boosting.js';
import * as convolution from './scenes/convolution.js';
import * as density from './scenes/density.js';
import * as descent from './scenes/descent.js';
import * as dropout from './scenes/dropout.js';
import * as ear from './scenes/ear.js';
import * as forest from './scenes/forest.js';
import * as glasses from './scenes/glasses.js';
import * as landscape from './scenes/landscape.js';
import * as learning from './scenes/learning.js';
import * as means from './scenes/means.js';
import * as memory from './scenes/memory.js';
import * as neighbors from './scenes/neighbors.js';
import * as normalization from './scenes/normalization.js';
import * as pixels from './scenes/pixels.js';
import * as steps from './scenes/steps.js';
import * as tree from './scenes/tree.js';
import * as tubes from './scenes/tubes.js';
import * as tuner from './scenes/tuner.js';

// Each file exports the size and the light of its stage, `still` (the second shown first, even when paused) and
// create(stage), which returns update(seconds, elapsed).
const bass = { ...tuner, create: (stage) => tuner.create(stage, 4) };
const scenes = {
  axis, bass, beacons, boosting, convolution, density, descent, dropout, ear, forest, glasses,
  landscape, learning, means, memory, neighbors, normalization, pixels, steps, tree, tubes, tuner,
};

// Both return a function that draws the next image, `elapsed` ms after the last one. Null without 3D support.
function openScene(canvas) {
  const { size, light, still, create } = scenes[canvas.dataset.scene];
  const stage = createStage(size, 1024, light);
  if (!stage) return null;
  const update = create(stage);
  let seconds = still;
  update(still, still);
  return (elapsed) => {
    if (elapsed) update((seconds += elapsed / 1000), elapsed / 1000);
    stage.render(canvas);
  };
}

function openGame(canvas) {
  const game = games[canvas.dataset.game](canvas);
  if (!game) return null;
  let waiting = 0; // time not yet played
  return (elapsed) => {
    for (waiting += elapsed; waiting >= game.stepMs; waiting -= game.stepMs) game.step();
    game.draw(waiting / game.stepMs, elapsed);
  };
}

export function start(moving) {
  const views = [];
  for (const canvas of document.querySelectorAll('[data-scene], [data-game]')) {
    const draw = (canvas.dataset.scene ? openScene : openGame)(canvas);
    if (draw) views.push({ canvas, draw });
    else canvas.hidden = true; // the text says it all
  }
  const visible = watchVisible(views.map(({ canvas }) => canvas));

  let last = performance.now();
  function frame(now) {
    const elapsed = moving ? Math.min(now - last, 100) : 0;
    last = now;
    for (const { canvas, draw } of views) if (visible.has(canvas)) draw(elapsed);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return (value) => (moving = value);
}
