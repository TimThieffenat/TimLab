import { play as guess, questions, read, trees, truth } from '../../demos/hoot/forest.js';
import { createHootView } from '../../demos/hoot/view.js';

// Hoot plays with four trees, against someone who thinks of one animal after another and never makes a mistake.
export function hoot(canvas) {
  const TREES = 4;
  const view = createHootView(canvas, trees, () => null);
  if (!view) return null;
  view.setCount(TREES);
  let game, step, animal = 0;
  const show = () => {
    const asked = game.asked.slice(0, step);
    view.show(read(TREES, game.known.map((answer, question) => (asked.includes(question) ? answer : undefined))), step);
  };
  const restart = () => {
    animal = (animal + 37) % 132;
    game = guess(TREES, questions.map((_, question) => truth(animal, question)));
    step = 0;
    show();
  };
  restart();
  step = 6; // the first picture already has fallen leaves
  show();
  return {
    stepMs: 1300,
    step() {
      if (++step > game.asked.length + 3) restart();
      else if (step <= game.asked.length) show();
    },
    draw(progress, elapsed) {
      const over = step >= game.asked.length;
      view.draw(elapsed, over ? 'happy' : progress < 0.6 ? 'think' : 'idle', over ? [0, 0] : [0.6, 0.12]);
    },
  };
}
