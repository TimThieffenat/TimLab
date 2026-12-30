// Everything in 3D on the pages outside the games: the scenes (scenes/) and the small games of the home page (games.js).
// They are drawn by the engine of the website, demos/scene.js.
import { createStage, watchVisible } from '../demos/scene.js';
import { games } from './games.js';
import * as axis from './scenes/axis.js';
import * as beacons from './scenes/beacons.js';
import * as birds from './scenes/birds.js';
import * as boosting from './scenes/boosting.js';
import * as cards from './scenes/cards.js';
import * as convolution from './scenes/convolution.js';
import * as density from './scenes/density.js';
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
import { bass, guitar } from './scenes/riff.js';
import * as steps from './scenes/steps.js';
import { door, pursuit, seesaw, shield, step } from './scenes/story/chase.js';
import { centered, filters, misreads } from './scenes/story/digits.js';
import { evolution, strategy } from './scenes/story/evolution.js';
import { gates, gaze } from './scenes/story/flappy.js';
import { backward, elsewhere, night, numbers } from './scenes/story/maze.js';
import { edges, holes, ice } from './scenes/story/parkour.js';
import { angles, selfplay } from './scenes/story/pong.js';
import { across, helped } from './scenes/story/mover.js';
import { falling, open, quorum } from './scenes/story/hoot.js';
import { hearing, spoken } from './scenes/story/rocket.js';
import { drawn, rays, rivals } from './scenes/story/racer.js';
import { reach, sight, trapped, values } from './scenes/story/snake.js';
import { feels, rods } from './scenes/story/walker.js';
import * as tree from './scenes/tree.js';
import * as tubes from './scenes/tubes.js';

// Each file exports the size and the light of its stage, `still` (the second shown first, even when paused) and
// create(stage), which returns update(seconds, elapsed). A scene that is long to build also exports prepare(), a generator
// that does the heavy work beforehand, in steps of a few milliseconds.
const scenes = {
  axis, bass, beacons, birds, boosting, cards, convolution, density, dropout, ear, forest, glasses, guitar,
  landscape, learning, means, memory, neighbors, normalization, pixels, steps, tree, tubes,
  across, angles, backward, centered, door, drawn, edges, elsewhere, evolution, falling, feels, filters, gates, gaze, hearing, helped, holes, ice, misreads, night, numbers, open, pursuit, quorum, rays, reach, rivals, rods, seesaw, selfplay, shield, sight, spoken, step, strategy, trapped, values, // under the games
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

// The page answers between the steps.
async function prepare({ dataset }) {
  let since = performance.now();
  for (const waiting of scenes[dataset.scene]?.prepare?.() ?? []) {
    await waiting; // a file to load
    if (performance.now() - since < 10) continue;
    await new Promise((resolve) => setTimeout(resolve));
    since = performance.now();
  }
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
  const waiting = [...document.querySelectorAll('[data-scene], [data-game]')];
  const visible = watchVisible(waiting);

  // Builds the scenes one at a time, those on screen first, so that the page answers in between.
  async function build() {
    const next = waiting.findIndex((canvas) => visible.has(canvas));
    const [canvas] = waiting.splice(Math.max(0, next), 1);
    if (!canvas) return;
    await prepare(canvas);
    const draw = (canvas.dataset.scene ? openScene : openGame)(canvas);
    if (draw) views.push({ canvas, draw });
    else canvas.hidden = true; // the text says it all
    setTimeout(build, 30);
  }
  build();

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
