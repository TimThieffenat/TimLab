import { USED } from './game.js';

// What can be chosen, and the names of what the AI sees and does, in the order of look() and aim() in blocks/physics.js.
export const TRACKS = { line: 'Straight', slalom: 'Slalom', stairs: 'Stairs', spiral: 'Spiral', random: 'Random' };

// How many platforms from one checkpoint to the next. No course has more than 20: only the finish is left.
export const CHECKPOINTS = { 1: 'Every platform', 2: 'Every 2', 3: 'Every 3', 5: 'Every 5', 20: 'Only the finish' };

const AROUND = ['ahead', 'ahead right', 'right', 'behind right', 'behind', 'behind left', 'left', 'ahead left'];
// Where it could land, in 16 directions: 23° right, 45° right...
const FINE = Array.from({ length: 16 }, (_, n) => (n % 8 ? `${Math.round((n < 8 ? n : 16 - n) * 22.5)}° ${n < 8 ? 'right' : 'left'}` : n ? 'behind' : 'ahead'));

// For the three games of blocks.
export const labels = {
  inputs: [
    'Speed ahead', 'Speed aside', 'Rising', 'On the ground', 'Carrying', 'Target distance', 'Target height', 'Target speed', 'Target speed aside',
    'Next ahead', 'Next aside', 'Landing', 'Step up', ...AROUND.flatMap((way) => [`Wall ${way}`, `Its height ${way}`, `Edge ${way}`]),
    'Loose block ahead', 'Loose block aside', 'Loose block distance', 'Loose block height', 'Loose block',
    ...FINE.flatMap((way) => [`Landing ${way}`, `Step up ${way}`]),
  ],
  outputs: ['Push', 'Push aside', 'Jump', 'Hold'],
};

// For the network of Parkour. Families: itself, its target, the next platform, what is around, where it could land.
export const mine = { inputs: USED.map((n) => labels.inputs[n]), outputs: labels.outputs.slice(0, 3), families: [4, 2, 4, 24, 32] };
