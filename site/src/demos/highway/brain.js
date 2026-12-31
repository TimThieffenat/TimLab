// The two networks of Highway at work, drawn by mind.js: the vehicles that the CNN finds, then the seven things the GRU decides.
//   const brain = createBrain(canvas, (text) => ...);      the text explains what is pointed at
//   brain.show(thought, model);                             what createDriver().drive() returned, at each step
//   brain.draw();
import { createMind } from '../mind.js';
import { COLUMNS, ROWS } from './camera.js';
import { ACROSS } from './driver.js';
import { LANES } from './game.js';

const SENSES = ['Place across the road', 'Speed sideways', 'Speed', 'Height', 'Speed upward', 'Energy left', 'Ready to jump', 'Beside, on the left', 'Beside, on the right'];
export const INPUTS = [...Array.from({ length: LANES }, (_, n) => ['Lane {n}: how close', n + 1]), ...Array.from({ length: LANES }, (_, n) => ['Lane {n}: a truck?', n + 1]), ...SENSES.map((name) => [name])];
export const ACTIONS = ['Steer', 'Gas or brake', 'Jump', 'Thrusters below', 'Thrusters behind', 'Thrusters on the sides', 'Thrusters in front'];

// The cells where the CNN has found a piece of a vehicle.
function mark({ found }, eye, ctx, [sun, , , , ember]) {
  const cell = eye.w / ACROSS;
  for (const { row, column, truck, sure } of found) {
    ctx.strokeStyle = truck > 0.5 ? ember : sun;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = sure;
    ctx.strokeRect(eye.x + column * cell + 1.5, eye.y + row * cell + 1.5, cell - 3, cell - 3);
    ctx.globalAlpha = 1;
  }
}

function say(n, value) {
  if (n === 0) return [value < -0.15 ? 'to the left' : value > 0.15 ? 'to the right' : 'straight on', true];
  if (n === 1) return [value < 0 ? 'brakes' : 'accelerates', true];
  if (n === 2) return [value > 0 ? 'yes' : 'no', value > 0];
  const on = n === 5 ? Math.abs(value) > 0.15 : value > 0;
  return [!on ? 'off' : n !== 5 ? 'on' : value < 0 ? 'to the left' : 'to the right', on];
}

export const createBrain = (canvas, explain) => createMind(canvas, explain, {
  camera: [COLUMNS, ROWS],
  layers: [
    { at: 1, across: 4, many: 8, title: 'CNN, first layer: 8 filters' },
    { at: 3, across: 8, many: 32, title: 'CNN, second layer: 32 filters' },
  ],
  mark, say, inputs: INPUTS, spaces: [4, 8], signed: [8, 9, 12], actions: ACTIONS,
});
