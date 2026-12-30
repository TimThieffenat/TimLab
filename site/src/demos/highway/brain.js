// The two networks of Highway at work: the picture of the camera, what the filters of the CNN light up on, the vehicles it
// finds, what the GRU receives, its memory, and the four things it decides.
//   const brain = createBrain(canvas, (text) => ...);      the text explains what is pointed at
//   brain.show(thought, model);                             what createDriver().drive() returned, at each step
//   brain.draw();
import { number, t } from '../../translate.js';
import { COLUMNS, ROWS } from './camera.js';
import { ACROSS } from './driver.js';
import { LANES } from './game.js';

const PAST = 60; // steps of memory on screen: three seconds
const SENSES = ['Place across the road', 'Speed sideways', 'Speed', 'Height', 'Speed upward', 'Energy left', 'Ready to jump', 'Beside, on the left', 'Beside, on the right'];
export const INPUTS = [...Array.from({ length: LANES }, (_, n) => ['Lane {n}: how close', n + 1]), ...Array.from({ length: LANES }, (_, n) => ['Lane {n}: a truck?', n + 1]), ...SENSES.map((name) => [name])];
export const ACTIONS = ['Steer', 'Gas or brake', 'Jump', 'Thrusters below', 'Thrusters behind', 'Thrusters on the sides', 'Thrusters in front'];
const HEAD = 30;

