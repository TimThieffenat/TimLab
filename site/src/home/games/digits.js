import digitsAI from '../../data/digits/2000000.json';
import { createReader } from '../../demos/digits/cnn.js';
import { createWriter, ink, prepared } from '../../demos/digits/pen.js';
import { createDigitsView } from '../../demos/digits/view.js';

// The page writes digits, and the network looks at them.
export function digits(canvas) {
  const view = createDigitsView(canvas, digitsAI.model);
  if (!view) return null;
  view.setModel(digitsAI.model);
  const read = createReader(digitsAI.model);
  const writer = createWriter();
  let drawn = 0; // points on the board
  const look = (strokes) => {
    const count = strokes.flat().length;
    if (count === drawn && strokes.length === writer.whole.length) return;
    drawn = count;
    view.show(ink(strokes), read(prepared(strokes)));
  };
  look(writer.whole);
  return { stepMs: 40, step: () => look(writer.next(40)), draw: (_, elapsed) => view.draw(elapsed || 1000) }; // without motion, the digit is there at once
}
