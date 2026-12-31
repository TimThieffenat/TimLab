import { t } from '../../translate.js';

// What can be chosen, and the names of what the AI sees and does, in the order of observe() and step() in game.js.
// The networks are in src/data/timelines/walker: person-human-2.json is a person with two human legs.
// The same network runs the three modes, and each file has its results in all of them.
export const MODES = { endless: 'Endless', '100m': '100 meters', '500m': '500 meters' };
export const RACES = { '100m': 100, '500m': 500 }; // meters
export const CHOICES = [
  { name: 'body', legend: 'Body', options: { person: 'Person', animal: 'Animal', ball: 'Cube', worm: 'Worm' } },
  { name: 'legs', legend: 'Leg shape', options: { human: 'Human', bird: 'Bird', short: 'Short', spider: 'Spider' } },
  { name: 'count', legend: 'Number of legs', options: { 2: '2', 4: '4', 6: '6', 8: '8' } },
];

export const fileOf = ({ body, legs, count }) => `../../data/timelines/walker/${body}-${legs}-${count}.json`;
// What a network does in a mode: { distance, speed } without end, { distance, time } in a race.
export const resultOf = (stage, mode) => (RACES[mode] ? stage[mode] : stage);

const each = (count, names) => Array.from({ length: count }, (_, n) => names.map((name) => `${t(name)} ${n + 1}`)).flat();

export const labels = (count) => ({
  inputs: ['Leaning', 'Tipping', 'Speed', 'Rising', 'Height', 'Beat', 'Beat, later', ...each(count, ['Hip', 'Knee', 'Ground'])],
  outputs: each(count, ['Hip', 'Knee']),
});
