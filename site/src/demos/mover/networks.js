// Two networks: the legs, trained by workshop/train_mover_far.py, and the head, at several points of its training by
// workshop/train_solver.py. This is the version that plays first; the others are in src/data/timelines/mover/, one per file.
import data from '../../data/timelines/mover.json';

export const { version, legs, timeline } = data;
// plan: a plan came with each room, there was no head. alone: the first head. The last ones started from Parkour, each with
// legs of another size.
export const VERSIONS = { plan: 'Given a plan', alone: 'Finds its plan', parkour: 'From Parkour' };
export const SIZES = ['64', '128', '32x32', '64x64'];
const AROUND = ['ahead', 'ahead right', 'right', 'behind right', 'behind', 'behind left', 'left', 'ahead left'];
// The 16 directions of landings().
const FINE = Array.from({ length: 16 }, (_, n) => (n % 8 ? `${Math.round((n < 8 ? n : 16 - n) * 22.5)}° ${n < 8 ? 'right' : 'left'}` : n ? 'behind' : 'ahead'));
const INPUTS = [
  'Speed ahead', 'Speed right', 'Speed up', 'On the ground', 'Carries a block', 'Distance', 'Higher or lower', 'Target speed ahead', 'Target speed right',
  'Next one, ahead', 'Next one, right', 'Next platform', 'Its height',
  ...AROUND.flatMap((side) => [`Wall ${side}`, `Its height ${side}`, `Edge ${side}`]),
  'Block ahead', 'Block right', 'Block near', 'Block height', 'Block free', 'Held ahead', 'Held right', 'Held low', 'Puts it down',
  ...FINE.flatMap((side) => [`Landing ${side}`, `Step up ${side}`]),
];
const OUTPUTS = ['Push ahead', 'Push right', 'Jump', 'Hold', 'Block ahead', 'Block right', 'Block up'];

// On a narrow screen, shorter names for the outputs leave some room for the network. Every input keeps its name.
// The first version had neither the hands nor the landings.
export const namesFor = (width, first = false) => {
  const outputs = width < 520 ? ['Ahead', 'Side', 'Jump', 'Hold', 'Block ahead', 'Block side', 'Block up'] : OUTPUTS;
  return first
    ? { inputs: INPUTS.slice(0, 42), families: [5, 4, 4, 24, 5], outputs: outputs.slice(0, 4) }
    : { inputs: INPUTS, families: [5, 4, 4, 24, 5, 4, 32], outputs };
};

// The head: what it knows of one choice, in the order of weigh().
export const choice = {
  inputs: [
    'Take it', 'Climb on it', 'Put it down', 'Go there', 'With the green block', 'Hands empty', 'Holds the green block',
    'Distance', 'Highest jump', 'Height',
    ...['button', 'green block'].flatMap((goal) => [`From there to the ${goal}`, `Highest jump to the ${goal}`, `Hole to the ${goal}`, `Height of the ${goal}`, `At the ${goal}`]),
    'Jump, me to button', 'Jump, me to block', 'Jump, block to button', 'A gray block here', 'Just failed',
    'Wall on the way', 'Wall to the button', 'Wall to the block',
  ],
  outputs: ['Mark'],
};
