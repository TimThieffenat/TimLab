// The two networks of Bullseye at work, drawn by mind.js: the targets that the CNN finds, then the six things the GRU decides.
//   const brain = createBrain(canvas, (text) => ...);      the text explains what is pointed at
//   brain.show(thought, model);                             what createDriver(model).drive(game) returned, at each decision
//   brain.draw();                                           brain.forget() for a new run
import { createMind } from '../mind.js';
import { COLUMNS, ROWS } from './camera.js';
import { ACTIONS, INPUTS } from './driver.js';

// A circle around each target, wider when it is closer: red or green, as the CNN sees it.
function mark({ found }, eye, ctx, [sun, , night, , , , , , red]) {
  const half = eye.w / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(eye.x, eye.y, eye.w, eye.h);
  ctx.clip();
  for (const target of found) {
    for (const [wide, shade] of [[5, night], [2, target.red ? red : sun]]) {
      ctx.beginPath();
      ctx.arc(eye.x + half * (1 + target.right), eye.y + eye.h / 2 - half * target.up, half * (0.06 + 0.2 * target.close), 0, 2 * Math.PI);
      ctx.lineWidth = wide;
      ctx.strokeStyle = shade;
      ctx.globalAlpha = target.sure;
      ctx.stroke();
    }
  }
  ctx.restore();
}

const WAYS = [['backward', 'forward'], ['to the left', 'to the right'], ['to the left', 'to the right'], ['down', 'up']];
function say(n, value) {
  if (n >= WAYS.length) return [value > 0 ? 'yes' : 'no', value > 0];
  const on = Math.abs(value) > 0.1;
  return [on ? WAYS[n][Number(value > 0)] : 'no', on];
}

export const createBrain = (canvas, explain) => createMind(canvas, explain, {
  camera: [COLUMNS, ROWS, 3],
  layers: [
    { at: 1, across: 6, many: 12, title: 'CNN, first layer: 12 filters' },
    { at: 3, across: 8, many: 24, title: 'CNN, second layer: 24 filters' },
    { at: -1, across: 4, many: 7, title: 'CNN, its answer in 84 squares', names: ['Red', 'Green', 'Side', 'Height', 'Closeness', 'Obstacle', 'Useful jump'] },
  ],
  mark, say, actions: ACTIONS,
  inputs: INPUTS.map((name) => [name.replace('Way', 'Obstacle').replace('Jump', 'Useful jump').replace(/\d+$/, '{n}'), Number(name.match(/\d+$/)?.[0])]),
  spaces: [12, 18, 22, 26, 30],
  signed: [19, 20, 23, 24, 27, 28, 30, 31, 34], // places, speeds and the gaze
});
