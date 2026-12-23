// The networks trained by workshop/train_mover.py, at several points of the training.
import timeline from '../../data/timelines/mover.json';

export { timeline };
const AROUND = ['ahead', 'ahead right', 'right', 'behind right', 'behind', 'behind left', 'left', 'ahead left'];
const INPUTS = [
  'Speed ahead', 'Speed right', 'Speed up', 'On the ground', 'Carries a block', 'Distance', 'Higher or lower', 'Target speed ahead', 'Target speed right',
  'Next one, ahead', 'Next one, right', 'Next platform', 'Its height',
  ...AROUND.flatMap((side) => [`Wall ${side}`, `Its height ${side}`, `Edge ${side}`]),
  'Block ahead', 'Block right', 'Block near', 'Block height', 'Block free',
];
const OUTPUTS = ['Push ahead', 'Push right', 'Jump', 'Hold'];

// On a narrow screen the full names would leave no room for the network: one short name for each group of inputs.
const GROUPS = { 1: 'Speed', 6: 'Target', 10: 'Next one', 24: 'Around', 39: 'Block' };
export const namesFor = (width) => width < 520
  ? { inputs: INPUTS.map((_, i) => GROUPS[i] ?? ''), outputs: ['Ahead', 'Side', 'Jump', 'Hold'] }
  : { inputs: INPUTS, outputs: OUTPUTS };
