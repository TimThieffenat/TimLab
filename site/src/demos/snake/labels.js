// Names of what the AI sees and does, in the order of observe() and step() in game.js.
export const labels = {
  inputs: [
    'Danger ahead', 'Danger right', 'Danger left',
    'Apple path ahead', 'Apple path right', 'Apple path left', // 1 for the shortest, 0 if there is none or if it locks the snake in
    'Way out ahead', 'Way out right', 'Way out left',
    'Room ahead', 'Room right', 'Room left', // share of the free cells within reach
    'Apple ahead', 'Apple right', 'Apple behind', 'Apple left',
    'Length', 'Hunger',
  ],
  outputs: ['Straight on', 'Turn right', 'Turn left'],
};
