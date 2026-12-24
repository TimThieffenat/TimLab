// The network of the rocket at work. On one side, moment after moment: the sound, its memory of 64 cells, and how much of it
// the gate keeps. On the other side, one moment from the inside: the memory just before, what the two gates let through, what
// is written, the memory now, and the four answers.
//   const hearing = createHearing(canvas, model, (text) => ...);       the text explains what is on screen
//   hearing.show(steps);                       what the ear has just lived through: ear.steps
//   hearing.heard(steps);                      an order: it stays on screen for a moment, and hearing.keep(true) brings it back,
//                                              until hearing.forget()
//   hearing.setModel(model); hearing.draw(elapsed);
// Time stops under the mouse, to look at one moment. A click on a pitch, a cell or an answer looks at it alone.
import { number, t } from '../../translate.js';
import { pitches, PITCHES as SIDE, STEP, SURE } from './ear.js';
import { evidence, pushes, ROWS, sides, tastes, voiceOf, VOICES, written } from './evidence.js';

const HOLD_MS = 1300; // an order stays on screen
const EASE_MS = 90;
const SHADES = 48;
const SPAN = Math.round(2 / STEP); // steps on screen: two seconds
const HEAD = 46; // above a drawing: its name, and a line about it
const NAMES = ['go', 'left', 'right', 'Anything else'];
const GRIDS = {
  before: ['Just before', 'What it remembered'],
  kept: ['Kept', 'Gate 1'],
  reset: ['Read again', 'Gate 2'],
  written: ['Written', 'New'],
  state: ['Memory now', 'Kept + written'],
};