export function createBrain(canvas, explain) {
  const ctx = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const [sun, mist, night, steel, ember, white] = ['--sun', '--mist', '--night', '--steel', '--ember', '--apple'].map((name) => css.getPropertyValue(name).trim());
  const [text, display] = ['--text', '--display'].map((name) => css.getPropertyValue(name).trim());
  const small = document.createElement('canvas'); // pictures are drawn dot by dot here, then enlarged
  const inside = small.getContext('2d', { willReadFrequently: true });
  let thought;
  let model;
  let past = [];
  let pointed = null;
  let spots = [];
  let layout;
  let shape = '';

  function arrange() {
    const full = canvas.clientWidth;
    const dense = Math.min(2, devicePixelRatio || 1);
    if (!full || shape === `${full} ${dense}`) return;
    shape = `${full} ${dense}`;
    const aside = full >= 900;
    const eye = { x: 0, y: HEAD, w: aside ? Math.min(400, 0.32 * full) : full };
    eye.h = (eye.w * ROWS) / COLUMNS;
    const [wide, gap] = [(eye.w - 3 * 6) / 4, 6];
    const first = { x: 0, y: eye.y + eye.h + HEAD + 14, w: wide, h: (wide * ROWS) / COLUMNS, gap, across: 4 };
    const thin = (eye.w - 7 * gap) / 8;
    const second = { x: 0, y: first.y + 2 * (first.h + gap) + HEAD + 8, w: thin, h: (thin * ROWS) / COLUMNS, gap, across: 8 };
    const left = aside ? eye.w + 48 : 0;
    const top = aside ? HEAD : second.y + 2 * (second.h + gap) + HEAD + 30;
    const right = full - left;
    const names = aside ? 200 : 158;
    const row = 21;
    const tall = 17 * row + 24;
    const bar = aside ? 46 : 36;
    const ends = aside ? 176 : right / 2 - 12;
    const inputs = { x: left + names, y: top, w: bar, row };
    const outputs = aside ? { x: full - ends, y: top, w: ends, row: tall / 7 } : { x: 0, y: top + tall + HEAD + 20, w: ends, row: 84 }; // two by two on a phone
    const from = inputs.x + bar;
    const cells = aside ? { x: from + (outputs.x - from) * 0.24, y: top, h: tall, w: (outputs.x - from) * 0.56 } : { x: full - 64, y: top, h: tall, w: 64 };
    const height = Math.max(second.y + 2 * (second.h + gap), aside ? top + tall + 24 : outputs.y + 4 * outputs.row) + 4;
    canvas.style.height = `${height}px`;
    Object.assign(canvas, { width: full * dense, height: height * dense });
    ctx.setTransform(dense, 0, 0, dense, 0, 0);
    layout = { aside, eye, first, second, inputs, outputs, cells, left, names, tall, height, full };
    spots = [];
  }

  const write = (words, x, y, { size = 15, weight = 500, font = text, align = 'left', shade = mist, max } = {}) => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align;
    ctx.fillStyle = shade;
    ctx.fillText(words, x, y, max);
  };
  const title = (words, x, y, max) => write(words, x, y - 11, { size: 17, weight: 700, font: display, shade: white, max });

  // gray: from 0 to 1, one per dot.
  function picture(value, columns, rows, { x, y, w, h }, tint) {
    if (small.width !== columns || small.height !== rows) Object.assign(small, { width: columns, height: rows });
    const image = inside.createImageData(columns, rows);
    for (let n = 0; n < columns * rows; n++) {
      const v = Math.max(0, Math.min(1, value(n)));
      image.data.set(tint ? [36 + v * 14, 41 + v * 176, 40 + v * 67, 255] : [255 * v, 255 * v, 255 * v, 255], 4 * n);
    }
    inside.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, x, y, w, h);
  }

  function maps(output, box) {
    const { rows, columns, values } = output;
    const [size, many] = [rows * columns, values.length / (rows * columns)];
    for (let n = 0; n < many; n++) {
      const channel = values.subarray(n * size, (n + 1) * size);
      const most = Math.max(0.5, ...channel);
      const place = { x: box.x + (n % box.across) * (box.w + box.gap), y: box.y + Math.floor(n / box.across) * (box.h + box.gap), w: box.w, h: box.h };
      picture((dot) => channel[dot] / most, columns, rows, place, true);
    }
  }

  const strength = (value) => (value > 0 ? sun : mist);
  function line(x1, y1, x2, y2, value) {
    ctx.strokeStyle = strength(value);
    ctx.globalAlpha = Math.min(0.9, Math.abs(value));
    ctx.lineWidth = 0.6 + 1.8 * Math.min(1, Math.abs(value));
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo((x1 + x2) / 2, y1, (x1 + x2) / 2, y2, x2, y2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const inputY = (n) => layout.inputs.y + n * layout.inputs.row + (n >= 4 ? 12 : 0) + (n >= 8 ? 12 : 0) + 9;
  const cellY = (n) => layout.cells.y + ((n + 0.5) / thought.memory.length) * layout.cells.h;
  const outputX = (n) => layout.outputs.x + (layout.aside ? 0 : (n % 2) * (layout.outputs.w + 24));
  const outputY = (n) => layout.outputs.y + ((layout.aside ? n : Math.floor(n / 2)) + 0.5) * layout.outputs.row;

  function draw() {
    arrange();
    if (!layout || !thought) return;
    const { aside, eye, first, second, inputs, outputs, cells, left, names, tall, full, height } = layout;
    ctx.clearRect(0, 0, full, height);
    // The camera, and the cells where the CNN has found a piece of a vehicle.
    title(t('What the camera sees'), 0, eye.y, eye.w);
    picture((n) => thought.picture[n], COLUMNS, ROWS, eye);
    const cell = eye.w / ACROSS;
    for (const { row, column, truck, sure } of thought.found) {
      ctx.strokeStyle = truck > 0.5 ? ember : sun;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = sure;
      ctx.strokeRect(eye.x + column * cell + 1.5, eye.y + row * cell + 1.5, cell - 3, cell - 3);
      ctx.globalAlpha = 1;
    }
    title(t('CNN, first layer: 8 filters'), 0, first.y, eye.w);
    maps(thought.maps[1], first);
    title(t('CNN, second layer: 16 filters'), 0, second.y, eye.w);
    maps(thought.maps[3], second);

    // What the driver receives.
    title(t('What the GRU receives'), left, inputs.y, names + inputs.w - (aside ? 0 : 16));
    const { seen, memory } = thought;
    seen.forEach((value, n) => {
      const y = inputY(n);
      const [name, lane] = INPUTS[n];
      const lit = pointed?.kind === 'input' && pointed.n === n;
      write(t(name, { n: lane }), left, y + 5, { shade: lit ? sun : mist, max: names - 10 });
      ctx.fillStyle = night;
      ctx.fillRect(inputs.x, y - 6, inputs.w, 12);
      const signed = n === 8 || n === 9 || n === 12;
      const [zero, room] = signed ? [inputs.x + inputs.w / 2, inputs.w / 2] : [inputs.x, inputs.w];
      ctx.fillStyle = strength(value);
      ctx.fillRect(zero, y - 6, room * Math.max(-1, Math.min(1, value)), 12);
    });

    // The strongest links, or all those of what is pointed at.
    const many = memory.length;
    const links = [];
    for (let c = 0; c < many; c++) {
      seen.forEach((value, n) => links.push({ kind: 'input', n, c, value: value * model.gates[2][c][n] }));
      for (let a = 0; a < ACTIONS.length; a++) links.push({ kind: 'action', n: a, c, value: memory[c] * model.out[a][c] });
    }
    for (const kind of ['input', 'action']) {
      const wanted = links.filter((link) => link.kind === kind && (!pointed || (pointed.kind === 'cell' ? link.c === pointed.n : pointed.kind !== kind || link.n === pointed.n)));
      const most = Math.max(0.3, ...links.filter((link) => link.kind === kind).map(({ value }) => Math.abs(value)));
      wanted.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
      for (const { n, c, value } of wanted.slice(0, pointed ? 60 : 44)) {
        if (kind === 'input') line(inputs.x + inputs.w + 4, inputY(n), cells.x - 4, cellY(c), value / most);
        else if (aside) line(cells.x + cells.w + 4, cellY(c), outputs.x - 6, outputY(n), value / most);
      }
    }

    // The memory: one line per cell, the last three seconds from left to right.
    if (aside) title(t('Its memory: {n} cells', { n: many }), cells.x, cells.y, outputs.x - cells.x - 8);
    else write(t('Its memory'), full, cells.y - 11, { size: 17, weight: 700, font: display, align: 'right', shade: white });
    const thin = tall / many;
    const step = cells.w / (aside ? PAST : 20);
    const columns = aside ? past : past.slice(-20);
    columns.forEach((moment, k) => {
      const x = cells.x + cells.w - (columns.length - k) * step;
      moment.forEach((value, c) => {
        ctx.fillStyle = night;
        ctx.fillRect(x, cells.y + c * thin, step + 0.5, thin - 1);
        ctx.globalAlpha = Math.min(1, Math.abs(value));
        ctx.fillStyle = strength(value);
        ctx.fillRect(x, cells.y + c * thin, step + 0.5, thin - 1);
        ctx.globalAlpha = 1;
      });
    });
    if (pointed?.kind === 'cell') {
      ctx.strokeStyle = white;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cells.x - 1, cells.y + pointed.n * thin - 1, cells.w + 2, thin + 1);
    }
    if (aside) {
      write(t('3 seconds ago'), cells.x, cells.y + tall + 18, { shade: steel });
      write(t('now'), cells.x + cells.w, cells.y + tall + 18, { shade: steel, align: 'right' });
    }

    // What it decides.
    title(t('Its decisions'), outputs.x, outputs.y, outputs.w);
    thought.action.forEach((value, n) => {
      const [x, y] = [outputX(n), outputY(n)];
      const on = n === 5 ? Math.abs(value) > 0.15 : n < 2 || value > 0;
      write(t(ACTIONS[n]), x, y - 14, { weight: 700, shade: pointed?.kind === 'action' && pointed.n === n ? sun : mist, max: outputs.w });
      ctx.fillStyle = night;
      ctx.fillRect(x, y - 6, outputs.w, 16);
      ctx.fillStyle = on ? sun : steel;
      ctx.fillRect(x + outputs.w / 2, y - 6, (outputs.w / 2) * value, 16);
      ctx.fillStyle = white;
      ctx.fillRect(x + outputs.w / 2 - 0.5, y - 8, 1, 20);
      const words = n === 0 ? (value < -0.15 ? 'to the left' : value > 0.15 ? 'to the right' : 'straight on') : n === 1 ? (value < 0 ? 'brakes' : 'accelerates') : n === 2 ? (on ? 'yes' : 'no') : !on ? 'off' : n < 5 || n === 6 ? 'on' : value < 0 ? 'to the left' : 'to the right';
      write(t(words), x, y + 28, { shade: on ? mist : steel, max: outputs.w });
    });
    spots = [
      ...seen.map((_, n) => ({ kind: 'input', n, x: left, y: inputY(n) - 10, w: names + inputs.w, h: inputs.row })),
      ...memory.map((_, n) => ({ kind: 'cell', n, x: cells.x, y: cells.y + n * thin, w: cells.w, h: thin })),
      ...ACTIONS.map((_, n) => ({ kind: 'action', n, x: outputX(n), y: outputY(n) - 32, w: outputs.w, h: 66 })),
    ];
    tell();
  }

  // One line under the drawing.
  function tell() {
    if (!pointed) return explain(t('Point at an input, a cell of the memory or a decision to see its links alone.'));
    const { kind, n } = pointed;
    if (kind === 'input') return explain(t('{name}: {value}.', { name: t(INPUTS[n][0], { n: INPUTS[n][1] }), value: number(thought.seen[n], 2) }));
    if (kind === 'cell') return explain(t('Cell {n} of the memory: {value}. It renews {share}% of itself at this moment.', { n: n + 1, value: number(thought.memory[n], 2), share: Math.round(100 * thought.renewed[n]) }));
    explain(t('{name}: {value}, from -1 to 1.', { name: t(ACTIONS[n]), value: number(thought.action[n], 2) }));
  }

  function point(event) {
    const box = canvas.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    pointed = spots.find((spot) => x >= spot.x && x <= spot.x + spot.w && y >= spot.y && y <= spot.y + spot.h) ?? null;
    draw();
  }
  canvas.addEventListener('pointermove', point);
  canvas.addEventListener('pointerdown', point);
  canvas.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return; // a finger that is lifted leaves too
    pointed = null;
    draw();
  });

  return {
    show(next, network) {
      [thought, model] = [next, network];
      past = [...past, next.memory].slice(-PAST);
    },
    forget() { past = []; },
    draw,
  };
}
