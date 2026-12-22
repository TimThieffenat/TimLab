import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bar, BASS_LINES, CHORDS, STRUMMING } from '../src/apps/patterns.js';
import { bonus, MODES, points, question } from '../src/apps/questions.js';
import { octave, places, ROOTS, SCALES, scaleNotes, TUNINGS } from '../src/apps/theory.js';

const names = (root, scale) => scaleNotes(root, scale).map(({ name }) => name).join(' ');

test('scales are spelled with the right letters', () => {
  assert.equal(names('E♭', 'Major'), 'E♭ F G A♭ B♭ C D');
  assert.equal(names('F♯', 'Major'), 'F♯ G♯ A♯ B C♯ D♯ E♯');
  assert.equal(names('A', 'Harmonic minor'), 'A B C D E F G♯');
  assert.equal(names('G♭', 'Minor blues'), 'G♭ B♭♭ C♭ D♭♭ D♭ F♭');
});

test('every scale can be played from its lowest root to the octave', () => {
  for (const tuning of [TUNINGS.guitar[6], ...Object.values(TUNINGS.bass)])
    for (const root of ROOTS)
      for (const scale of Object.keys(SCALES)) {
        const notes = scaleNotes(root, scale);
        const path = octave(places(notes, tuning, 12));
        assert.deepEqual(path.map(({ degree }) => degree), [...notes.map(({ degree }) => degree), '1'], `${root} ${scale}`);
        for (const { string, fret, midi } of path) assert.equal(tuning[string] + fret, midi);
      }
});

test('patterns fill one bar with notes the instrument has', () => {
  for (const [kind, patterns, low, high] of [['guitar', STRUMMING, 40, 76], ['bass', BASS_LINES, 28, 60]])
    for (const pattern of patterns) {
      assert.equal(pattern.grid.length, 16, pattern.name);
      CHORDS.forEach((chord, n) => {
        const hits = bar(kind, pattern, chord, CHORDS[(n + 1) % 4], 2);
        assert.equal(hits.length, pattern.grid.replaceAll('-', '').length);
        for (const { at, length, notes } of hits) {
          assert.ok(length > 0 && at + length <= 2 + 1e-9, pattern.name);
          for (const note of notes) assert.ok(note >= low && note <= high, `${pattern.name} plays ${note}`);
        }
      });
    }
});

test('the ear game asks questions with one right answer', () => {
  for (const mode of Object.keys(MODES))
    for (let n = 0; n < 200; n++) {
      const { answers, right, sound, reveal } = question(mode);
      assert.ok(answers[right] && sound.length && reveal);
      const heard = answers.map((answer) => JSON.stringify(answer.sound.map(({ notes }) => notes)));
      if (mode !== 'tuning') assert.equal(new Set(heard).size, answers.length); // told apart by ear
      else assert.deepEqual(sound.flatMap(({ cents }, k) => (cents ? k : [])), [right]);
    }
  assert.equal(points(1, 1), 13);
  assert.equal(points(9, 2), 20);
  assert.equal(bonus(10), 55);
});
