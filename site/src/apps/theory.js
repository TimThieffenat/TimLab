// Notes, scales and where they are on a neck, as in RiffFinder. Notes are MIDI numbers: 60 is middle C.
const LETTERS = 'CDEFGAB';
const LETTER_PITCH = [0, 2, 4, 5, 7, 9, 11]; // also the steps of the major scale
const SIGNS = { '-2': '♭♭', '-1': '♭', 0: '', 1: '♯', 2: '♯♯' };

export const ROOTS = ['C', 'C♯', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
export const SCALES = {
  Major: '1 2 3 4 5 6 7',
  'Natural minor': '1 2 b3 4 5 b6 b7',
  'Harmonic minor': '1 2 b3 4 5 b6 7',
  'Melodic minor': '1 2 b3 4 5 6 7',
  'Major pentatonic': '1 2 3 5 6',
  'Minor pentatonic': '1 b3 4 5 b7',
  'Minor blues': '1 b3 4 b5 5 b7',
  'Major blues': '1 2 b3 3 5 6',
  Dorian: '1 2 b3 4 5 6 b7',
  Phrygian: '1 b2 b3 4 5 b6 b7',
  Lydian: '1 2 3 #4 5 6 7',
  Mixolydian: '1 2 3 4 5 6 b7',
  Locrian: '1 b2 b3 4 b5 b6 b7',
  'Phrygian dominant': '1 b2 3 4 5 b6 b7',
};
export const TUNINGS = {
  // From the lowest string to the highest.
  guitar: { 6: [40, 45, 50, 55, 59, 64] },
  bass: { 4: [28, 33, 38, 43], 5: [23, 28, 33, 38, 43], 6: [23, 28, 33, 38, 43, 48] },
};

const signValue = (text) => [...text].reduce((sum, c) => sum + ({ b: -1, '♭': -1, '#': 1, '♯': 1 }[c] ?? 0), 0);
const pitchOf = (name) => (LETTER_PITCH[LETTERS.indexOf(name[0])] + signValue(name.slice(1)) + 12) % 12;
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const noteName = (midi) => NAMES[midi % 12];

// The notes of a scale, each spelled with the right letter: { degree, number, name, pitch }.
export function scaleNotes(root, scale) {
  return SCALES[scale].split(' ').map((degree) => {
    const number = Number(degree.at(-1));
    const pitch = (pitchOf(root) + LETTER_PITCH[number - 1] + signValue(degree) + 12) % 12;
    const letter = (LETTERS.indexOf(root[0]) + number - 1) % 7;
    const sign = ((pitch - LETTER_PITCH[letter] + 18) % 12) - 6;
    return { degree: degree.replace('b', '♭').replace('#', '♯'), number, name: LETTERS[letter] + SIGNS[sign], pitch };
  });
}

// Every place of these notes on a neck: { ...note, string, fret, midi }.
export const places = (notes, tuning, frets) =>
  tuning.flatMap((open, string) =>
    Array.from({ length: frets + 1 }, (_, fret) => {
      const note = notes.find(({ pitch }) => pitch === (open + fret) % 12);
      return note && { ...note, string, fret, midi: open + fret };
    }).filter(Boolean));

// One octave up from the lowest root, keeping the hand in the same place.
export function octave(spots) {
  const start = spots.filter(({ number }) => number === 1).reduce((a, b) => (b.midi < a.midi || (b.midi === a.midi && b.fret < a.fret) ? b : a));
  const best = new Map();
  for (const spot of spots) {
    if (spot.midi < start.midi || spot.midi > start.midi + 12) continue;
    const known = best.get(spot.midi);
    if (!known || Math.abs(spot.fret - start.fret) < Math.abs(known.fret - start.fret)) best.set(spot.midi, spot);
  }
  return [...best.values()].sort((a, b) => a.midi - b.midi);
}
