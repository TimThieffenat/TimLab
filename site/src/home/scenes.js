// Everything in 3D on the pages outside the games: the scenes (scenes/) and the small games of the home page (games/).
// They are drawn by the engine of the website, demos/scene.js.
import { createStage, inSlices, watchVisible } from '../demos/scene.js';

// A page only loads the files of its own scenes: together, they weigh more than three megabytes.
// Each file exports the size and the light of its stage, `still` (the second shown first, even when paused) and
// create(stage), which returns update(seconds, elapsed). A scene that is long to build also exports prepare(), a generator
// that does the heavy work beforehand, in steps of a few milliseconds.
const several = (load, names) => Object.fromEntries(names.map((name) => [name, () => load().then((file) => file[name])]));
const scenes = {
  attention: () => import('./scenes/attention.js'),
  axis: () => import('./scenes/axis.js'),
  beacons: () => import('./scenes/beacons.js'),
  birds: () => import('./scenes/birds.js'),
  boosting: () => import('./scenes/boosting.js'),
  cards: () => import('./scenes/cards.js'),
  convolution: () => import('./scenes/convolution.js'),
  density: () => import('./scenes/density.js'),
  dropout: () => import('./scenes/dropout.js'),
  ear: () => import('./scenes/ear.js'),
  forest: () => import('./scenes/forest.js'),
  glasses: () => import('./scenes/glasses.js'),
  landscape: () => import('./scenes/landscape.js'),
  learning: () => import('./scenes/learning.js'),
  means: () => import('./scenes/means.js'),
  memory: () => import('./scenes/memory.js'),
  neighbors: () => import('./scenes/neighbors.js'),
  normalization: () => import('./scenes/normalization.js'),
  pixels: () => import('./scenes/pixels.js'),
  steps: () => import('./scenes/steps.js'),
  tree: () => import('./scenes/tree.js'),
  tubes: () => import('./scenes/tubes.js'),
  // Several in one file: the two necks, and the drawings under each game.
  ...several(() => import('./scenes/riff.js'), ['bass', 'guitar']),
  ...several(() => import('./scenes/story/chase.js'), ['door', 'pursuit', 'seesaw', 'shield', 'step']),
  ...several(() => import('./scenes/story/chess.js'), ['ahead', 'alone', 'looks', 'readings']),
  ...several(() => import('./scenes/story/digits.js'), ['centered', 'filters', 'misreads']),
  ...several(() => import('./scenes/story/evolution.js'), ['evolution', 'strategy']),
  ...several(() => import('./scenes/story/flappy.js'), ['gates', 'gaze']),
  ...several(() => import('./scenes/story/maze.js'), ['backward', 'elsewhere', 'night', 'numbers']),
  ...several(() => import('./scenes/story/parkour.js'), ['edges', 'holes', 'ice']),
  ...several(() => import('./scenes/story/pong.js'), ['angles', 'selfplay']),
  ...several(() => import('./scenes/story/mover.js'), ['across', 'helped']),
  ...several(() => import('./scenes/story/hoot.js'), ['falling', 'open', 'quorum']),
  ...several(() => import('./scenes/story/rocket.js'), ['hearing', 'spoken']),
  ...several(() => import('./scenes/story/racer.js'), ['drawn', 'rays', 'rivals']),
  ...several(() => import('./scenes/story/snake.js'), ['reach', 'sight', 'trapped', 'values']),
  ...several(() => import('./scenes/story/walker.js'), ['feels', 'rods']),
};

// The small games play by themselves, with the rules and the views of demos/, most of them with their trained AIs. games/pong.js
// exports pong(canvas), which returns { stepMs, step(), draw(progress, elapsed) }, or null without 3D support.
const games = import.meta.glob('./games/*.js');

// Both return a function that draws the next image, `elapsed` ms after the last one. Null without 3D support.
function openScene(canvas, { size, light, still, create }) {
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

function openGame(canvas, file) {
  const game = file[canvas.dataset.game](canvas);
  if (!game) return null;
  let waiting = 0; // time not yet played
  return (elapsed) => {
    for (waiting += elapsed; waiting >= game.stepMs; waiting -= game.stepMs) game.step();
    game.draw(waiting / game.stepMs, elapsed);
  };
}

export function start(moving) {
  const views = [];
  const canvases = [...document.querySelectorAll('[data-scene], [data-game]')];
  const visible = watchVisible(canvases);
  const near = watchVisible(canvases, '100%');
  // A game that is several times on the page plays once: the other canvases, its copies, show the same picture.
  const copies = new Map();
  const waiting = canvases.filter((canvas) => {
    const first = canvas.dataset.game && canvases.find(({ dataset }) => dataset.game === canvas.dataset.game);
    if (!first || first === canvas) return copies.set(canvas, []);
    copies.get(first).push(canvas);
  });
  const shown = (canvas, some) => some.has(canvas) || copies.get(canvas).some((copy) => some.has(copy));
  // The files of this page start loading now, all at once: asked for one by one, each scene would come a moment late.
  const files = new Map(waiting.map((canvas) => [canvas, canvas.dataset.scene ? scenes[canvas.dataset.scene]() : games[`./games/${canvas.dataset.game}.js`]()]));
  for (const file of files.values()) file.catch(() => {}); // build() says what is missing

  // Builds the scenes one at a time, those on screen first, then those that a short scroll would show. The others wait: all
  // of them at once would keep the page from answering for seconds.
  async function build() {
    const next = [visible, near].map((some) => waiting.findIndex((canvas) => shown(canvas, some))).find((n) => n >= 0);
    if (next === undefined) return void (waiting.length && setTimeout(build, 30));
    const [canvas] = waiting.splice(next, 1);
    let draw = null;
    try {
      const file = await files.get(canvas);
      if (canvas.dataset.scene) await inSlices(file.prepare?.() ?? []);
      draw = canvas.dataset.scene ? openScene(canvas, file) : openGame(canvas, file);
    } catch (error) {
      console.error(error); // a file that did not arrive must not stop the scenes after it
    }
    if (draw) views.push({ canvas, draw });
    else for (const one of [canvas, ...copies.get(canvas)]) one.hidden = true; // the text says it all
    setTimeout(build, 30);
  }
  build();

  let last = performance.now();
  function frame(now) {
    const elapsed = moving ? Math.min(now - last, 100) : 0;
    last = now;
    for (const { canvas, draw } of views) {
      if (!shown(canvas, visible)) continue;
      draw(elapsed);
      for (const copy of copies.get(canvas)) {
        if (!visible.has(copy) || !canvas.width) continue;
        if (copy.width !== canvas.width || copy.height !== canvas.height) Object.assign(copy, { width: canvas.width, height: canvas.height });
        const ctx = copy.getContext('2d');
        ctx.clearRect(0, 0, copy.width, copy.height);
        ctx.drawImage(canvas, 0, 0);
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return (value) => (moving = value);
}