export function createHearing(canvas, model, explain) {
  const ctx = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const [sun, green, white, mist, ink, night, steel] = ['--sun', '--green', '--apple', '--mist', '--ink', '--night', '--steel'].map((name) => css.getPropertyValue(name).trim());
  const [text, display] = ['--text', '--display'].map((name) => css.getPropertyValue(name).trim());
  const mix = (a, b, share) => `color-mix(in oklab, ${b} ${Math.round(share * 100)}%, ${a})`;
  const shades = (shade) => Array.from({ length: SHADES + 1 }, (_, n) => shade(n / SHADES));
  const [GRAY, GREEN, AGAINST, FOR] = [
    shades((v) => mix(night, mist, v)),
    shades((v) => (v < 0.6 ? mix(night, green, v / 0.6) : mix(green, sun, (v - 0.6) / 0.4))),
    shades((v) => mix(ink, mist, 0.7 * v)),
    shades((v) => mix(ink, sun, v)),
  ];
  const pick = (list, value) => list[Math.round(SHADES * Math.max(0, Math.min(1, value)))];
  const either = (value) => pick(value > 0 ? GREEN : GRAY, Math.abs(value)); // green above zero, white below

  let live = []; // the steps that come from the ear
  let last = null; // those of the last order
  let kept = false; // the last order stays
  let held = 0; // ms left to look at an order
  let shown = []; // the steps on screen, the newest at the end
  let frozen = false; // an order is on screen
  let proof = null; // what made it answer, in the sound
  let inside; // the moment that is looked at: { step, written, pushes, ago }
  let chosen = null; // { kind: 'pitch' | 'cell' | 'answer', n, ago }   ago: in steps, for a moment of the past
  let pointed = null;
  let boxes = [];
  let shape = '';
  let layout;
  const votes = [0, 0, 0, 0];

  const same = (a, b) => Boolean(a && b) && a.kind === b.kind && a.n === b.n;
  const looked = () => chosen ?? pointed;
  const cells = () => model.layers[0].hidden_size;
  let groups; // of cells, one per answer
  let order; // the cells are drawn in this order, so that those of one answer are together
  let placeOf;
  let weigh; // how much each cell counts for its answer, 0 to 1
  function sort() {
    groups = sides(model);
    order = groups.flat();
    placeOf = order.map((_, cell) => order.indexOf(cell));
    weigh = [];
    pushes(model, { state: Array(cells()).fill(1) }).forEach((row, answer) => groups[answer].forEach((cell) => { // the strongest of a group come first
      weigh[cell] = Math.sqrt(row[cell] / row[groups[answer][0]]);
    }));
  }
  sort();

  function think() {
    const spot = looked();
    const ago = Math.min(spot?.ago ?? 0, shown.length - 1);
    const at = shown.length - 1 - ago;
    const step = shown[at];
    const best = step.shares.indexOf(Math.max(...step.shares));
    const wanted = spot?.kind === 'answer' ? spot.n : best;
    inside = { step, ago, best, written: written(step), pushes: pushes(model, step) };
    // Only on an order, or for an answer or a moment that is looked at: green everywhere all the time says nothing.
    const asked = spot?.kind === 'answer' || (wanted !== 3 && (frozen || spot?.ago !== undefined));
    proof = asked ? evidence(model, shown.slice(0, at + 1), wanted) : null;
  }

  // Where everything goes: the past on one side, one moment on the other. On a narrow canvas, one above the other.
  function arrange() {
    const full = canvas.clientWidth;
    const dense = Math.min(2, devicePixelRatio || 1);
    if (shape === `${full} ${dense}` || !full) return;
    shape = `${full} ${dense}`;
    const aside = full >= 640;
    const width = aside ? full : Math.min(480, full);
    const names = 124;
    const long = aside ? Math.min(560, 0.54 * full) - names : width - names;
    const room = aside ? full - names - long - 48 : width; // for the moment
    const x = aside ? names + long + 48 : 0;
    const grid = Math.min(aside ? 150 : 170, (room - 56) / 2);
    const sound = { x: names, y: HEAD, w: long, h: aside ? 6 * SIDE : 5 * SIDE };
    const memory = { x: names, y: sound.y + sound.h + HEAD + 14, w: long, h: (aside ? 4 : 3) * cells() };
    const keeps = { x: names, y: memory.y + memory.h + 34, w: long, h: 56 };
    const top = aside ? 0 : keeps.y + keeps.h + 48;
    const [left, right] = [x + (room - 2 * grid - 56) / 2, x + (room + 56) / 2];
    const row = grid + HEAD + 22;
    const grids = {
      before: { x: left, y: top + HEAD }, reset: { x: right, y: top + HEAD },
      kept: { x: left, y: top + HEAD + row }, written: { x: right, y: top + HEAD + row },
      state: { x: x + (room - grid) / 2, y: top + HEAD + 2 * row },
    };
    const answers = grids.state.y + grid + 40;
    const height = Math.max(keeps.y + keeps.h + 30, answers + 66);
    canvas.style.height = `${height}px`;
    Object.assign(canvas, { width: full * dense, height: height * dense });
    ctx.setTransform(dense, 0, 0, dense, 0, 0);
    layout = { sound, memory, keeps, grids, grid, votes: NAMES.map((_, n) => ({ x: x + (room / 4) * n, y: answers, w: room / 4 - 10, h: 60 })) };
    const [tall, thin] = [sound.h / SIDE, memory.h / cells()];
    boxes = [
      ...Array.from({ length: SIDE }, (_, n) => ({ kind: 'pitch', n, x: 0, y: sound.y + sound.h - (n + 1) * tall, w: names + long, h: tall, past: true })),
      ...Array.from({ length: cells() }, (_, n) => ({ kind: 'cell', n: order[n], x: names, y: memory.y + n * thin, w: long, h: thin, past: true })),
      ...Object.values(grids).flatMap(({ x: from, y }) => Array.from({ length: cells() }, (_, n) => ({ kind: 'cell', n: order[n], x: from + (n % 8) * (grid / 8), y: y + Math.floor(n / 8) * (grid / 8), w: grid / 8, h: grid / 8 }))),
      ...layout.votes.map((box, n) => ({ kind: 'answer', n, ...box })),
    ];
  }

  const write = (words, x, y, { size = 15, weight = 500, font = text, align = 'left', shade = mist, max } = {}) => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align;
    ctx.fillStyle = shade;
    ctx.fillText(words, x, y, max);
  };
  const head = (x, y, title, note, max) => {
    write(title, x, y - 27, { size: 17, weight: 700, font: display, shade: white, max });
    write(note, x, y - 9, { shade: steel, max });
  };
  const frame = (x, y, w, h) => {
    ctx.strokeStyle = sun;
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 1, y - 1, w + 2, h + 2);
  };
  const time = ({ x, y, w, h }) => {
    write('−2', x, y + h + 19, { shade: steel });
    write(t('Time (s)'), x + w / 2, y + h + 19, { weight: 700, align: 'center' });
    write('0', x + w, y + h + 19, { align: 'right', shade: steel });
  };

  // A picture of the past: a column per step, the newest on the right, and a pixel per value, made larger.
  const small = document.createElement('canvas');
  const brush = small.getContext('2d', { willReadFrequently: true });
  const pixels = (list) => {
    small.width = list.length;
    small.height = 1;
    list.forEach((shade, n) => {
      brush.fillStyle = shade;
      brush.fillRect(n, 0, 1, 1);
    });
    const { data } = brush.getImageData(0, 0, list.length, 1);
    return list.map((_, n) => data.slice(4 * n, 4 * n + 4));
  };
  const [grays, greens] = [GRAY, GREEN].map(pixels);
  function drawPast({ x, y, w, h }, rows, colorOf) {
    Object.assign(small, { width: SPAN, height: rows });
    const image = brush.createImageData(SPAN, rows);
    const first = SPAN - shown.length;
    for (let n = 0; n < SPAN * rows; n++) {
      const column = (n % SPAN) - first;
      image.data.set(column < 0 ? grays[0] : colorOf(shown[column], Math.floor(n / SPAN), column), 4 * n);
    }
    brush.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, x, y, w, h);
  }

  function drawTimes() {
    const { sound, memory, keeps } = layout;
    const spot = looked();
    head(sound.x, sound.y, t('The sound'), t('Two seconds of sound'), sound.w);
    const loudest = Math.max(1.5, ...shown.flatMap((step) => Math.max(...step.sound)));
    drawPast(sound, SIDE, ({ sound: heard }, row, column) => {
      const n = SIDE - 1 - row; // low pitches at the bottom
      const found = proof?.[column]?.[n] ** 0.6;
      if (found > 0.25) return pick(greens, 0.35 + 0.65 * found);
      const loud = Math.max(0, heard[n]) / loudest;
      return pick(grays, loud * (spot?.kind === 'pitch' && spot.n !== n ? 0.3 : 0.7));
    });
    const tile = sound.h / SIDE;
    ROWS.forEach((rows, voice) => { // pitches by name, and a line between two of them, with its hertz
      const middle = sound.y + sound.h - ((rows[0] + rows.at(-1) + 1) / 2) * tile;
      const on = spot?.kind === 'pitch' && voiceOf(spot.n) === voice;
      const [name, letters] = t(VOICES[voice][1]).split(/\s?: /);
      write(name, 0, letters ? middle - 3 : sound.y + sound.h + 6, { weight: 700, shade: on ? sun : mist, max: sound.x - 10 });
      if (letters) write(letters, 0, middle + 15, { shade: on ? sun : steel, max: sound.x - 60 });
      if (!voice) return;
      const y = sound.y + sound.h - rows[0] * tile;
      ctx.fillStyle = steel;
      ctx.fillRect(sound.x - 6, y, 6, 1);
      write(number(VOICES[voice - 1][0]), sound.x - 10, y, { size: 14, align: 'right', shade: steel });
    });
    write(t('Frequency (Hz)'), 0, sound.y - 10, { weight: 700, max: sound.x - 8 });

    head(memory.x, memory.y, t('Its memory'), t('{n} cells, bright when they count', { n: cells() }), memory.w);
    drawPast(memory, cells(), ({ state }, row) => {
      const n = order[row];
      return pick(state[n] > 0 ? greens : grays, Math.abs(state[n]) * (spot?.kind === 'cell' ? (spot.n === n ? 1 : 0.4 * weigh[n]) : weigh[n]));
    });
    write(t('Cells for'), 0, memory.y - 10, { weight: 700, max: memory.x - 8 });
    const thin = memory.h / cells();
    let from = 0;
    groups.forEach((group, answer) => {
      const on = spot?.kind === 'answer' ? spot.n === answer : group.includes(spot?.kind === 'cell' && spot.n);
      if (group.length * thin > 12) write(t(NAMES[answer]), 0, memory.y + (from + group.length / 2) * thin + 5, { weight: 700, shade: on ? sun : mist, max: memory.x - 14 });
      if (from) {
        ctx.fillStyle = ink;
        ctx.fillRect(memory.x - 10, memory.y + from * thin - 1, memory.w + 10, 2);
      }
      from += group.length;
    });
    if (spot?.kind === 'cell') frame(memory.x, memory.y + placeOf[spot.n] * thin, memory.w, thin);

    // How much of the old memory the first gate keeps: of all cells, or of the one that is looked at.
    ctx.fillStyle = night;
    ctx.fillRect(keeps.x, keeps.y, keeps.w, keeps.h);
    const wide = keeps.w / SPAN;
    const first = SPAN - shown.length;
    const share = ({ kept: all }) => (spot?.kind === 'cell' ? all[spot.n] : all.reduce((a, b) => a + b, 0) / all.length);
    ctx.beginPath();
    shown.forEach((step, n) => ctx.lineTo(keeps.x + (first + n + 0.5) * wide, keeps.y + keeps.h * (1 - share(step))));
    ctx.strokeStyle = sun;
    ctx.lineWidth = 2;
    ctx.stroke();
    write(t('Kept (%)'), 0, keeps.y + 12, { weight: 700, max: keeps.x - 44 });
    write('100', keeps.x - 10, keeps.y + 10, { size: 14, align: 'right', shade: steel });
    write('0', keeps.x - 10, keeps.y + keeps.h, { size: 14, align: 'right', shade: steel });
    time(keeps);
    // The moment that is shown on the other side.
    const at = keeps.x + (SPAN - inside.ago - 0.5) * wide;
    ctx.fillStyle = white;
    for (const { y, h } of [sound, memory, keeps]) ctx.fillRect(at - 0.75, y, 1.5, h);
  }

  // The path of the memory through one moment, then the pushes of its cells on the answers.
  function drawPaths() {
    const { grids, grid, votes: bars } = layout;
    const middle = ({ x }) => x + grid / 2;
    const arrow = (points) => {
      ctx.beginPath();
      points.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.strokeStyle = steel;
      ctx.lineWidth = 2;
      ctx.stroke();
      const [x, y] = points.at(-1);
      ctx.beginPath();
      ctx.moveTo(x, y + 1);
      ctx.lineTo(x - 5, y - 7);
      ctx.lineTo(x + 5, y - 7);
      ctx.fillStyle = steel;
      ctx.fill();
    };
    const { before, kept: gate, reset, written: fresh, state } = grids;
    const down = (from, to) => arrow([[middle(from) + grid * 0.32, from.y + grid + 4], [middle(from) + grid * 0.32, to.y - 4]]);
    down(before, gate);
    down(reset, fresh);
    const gap = before.x + grid;
    ctx.beginPath();
    ctx.moveTo(gap + 6, before.y + grid / 2);
    ctx.lineTo(reset.x - 6, before.y + grid / 2);
    ctx.stroke();
    for (const [from, side] of [[gate, -1], [fresh, 1]]) {
      const x = middle(state) + side * grid * 0.4;
      const turn = from.y + grid + 11;
      arrow([[middle(from), from.y + grid + 4], [middle(from), turn], [x, turn], [x, state.y - 46]]);
    }

    const spot = looked();
    const top = Math.max(1e-6, ...inside.pushes.flat().map(Math.abs));
    const links = inside.pushes.flatMap((row, to) => row.map((value, n) => [to, n, value / top]))
      .filter(([to, n, share]) => (spot?.kind === 'cell' ? n === spot.n : spot?.kind === 'answer' ? to === spot.n && Math.abs(share) > 0.1 : Math.abs(share) > 0.6))
      .sort((a, b) => Math.abs(a[2]) - Math.abs(b[2]));
    for (const [to, n, share] of links) {
      const [ax, ay] = [state.x + ((placeOf[n] % 8) + 0.5) * (grid / 8), state.y + grid + 2];
      const [bx, by] = [bars[to].x + bars[to].w / 2, bars[to].y];
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.bezierCurveTo(ax, (ay + by) / 2, bx, (ay + by) / 2, bx, by);
      ctx.strokeStyle = pick(share > 0 ? FOR : AGAINST, 0.2 + 0.8 * Math.abs(share));
      ctx.lineWidth = 0.7 + 2.5 * Math.abs(share);
      ctx.stroke();
    }
  }

  function drawMoment() {
    const { grids, grid } = layout;
    const { step } = inside;
    const values = { before: step.old, kept: step.kept, reset: step.reset, written: inside.written, state: step.state };
    const spot = looked();
    const tile = grid / 8;
    for (const [name, { x, y }] of Object.entries(grids)) {
      const [title, note] = GRIDS[name];
      head(x, y, name === 'state' && inside.ago ? t('Memory {n} s ago', { n: number(inside.ago * STEP, 2) }) : t(title), t(note), name === 'state' ? undefined : grid + 40);
      ctx.fillStyle = ink;
      ctx.fillRect(x, y, grid, grid);
      order.forEach((cell, n) => {
        ctx.fillStyle = either(values[name][cell]);
        ctx.fillRect(x + (n % 8) * tile + 1, y + Math.floor(n / 8) * tile + 1, tile - 2, tile - 2);
      });
      if (spot?.kind === 'cell') frame(x + (placeOf[spot.n] % 8) * tile + 1, y + Math.floor(placeOf[spot.n] / 8) * tile + 1, tile - 2, tile - 2);
    }
  }

  function drawVotes(elapsed) {
    const spot = looked();
    layout.votes.forEach(({ x, y, w }, n) => {
      const share = inside.step.shares[n];
      votes[n] += (share - votes[n]) * (1 - Math.exp(-elapsed / EASE_MS));
      const on = n < 3 && share > SURE;
      write(t(NAMES[n]), x, y + 18, { size: 16, weight: 700, shade: on || same(spot, { kind: 'answer', n }) ? sun : mist, max: w });
      ctx.fillStyle = night;
      ctx.fillRect(x, y + 27, w, 10);
      ctx.fillStyle = on ? sun : steel;
      ctx.fillRect(x, y + 27, w * votes[n], 10);
      if (n < 3) { // past this line, the rocket obeys
        ctx.fillStyle = white;
        ctx.fillRect(x + SURE * w, y + 24, 2, 16);
      }
      write(t('{n}%', { n: Math.round(100 * votes[n]) }), x, y + 56, { shade: on ? sun : mist });
    });
  }

  function tell() {
    const spot = looked();
    if (spot?.kind === 'pitch') {
      const [name, letters] = t(VOICES[voiceOf(spot.n)][1]).split(/\s?: /);
      explain(t('This row is the pitch around {n} hertz ({name}). The brighter, the louder. In green, the sounds that made it answer.', { n: number(Math.round(pitches[spot.n] / 10) * 10), name: letters ? `${name.toLowerCase()} ${letters}` : name.toLowerCase() }));
    } else if (spot?.kind === 'cell') {
      const { step } = inside;
      const likes = tastes(model, spot.n);
      const each = ROWS.map((rows) => rows.reduce((sum, row) => sum + likes[row], 0) / rows.length);
      const voice = each.indexOf(Math.max(...each));
      explain(t('Cell {n}: it was worth {before}. The gate kept {kept}% of it, {written} was written, and it is now worth {now}. The sounds that raise it most: {voice}.', {
        n: placeOf[spot.n] + 1, before: signed(step.old[spot.n]), kept: Math.round(100 * step.kept[spot.n]), written: signed(inside.written[spot.n]), now: signed(step.state[spot.n]),
        voice: t(VOICES[voice][1]).split(/\s?: /)[0].toLowerCase(),
      }));
    } else if (spot?.kind === 'answer') explain(t('In green in the sound, what speaks for “{word}” rather than for its best rival. A green link is a cell that pushes toward this answer, a white one a cell that pushes away from it.', { word: t(NAMES[spot.n]).toLowerCase() }));
    else explain(t('This network never hears the sound twice. At each moment, one gate chooses what its memory keeps, and another what it reads again before writing. Point at a moment to stop time, or click on a cell or an answer.'));
  }
  const signed = (value) => `${value <= -0.005 ? '−' : ''}${number(Math.abs(value), 2)}`;

  function under({ offsetX: px, offsetY: py }) {
    const box = boxes.find(({ x, y, w, h }) => px >= x && py >= y && px < x + w && py < y + h);
    if (!box) return null;
    const { sound } = layout;
    const ago = box.past && px >= sound.x ? Math.max(0, Math.min(shown.length - 1, SPAN - 1 - Math.floor(((px - sound.x) / sound.w) * SPAN))) : undefined;
    return { kind: box.kind, n: box.n, ago };
  }
  function look(spot, forGood) {
    if (forGood) chosen = same(chosen, spot) && chosen.ago === spot.ago ? null : spot;
    else if (same(pointed, spot) ? pointed?.ago === spot?.ago : !pointed && !spot) return;
    pointed = forGood ? null : spot;
    canvas.style.cursor = spot ? 'pointer' : '';
    if (shown.length) {
      think();
      tell();
    }
  }
  canvas.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse') look(under(event), false); });
  canvas.addEventListener('pointerleave', () => look(null, false));
  canvas.addEventListener('click', (event) => look(under(event), true));
  canvas.addEventListener('mousedown', (event) => event.preventDefault()); // the arrows keep steering the rocket after a click
  // Arrows go through the pitches, the cells and the answers. Escape goes back to the whole network.
  canvas.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (step) {
      const all = [...Array.from({ length: SIDE }, (_, n) => ['pitch', n]), ...Array.from({ length: cells() }, (_, n) => ['cell', order[n]]), ...NAMES.map((_, n) => ['answer', n])];
      const at = all.findIndex(([kind, n]) => same({ kind, n }, chosen));
      const [kind, n] = all[Math.max(0, Math.min(all.length - 1, at + step))];
      chosen = null;
      look({ kind, n }, true);
    } else if (event.key === 'Escape' && chosen) look(null, true);
    else return;
    event.preventDefault();
    event.stopPropagation(); // not for the rocket
  });
  document.fonts?.ready.then(() => { shape = ''; });
  tell();

  return {
    show(steps) { live = steps; },
    heard(steps) {
      last = steps.slice(-SPAN);
      held = HOLD_MS;
    },
    keep(on) { kept = on; },
    forget() { last = null; },
    setModel(next) {
      model = next;
      sort();
      shown = [];
      shape = '';
    },
    draw(elapsed) {
      arrange();
      if (!layout) return;
      held -= elapsed;
      const steps = last && (kept || held > 0) ? last : live;
      frozen = steps === last;
      const stopped = looked()?.ago !== undefined && shown.length;
      if (!stopped && steps.length && steps.at(-1) !== shown.at(-1)) {
        shown = steps.slice(-SPAN);
        think();
        if (looked()?.kind === 'cell') tell();
      }
      if (!shown.length) return;
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      drawPaths();
      drawTimes();
      drawMoment();
      drawVotes(elapsed);
    },
  };
}
