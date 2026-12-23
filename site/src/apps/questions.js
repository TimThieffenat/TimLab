// The questions of PerfectPitch, first tier of four of its modes. Each answer knows its own sound, so that the
// visitor can compare them afterward. Sounds are lists of { at, notes, length, cents, mark }.
import { t } from '../translate.js';
import { noteName } from './theory.js';

export const ROUND = 10;
export const MODES = { notes: 'Notes', intervals: 'Intervals', chords: 'Arpeggios', tuning: 'Out of tune' };

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (low, high) => low + Math.floor(Math.random() * (high - low + 1));

const makers = {
  notes() {
    const pool = [0, 4, 7];
    const right = pick(pool);
    // C is the one above: the one below is the reference.
    const sound = (n) => [{ at: 0, notes: [60], length: 1.1 }, { at: 1.25, notes: [60 + (n || 12)], length: 1.8 }];
    return {
      prompt: t('Which note is it?'),
      detail: t('Reference: C'),
      answers: pool.map((n) => ({ text: noteName(n), sound: sound(n) })),
      right: pool.indexOf(right),
      reveal: t('It was {note}.', { note: noteName(right) }),
    };
  },
  intervals() {
    const pool = [[4, t('Major 3rd'), 'M3'], [7, t('Perfect 5th'), 'P5'], [12, t('Octave'), 'P8']];
    const low = between(50, 62);
    const right = between(0, 2);
    const [size, name] = pool[right];
    return {
      prompt: t('Which interval?'),
      detail: t('Two notes, going up'),
      answers: pool.map(([n, text, sub]) => ({ text, sub, sound: [{ at: 0, notes: [low], length: 0.95 }, { at: 1.05, notes: [low + n], length: 1.8 }] })),
      right,
      reveal: t('{interval}: {from} → {to}.', { interval: name, from: noteName(low), to: noteName(low + size) }),
    };
  },
  chords() {
    const root = between(48, 59);
    const right = between(0, 1);
    const sound = (third) => {
      const notes = [root, root + third, root + 7];
      return [...notes.map((note, n) => ({ at: n * 0.42, notes: [note], length: 0.9 })), { at: 1.41, notes, length: 2 }];
    };
    return {
      prompt: t('Which chord?'),
      detail: t('Arpeggio going up'),
      answers: [{ text: t('Major'), sub: 'C', sound: sound(4) }, { text: t('Minor'), sub: 'Cm', sound: sound(3) }],
      right,
      reveal: t(right ? 'It was {note}m (minor).' : 'It was {note} (major).', { note: noteName(root) }),
    };
  },
  tuning() {
    const shape = pick([[0, 2, 4, 7], [0, 4, 7, 12], [7, 4, 2, 0], [0, 4, 2, 7], [4, 5, 7, 9], [12, 11, 9, 7], [0, 2, 4, 5], [7, 9, 11, 12], [0, 7, 4, 12], [9, 7, 5, 4]]);
    const root = between(55, 64);
    const right = between(0, 3);
    const cents = pick([-50, 50]);
    const notes = shape.map((step) => root + step);
    return {
      prompt: t('Which note is out of tune?'),
      detail: t('50 cents off'),
      sound: notes.map((note, n) => ({ at: n * 0.7, notes: [note], length: 0.65, cents: n === right ? cents : 0, mark: n })),
      // The wrong one is played in tune, then as it was.
      answers: notes.map((note, n) => ({
        text: String(n + 1),
        sub: noteName(note),
        sound: [{ at: 0, notes: [note], length: 0.8 }, ...(n === right ? [{ at: 0.95, notes: [note], length: 0.8, cents }] : [])],
      })),
      right,
      reveal: t(cents > 0 ? 'Note {n} was 50 cents too high.' : 'Note {n} was 50 cents too low.', { n: right + 1 }),
    };
  },
};

export function question(mode) {
  const made = makers[mode]();
  return { sound: made.answers[made.right].sound, ...made };
}

// Points for a right answer: more for several in a row, and for listening only once.
export const points = (inARow, listens) => 10 + Math.min(10, 2 * (inARow - 1)) + (listens <= 1 ? 3 : 0);
export const bonus = (right) => 10 + 2 * right + (right === ROUND ? 25 : 0);
