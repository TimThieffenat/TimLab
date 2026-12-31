// The game changed on the way: its rules, its rooms, and so its networks. Each version still plays, at each point of its training.
// The last one is the game of today, written by workshop/train_chase.py. The networks of the others only load when they are chosen.
import data from '../../data/timelines/chase.json';
import { RULES } from './game.js';
import before from './rooms-before.json';
import rooms from './rooms.json';

const RIVAL = { ...RULES, rival: true };
const FAST = { ...RIVAL, vigor: 0.75, fastest: 5.5 };
const GUIDED = { ...FAST, guided: true, swing: 0 };
const SLOW = { ...GUIDED, vigor: 0.48, fastest: 4.4 };
export const VERSIONS = [
  {
    name: 'No nooks', rooms: before.noNooks, rules: { ...SLOW, wait: 0, solid: false }, stages: [0, 95, 300],
    load: () => import('../../data/timelines/chase-before/no-nooks.json'),
    about: 'First rooms: a loose block slows you down and is of no use. The mice learn to watch the cat, and leave the blocks alone.',
  },
  {
    name: 'Nooks, slow cat', rooms: before.slowCat, rules: SLOW, stages: [0, 125, 300],
    load: () => import('../../data/timelines/chase-before/slow-cat.json'),
    about: 'New rooms, with nooks that a mouse can shut with a block. The mice hold one most of the time, and the cat falls behind.',
  },
  {
    name: 'Nooks, fast cat', rooms, rules: GUIDED, stages: [0, 50, 110, 170],
    load: () => import('../../data/timelines/chase-before/fast-cat.json'),
    about: 'A faster cat, and two rooms where the nooks are harder to reach. A rule still shows the nooks to the mouse. I stopped this training halfway.',
  },
  {
    name: 'No target', rooms, rules: { ...FAST, swing: 0 }, stages: [0, 35, 65, 120],
    load: () => import('../../data/timelines/chase-before/shield.json'),
    about: 'Nobody tells the mouse where to go anymore, or what a nook is for. It finds something else: a block held toward the cat is a shield. It worked too well, so I stopped there.',
  },
  {
    name: 'Slow arms', rooms, rules: { ...FAST, swing: 0.1 }, stages: [0, 35, 65, 220, 295],
    load: () => import('../../data/timelines/chase-before/slow-arms.json'),
    about: 'The arms turn a block twice as slowly, so that a quick cat can get around the shield. It was not enough: the mice end up winning seven rounds out of ten.',
  },
  {
    name: 'Slower arms', rooms, rules: { ...FAST, swing: 0.025 }, stages: [0, 295],
    load: () => import('../../data/timelines/chase-before/slower-arms.json'),
    about: 'Four times slower again. This time the shield hardly protects, and the cats win four rounds out of five from beginning to end.',
  },
  {
    name: 'Even game', rooms, rules: RIVAL, stages: [0, 40, 300],
    load: () => import('../../data/timelines/chase-before/two-layers.json'),
    about: 'Between the last two: arms a little faster, and a cat a little slower. An even game at last, played by networks with two layers of 32 neurons.',
  },
  {
    name: 'One small layer', rooms, rules: RULES, stages: data.stages,
    load: () => ({ default: data }),
    about: 'The game of today. The same rules, with a single layer of 32 neurons, and nothing in what it sees is said twice.',
  },
];
export const LATEST = VERSIONS.at(-1);
