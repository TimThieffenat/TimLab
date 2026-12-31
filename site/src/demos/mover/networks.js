// The network, at several points of its training by workshop/train_mover_one.py.
import timeline from '../../data/timelines/mover.json' with { type: 'json' };

export { timeline };
const AROUND = ['ahead', 'ahead right', 'right', 'behind right', 'behind', 'behind left', 'left', 'ahead left'];
// The 16 directions of landings().
const FINE = Array.from({ length: 16 }, (_, n) => (n % 8 ? `${Math.round((n < 8 ? n : 16 - n) * 22.5)}° ${n < 8 ? 'right' : 'left'}` : n ? 'behind' : 'ahead'));
// Helps here: how much lower the highest jump would be, to the green block or to the button, with the gray block put down here.
const INPUTS = [
  'Speed ahead', 'Speed right', 'Speed up', 'On the ground', 'Carries a block', 'Distance', 'Higher or lower', 'Target speed ahead', 'Target speed right',
  'Next one, ahead', 'Next one, right', 'Next platform', 'Its height',
  ...AROUND.flatMap((side) => [`Wall ${side}`, `Its height ${side}`, `Edge ${side}`]),
  'Block ahead', 'Block right', 'Block near', 'Block height', 'Block free', 'Held ahead', 'Held right', 'Held low', 'Holds the green block',
  ...FINE.flatMap((side) => [`Landing ${side}`, `Step up ${side}`]),
  'Button ahead', 'Button right', 'Button height', 'Gray block ahead', 'Gray block right', 'Gray block height',
  'Highest jump', 'Jump, block to button', 'Helps here: block', 'Helps here: button', 'Wall on the way',
];
const OUTPUTS = ['Push ahead', 'Push right', 'Jump', 'Hold', 'Block ahead', 'Block right', 'Block up'];

// On a narrow screen, shorter names for the outputs leave some room for the network. Every input keeps its name.
export const namesFor = (width) => ({
  inputs: INPUTS,
  families: [5, 4, 4, 24, 5, 4, 32, 3, 3, 5],
  outputs: width < 520 ? ['Ahead', 'Side', 'Jump', 'Hold', 'Block ahead', 'Block side', 'Block up'] : OUTPUTS,
});
