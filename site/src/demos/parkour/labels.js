// What can be chosen, and the names of what the AI sees and does, in the order of look() and aim() in blocks/physics.js.
export const TRACKS = { line: 'Straight', slalom: 'Slalom', stairs: 'Stairs', spiral: 'Spiral', random: 'Random' };

const AROUND = ['ahead', 'ahead right', 'right', 'behind right', 'behind', 'behind left', 'left', 'ahead left'];

export const labels = {
  inputs: [
    'Speed ahead', 'Speed aside', 'Rising', 'On the ground', 'Carrying', 'Target distance', 'Target height', 'Target speed', 'Target speed aside',
    'Next ahead', 'Next aside', 'Landing', 'Step up', ...AROUND.flatMap((way) => [`Wall ${way}`, `Its height ${way}`, `Edge ${way}`]),
    'Loose block ahead', 'Loose block aside', 'Loose block distance', 'Loose block height', 'Loose block',
  ],
  outputs: ['Push', 'Push aside', 'Jump', 'Hold'],
};
