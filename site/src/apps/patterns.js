// One-bar patterns of RiffFinder and RiffFinder Bass, a character for each sixteenth note, and the notes they play.
//
// Strumming: D U strum down, up. d u the same, light. P palm mute. S s short. X muted hit. B b bass strings.
//            1 to 6: one string of the chord, from the lowest.
// Bass line: 1 root, 3 third, 5 fifth, 8 octave, v fifth below, 6 sixth, b flat seventh, a half a step below the next root.
export const STRUMMING = [
  { name: 'Folk strum', grid: 'D---D-U---U-D-U-', about: 'The most used strum in pop and folk.' },
  { name: 'Ballad', grid: 'D---d-u-D---d-u-', about: 'A strong strum on 1 and 3, light down-ups in between.' },
  { name: 'Upbeat pop', grid: 'D-U-X-U-D-U-X-U-', about: 'Muted hits on beats 2 and 4 give the snare-drum feel.' },
  { name: 'Shuffle', grid: 'D-U-D-U-D-U-D-U-', about: 'Swung eighths: the “&” comes late, like a triplet.', swing: true },
  { name: 'Reggae skank', grid: '----S-------S---', about: 'Short chops on beats 2 and 4, nothing on 1.' },
  { name: 'Gallop', grid: 'P-PPP-PPP-PPP-PP', about: 'An eighth then two sixteenths: the metal gallop.' },
  { name: 'Boom-chick', grid: 'B---D---b---D---', about: 'Bass note, strum, alternate bass, strum.' },
  { name: 'Travis picking', grid: '1-5-3-6-2-5-3-6-', about: 'The thumb alternates the bass while the fingers pick the top strings.' },
];
export const BASS_LINES = [
  { name: 'Pop groove', grid: '1-----1-1-----5-', about: 'The root follows the kick drum, the fifth leads back to the next bar.' },
  { name: 'Octaves', grid: '1-8-1-8-1-8-1-8-', about: 'Root and octave alternate: the disco bounce.' },
  { name: 'Boogie line', grid: '1-3-5-6-b-6-5-3-', about: 'Up to the flat seventh and back: the rock’n’roll classic.', swing: true },
  { name: 'Walking bass', grid: '1---3---5---a---', about: 'Root, third, fifth, then half a step into the next chord.' },
  { name: 'Alternating bass', grid: '1-------v-------', about: 'The root, then the fifth below it: the country two-beat.' },
  { name: 'Soul groove', grid: '1-----1-5-----8-', about: 'Root, fifth, octave, with room to breathe between the notes.' },
  { name: 'Gallop', grid: '1-111-111-111-11', about: 'One eighth and two sixteenths on the root: the horse gallop of metal.' },
  { name: 'Bossa nova', grid: '1-----5-5-----1-', about: 'Root and fifth, each one anticipated by an eighth note.' },
];
// The four chords that go around: their notes on the guitar, and their root on the bass.
export const CHORDS = [
  { name: 'G', strings: [43, 47, 50, 55, 59, 67], root: 31 },
  { name: 'D', strings: [50, 57, 62, 66], root: 38 },
  { name: 'Em', strings: [40, 47, 52, 55, 59, 64], root: 28, minor: true },
  { name: 'C', strings: [48, 52, 55, 60, 64], root: 36 },
];
const LOWEST = 28; // the open low E of a bass

// Where a slot starts in the bar, from 0 to 1. Swing: the second half of each beat comes late.
export const slotTime = ({ swing }, slot) => (swing ? (Math.floor(slot / 4) + [0, 1 / 3, 2 / 3, 5 / 6][slot % 4]) / 4 : slot / 16);

export function bassNote(symbol, chord, next) {
  const { root, minor } = chord;
  if (symbol === 'v') return root - 5 >= LOWEST ? root - 5 : root + 7;
  if (symbol === 'a') return next.root - 1 >= LOWEST ? next.root - 1 : next.root + 11;
  return root + { 1: 0, 3: minor ? 3 : 4, 5: 7, 6: 9, b: 10, 8: 12 }[symbol];
}

function strum(symbol, strings) {
  const up = (count) => strings.slice(-count).reverse();
  switch (symbol) {
    case 'D': return { notes: strings, gain: 0.5 };
    case 'd': return { notes: strings, gain: 0.25 };
    case 'U': return { notes: up(4), gain: 0.42 };
    case 'u': return { notes: up(3), gain: 0.25 };
    case 'P': return { notes: strings.slice(0, 3), gain: 0.5, length: 0.13 };
    case 'S': return { notes: strings, gain: 0.45, length: 0.13 };
    case 's': return { notes: up(4), gain: 0.4, length: 0.13 };
    case 'X': return { notes: strings, gain: 0.3, length: 0.04 };
    case 'B': return { notes: strings.slice(0, 1), gain: 0.6 };
    case 'b': return { notes: strings.slice(1, 2), gain: 0.6 };
    default: return { notes: [strings[Math.min(symbol, strings.length) - 1]], gain: 0.55, ring: true };
  }
}

// The sounds of one bar that lasts `seconds`: { at, slot, notes, gain, length }, times in seconds from its start.
export function bar(kind, pattern, chord, next, seconds) {
  const hits = [...pattern.grid].flatMap((symbol, slot) => (symbol === '-' ? [] : { symbol, slot, at: slotTime(pattern, slot) * seconds }));
  return hits.map(({ symbol, slot, at }, n) => {
    const { notes, gain, length, ring } = kind === 'bass' ? { notes: [bassNote(symbol, chord, next)], gain: 0.9 } : strum(symbol, chord.strings);
    const free = (ring ? seconds : (hits[n + 1]?.at ?? seconds)) - at; // until the next hit
    return { at, slot, notes, gain, length: Math.min(length ?? free, free) };
  });
}
