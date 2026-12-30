// A CNN and a GRU at work next to their game: the picture of the camera, what the filters of the CNN light up on, what the GRU
// receives, its memory, and what it decides. Highway and Bullseye each describe theirs in brain.js:
//   const mind = createMind(canvas, (text) => ..., {       the text explains what is pointed at
//     camera: [columns, rows, colors],                     colors: 1 for grays, 3 for red, then green, then blue
//     layers: [{ at, across, many, title, names }],            which maps to draw (-1: the last), how many side by side, and a name under each if any
//     mark(thought, eye, ctx, paint),                      draws what was found over the picture, eye being its place
//     inputs, spaces, signed,                              [name, number] of each; before which ones to leave a space; those below zero too
//     actions, say(n, value),                              their names, then [what it does, whether it is active]
//   });
//   mind.show(thought, model);                             at each step: { picture, maps, seen, memory, renewed, action }
//   mind.draw();
import { number, t } from '../translate.js';
import { inks } from './ink.js';

const PAST = 60; // steps of memory on screen: three seconds
const HEAD = 30;

export function createMind(canvas, explain, { camera: [COLUMNS, ROWS, colors = 1], layers, mark, inputs: INPUTS, spaces = [], signed = [], actions: ACTIONS, say }) {
  const ctx = canvas.getContext('2d');
  const paint = inks('--sun', '--mist', '--night', '--steel', '--ember', '--apple', '--text', '--display', '--red');
  const [sun, mist, night, steel, , white, text, display] = paint;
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
    let under = eye.y + eye.h;
    const grids = layers.map(({ at, across, title, names, many }, n) => {
      const gap = 6;
      const w = (eye.w - (across - 1) * gap) / across;
      const grid = { at, title, names, across, gap, x: 0, y: under + HEAD + (n ? 8 : 14), w, h: (w * ROWS) / COLUMNS, below: names ? 20 : 0 };
      under = grid.y + Math.ceil(many / across) * (grid.h + gap + grid.below);
      return grid;
    });
    const left = aside ? eye.w + 48 : 0;
    const top = aside ? HEAD : under + HEAD + 30;
    const right = full - left;
    const names = aside ? 200 : 158;
    const row = 21;
    const tall = INPUTS.length * row + 12 * spaces.length;
    const bar = aside ? 46 : 36;
    const ends = aside ? 176 : right / 2 - 12;
    const inputs = { x: left + names, y: top, w: bar, row };
    const outputs = aside ? { x: full - ends, y: top, w: ends, row: tall / ACTIONS.length } : { x: 0, y: top + tall + HEAD + 20, w: ends, row: 84 }; // two by two on a phone
    const from = inputs.x + bar;
    const cells = aside ? { x: from + (outputs.x - from) * 0.24, y: top, h: tall, w: (outputs.x - from) * 0.56 } : { x: full - 64, y: top, h: tall, w: 64 };
    const height = Math.max(under, aside ? top + tall + 24 : outputs.y + Math.ceil(ACTIONS.length / 2) * outputs.row) + 4;
    canvas.style.height = `${height}px`;
    Object.assign(canvas, { width: full * dense, height: height * dense });
    ctx.setTransform(dense, 0, 0, dense, 0, 0);
    layout = { aside, eye, grids, inputs, outputs, cells, left, names, tall, height, full };
    spots = [];
  }

  const write = (words, x, y, { size = 15, weight = 500, font = text, align = 'left', shade = mist, max } = {}) => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align;
    ctx.fillStyle = shade;
    ctx.fillText(words, x, y, max);
  };
  const title = (words, x, y, max) => write(words, x, y - 11, { size: 17, weight: 700, font: display, shade: white, max });

  // value(dot, color): from 0 to 1. With a tint, from the gray of the page to its green.
  function picture(value, columns, rows, { x, y, w, h }, tint) {
    if (small.width !== columns || small.height !== rows) Object.assign(small, { width: columns, height: rows });
    const image = inside.createImageData(columns, rows);
    for (let n = 0; n < columns * rows; n++) {
      const v = Math.max(0, Math.min(1, value(n, 0)));
      image.data.set(tint ? [36 + v * 14, 41 + v * 176, 40 + v * 67, 255] : [255 * v, 255 * value(n, 1), 255 * value(n, 2), 255], 4 * n);
    }
    inside.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, x, y, w, h);
  }

  function maps(output, box) {
    const { rows, columns, values } = output;
    const [size, many] = [rows * columns, values.length / (rows * columns)];
    for (let n = 0; n < (box.names?.length ?? many); n++) {
      const channel = values.subarray(n * size, (n + 1) * size);
      const most = Math.max(0.5, ...channel);
      const place = { x: box.x + (n % box.across) * (box.w + box.gap), y: box.y + Math.floor(n / box.across) * (box.h + box.gap + box.below), w: box.w, h: box.h };
      picture((dot) => channel[dot] / most, columns, rows, place, true);
      if (box.names) write(t(box.names[n]), place.x, place.y + place.h + 16, { size: 14, max: place.w });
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

  const inputY = (n) => layout.inputs.y + n * layout.inputs.row + 12 * spaces.filter((from) => n >= from).length + 9;
  const cellY = (n) => layout.cells.y + ((n + 0.5) / thought.memory.length) * layout.cells.h;
  const outputX = (n) => layout.outputs.x + (layout.aside ? 0 : (n % 2) * (layout.outputs.w + 24));
  const outputY = (n) => layout.outputs.y + ((layout.aside ? n : Math.floor(n / 2)) + 0.5) * layout.outputs.row;

  function draw() {
    arrange();
    if (!layout || !thought) return;
    const { aside, eye, grids, inputs, outputs, cells, left, names, tall, full, height } = layout;
    ctx.clearRect(0, 0, full, height);
    title(t('What the camera sees'), 0, eye.y, eye.w);
    const dots = COLUMNS * ROWS;
    picture((n, c) => thought.picture[n + (c % colors) * dots], COLUMNS, ROWS, eye);
    mark(thought, eye, ctx, paint);
    for (const grid of grids) {
      title(t(grid.title), 0, grid.y, eye.w);
      maps(thought.maps.at(grid.at), grid);
    }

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
      const [zero, room] = signed.includes(n) ? [inputs.x + inputs.w / 2, inputs.w / 2] : [inputs.x, inputs.w];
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
      const [words, on] = say(n, value);
      write(t(ACTIONS[n]), x, y - 14, { weight: 700, shade: pointed?.kind === 'action' && pointed.n === n ? sun : mist, max: outputs.w });
      ctx.fillStyle = night;
      ctx.fillRect(x, y - 6, outputs.w, 16);
      ctx.fillStyle = on ? sun : steel;
      ctx.fillRect(x + outputs.w / 2, y - 6, (outputs.w / 2) * value, 16);
      ctx.fillStyle = white;
      ctx.fillRect(x + outputs.w / 2 - 0.5, y - 8, 1, 20);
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
