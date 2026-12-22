// What can be chosen, and the names of what the AI sees and does, in the order of observe() and step() in game.js.
// The networks are in src/data/timelines/walker: person-human-2.json is a person with two human legs.
export const CHOICES = [
  { name: 'body', legend: 'Body', options: { person: 'Person', animal: 'Animal', ball: 'Ball' } },
  { name: 'legs', legend: 'Leg shape', options: { human: 'Human', bird: 'Bird', short: 'Short' } },
  { name: 'count', legend: 'Number of legs', options: { 2: '2', 4: '4', 6: '6' } },
];

const each = (count, names) => Array.from({ length: count }, (_, n) => names.map((name) => `${name} ${n + 1}`)).flat();

export const labels = (count) => ({
  inputs: ['Leaning', 'Tipping', 'Speed', 'Rising', 'Height', 'Weight', 'Beat', 'Beat, later', ...each(count, ['Hip', 'Knee', 'Ground'])],
  outputs: each(count, ['Hip', 'Knee']),
});
