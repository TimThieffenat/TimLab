// The network of the rocket at work: on one side the last second of sound, which is all it remembers, then its three layers of
// filters, map by map, and its four answers. Green squares are what it found, and on the sound, what made it answer.
//   const hearing = createHearing(canvas, model, (text) => ...);       the text explains what is on screen
//   hearing.show(picture);                     what the network sees now: ear.picture
//   hearing.heard(picture);                    an order: it stays on screen for a moment, and hearing.keep(true) brings it back,
//                                              until hearing.forget()
//   hearing.setModel(model); hearing.draw(elapsed);
// A click on a pitch, a map or an answer looks at it alone.
import { number, t } from '../../translate.js';
import { createReader, shares } from '../digits/cnn.js';
import { pitches, SIDE } from './ear.js';
import { evidence, flows, ROWS, SIGHT, spotOf, voiceOf, VOICES } from './evidence.js';

const HOLD_MS = 1300; // an order stays on screen
const THINK_MS = 60; // between two looks inside
const EASE_MS = 90;
const SHADES = 48;
const NAMES = ['go', 'left', 'right', 'Anything else'];

export function createHearing(canvas, model, explain) {
  const ctx = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const [sun, green, white, mist, ink, night, steel] = ['--sun', '--green', '--apple', '--mist', '--ink', '--night', '--steel'].map((name) => css.getPropertyValue(name).trim());
  const [text, display] = ['--text', '--display'].map((name) => css.getPropertyValue(name).trim());
  const mix = (a, b, share) => `color-mix(in oklab, ${b} ${Math.round(share * 100)}%, ${a})`;
  const shades = (shade) => Array.from({ length: SHADES + 1 }, (_, n) => shade(n / SHADES));
  const [GRAY, GREEN, AGAINST] = [
    shades((v) => mix(night, mist, v)),
    shades((v) => (v < 0.6 ? mix(night, green, v / 0.6) : mix(green, sun, (v - 0.6) / 0.4))),
    shades((v) => mix(ink, mist, 0.7 * v)),
  ];
  const FOR = shades((v) => mix(ink, sun, v));
  const pick = (list, value) => list[Math.round(SHADES * Math.max(0, Math.min(1, value)))];

  let read = createReader(model);
  const empty = new Float64Array(SIDE ** 2);
  let live = empty; // the picture that comes from the ear
  let last = null; // that of the last order
  let kept = false; // the last order stays
  let held = 0; // ms left to look at an order
  let shown = null; // the picture on screen
  let thought = Infinity; // ms since the last look inside
  let inside; // { layers, sent, votes, best, proof }
  let chosen = null; // { kind: 'pitch' | 'map' | 'answer', layer, n }
  let pointed = null;
  let boxes = [];
  let shape = '';
  const votes = [0, 0, 0, 0];

  const same = (a, b) => Boolean(a && b) && a.kind === b.kind && a.layer === b.layer && a.n === b.n;
  const looked = () => chosen ?? pointed;

  function think(picture) {
    const layers = read(picture);
    const blank = picture.every((value) => Math.abs(value) < 1e-6);
    const shared = blank ? [0, 0, 0, 1] : shares(layers.at(-1));
    const best = shared.indexOf(Math.max(...shared));
    const spot = looked();
    const wanted = spot?.kind === 'answer' ? spot.n : best;
    inside = {
      layers, best, votes: shared, sent: flows(model, picture, layers), blank,
      proof: blank || (wanted === 3 && spot?.kind !== 'answer') ? empty : evidence(model, picture, layers, wanted),
    };
    shown = picture;
    thought = 0;
  }

  // Where everything goes. On a wide canvas from left to right, on a narrow one from top to bottom.
  function arrange() {
    const full = canvas.clientWidth;
    const wide = full >= 1100;
    const aside = !wide && full >= 500; // the memory on one side, the layers one above the other beside it
    const names = wide ? 136 : 124;
    const width = wide || aside ? full : Math.min(480, full);
    const [soundSide, mapSize] = aside ? [0.5 * full - names, (0.46 * full) / 8] : [width - names, width / 8];
    const height = wide ? 460 : Math.round(aside ? Math.max(soundSide + 74, 6 * mapSize + 3 * 56) + 104 : soundSide + 6 * mapSize + 364);
    const dense = Math.min(2, devicePixelRatio || 1);
    if (shape === `${canvas.clientWidth} ${dense}` || !width) return;
    shape = `${canvas.clientWidth} ${dense}`;
    canvas.style.height = `${height}px`;
    Object.assign(canvas, { width: canvas.clientWidth * dense, height: height * dense });
    ctx.setTransform(dense, 0, 0, dense, 0, 0);
    boxes = [];
    const counts = model.layers.filter(({ type }) => type === 'Conv2D').map((layer) => layer.out_channels);
    const grid = (layer, x, y, w, h, columns) => {
      const rows = Math.ceil(counts[layer] / columns);
      const size = Math.min(w / columns, h / rows);
      const [left, top] = [x + (w - size * columns) / 2, y + (h - size * rows) / 2];
      for (let n = 0; n < counts[layer]; n++) boxes.push({ kind: 'map', layer, n, x: left + size * (n % columns), y: top + size * Math.floor(n / columns), size: size * 0.88 });
    };
    const HEAD = 46;
    if (wide) {
      const side = Math.min(height - HEAD - 26, width * 0.3);
      const top = HEAD + (height - HEAD - 26 - side) / 2;
      layout = { wide, sound: { x: names, y: top, size: side }, heads: [] };
      const from = names + side + 0.04 * width;
      const end = width - 142 - 0.04 * width;
      const room = end - from;
      const parts = [[2, 0.27], [3, 0.28], [4, 0.33]];
      let x = from;
      parts.forEach(([columns, share], layer) => {
        grid(layer, x, HEAD, room * share, height - HEAD - 8, columns);
        layout.heads.push({ x: x + (room * share) / 2, y: 0, center: true });
        x += room * share + room * 0.06;
      });
      const step = Math.min(84, (height - HEAD) / 4);
      layout.votes = NAMES.map((_, n) => ({ x: width - 142, y: HEAD + (height - HEAD - 4 * step) / 2 + n * step, w: 142, h: step }));
      layout.heads.push({ x: width - 142, y: 0 });
    } else {
      const side = soundSide;
      layout = { wide, aside, sound: { x: names, y: HEAD, size: side }, heads: [] };
      const left = aside ? 0.54 * full : 0;
      let y = aside ? 0 : HEAD + side + 34;
      const rows = [8, 8, 8];
      rows.forEach((columns, layer) => {
        const size = mapSize;
        const tall = size * Math.ceil(counts[layer] / columns);
        layout.heads.push({ x: left, y });
        grid(layer, left, y + HEAD, size * columns, tall, columns);
        y += HEAD + tall + 10;
      });
      y = height - 96;
      layout.heads.push({ x: 0, y });
      layout.votes = NAMES.map((_, n) => ({ x: (width / 4) * n, y: y + 30, w: width / 4 - 10, h: 60 }));
    }
    const { x, y, size } = layout.sound;
    for (let row = 0; row < SIDE; row++) boxes.push({ kind: 'pitch', n: row, x: 0, y: y + (size * (SIDE - 1 - row)) / SIDE, w: x + size, h: size / SIDE });
    layout.votes.forEach((box, n) => boxes.push({ kind: 'answer', n, ...box }));
  }
  let layout;

  const write = (words, x, y, { size = 15, weight = 500, font = text, align = 'left', shade = mist, max } = {}) => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align;
    ctx.fillStyle = shade;
    ctx.fillText(words, x, y, max);
  };

  function drawSound() {
    const { x, y, size } = layout.sound;
    const tile = size / SIDE;
    const top = Math.max(1.5, ...shown);
    const spot = looked();
    const proofs = spot?.kind !== 'map' && spot?.kind !== 'pitch';
    for (let row = 0; row < SIDE; row++) {
      const faded = spot?.kind === 'pitch' && spot.n !== row;
      for (let column = 0; column < SIDE; column++) {
        const n = row * SIDE + column;
        const loud = inside.blank ? 0 : Math.max(0, shown[n]) / top;
        const proof = proofs ? inside.proof[n] ** 0.6 : 0;
        ctx.fillStyle = proof > 0.25 ? pick(GREEN, 0.35 + 0.65 * proof) : pick(GRAY, loud * (faded ? 0.25 : proofs ? 0.6 : 0.75));
        const [left, up] = [Math.round(x + column * tile), Math.round(y + (SIDE - 1 - row) * tile)];
        ctx.fillRect(left, up, Math.round(x + (column + 1) * tile) - left, Math.round(y + (SIDE - row) * tile) - up);
      }
    }
    // Pitches by name. A line between two of them, with its hertz.
    ROWS.forEach((rows, voice) => {
      const [low, high] = [rows[0], rows.at(-1) + 1];
      const middle = y + size - ((low + high) / 2) * tile;
      const on = spot?.kind === 'pitch' && voiceOf(spot.n) === voice;
      const [name, letters] = t(VOICES[voice][1]).split(/\s?: /);
      write(name, 0, letters ? middle - 3 : y + size + 6, { weight: 700, shade: on ? sun : mist, max: x - 10 });
      if (letters) write(letters, 0, middle + 15, { shade: on ? sun : steel, max: x - 10 });
      if (voice) {
        ctx.fillStyle = steel;
        ctx.fillRect(x - 6, y + size - low * tile, 6, 1);
        write(number(VOICES[voice - 1][0]), x - 10, y + size - low * tile, { size: 14, align: 'right', shade: steel });
      }
    });
    write(t('Frequency (Hz)'), 0, y - 10, { weight: 700 });
    write('−1', x, y + size + 19, { shade: steel });
    write(t('Time (s)'), x + size / 2, y + size + 19, { weight: 700, align: 'center' });
    write('0', x + size, y + size + 19, { align: 'right', shade: steel });
    if (spot?.kind === 'pitch') { // how loud it was, moment by moment
      ctx.beginPath();
      for (let column = 0; column < SIDE; column++) {
        const loud = inside.blank ? 0 : Math.max(0, Math.min(1, shown[spot.n * SIDE + column] / top));
        ctx.lineTo(x + (column + 0.5) * tile, y + size - (spot.n + 0.5) * tile - loud * 0.2 * size * (spot.n > SIDE * 0.75 ? -1 : 1));
      }
      ctx.strokeStyle = sun;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    if (spot?.kind === 'map') { // the places its best squares look at
      const { side } = SIGHT[spot.layer];
      const map = mapOf(spot.layer, spot.n);
      const best = [...map.values.keys()].filter((n) => map.values[n] > 0).sort((a, b) => map.values[b] - map.values[a]).slice(0, 3);
      best.forEach((n, rank) => {
        const [row, column] = spotOf(spot.layer, Math.floor(n / map.side), n % map.side);
        ctx.strokeStyle = sun;
        ctx.globalAlpha = 1 - 0.3 * rank;
        ctx.lineWidth = rank ? 1.5 : 3;
        ctx.strokeRect(x + column * tile, y + (SIDE - row - side) * tile, side * tile, side * tile);
      });
      ctx.globalAlpha = 1;
    }
  }

  function mapOf(layer, n) {
    const all = inside.layers[SIGHT[layer].after];
    const count = model.layers[SIGHT[layer].after - 1].out_channels;
    const each = all.length / count;
    return { values: all.subarray ? all.subarray(n * each, (n + 1) * each) : all.slice(n * each, (n + 1) * each), side: Math.sqrt(each) };
  }

  function drawMaps() {
    const spot = looked();
    const tops = SIGHT.map(({ after }) => Math.max(1e-6, ...inside.layers[after]));
    for (const box of boxes) {
      if (box.kind !== 'map') continue;
      const { values, side } = mapOf(box.layer, box.n);
      const tile = box.size / side;
      const strongest = inside.blank ? 0 : tops[box.layer];
      ctx.fillStyle = night;
      ctx.fillRect(box.x, box.y, box.size, box.size);
      for (let n = 0; n < values.length; n++) {
        const share = strongest ? values[n] / strongest : 0;
        if (share < 0.02) continue;
        ctx.fillStyle = pick(GREEN, share);
        ctx.fillRect(box.x + (n % side) * tile, box.y + (side - 1 - Math.floor(n / side)) * tile, tile + 0.2, tile + 0.2); // low pitches at the bottom, as on the sound
      }
      if (same(spot, box)) {
        ctx.strokeStyle = sun;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(box.x - 2, box.y - 2, box.size + 4, box.size + 4);
      }
    }
  }

  // What goes from one layer to the next: green for, white against. Only the strongest links, or those of what is looked at.
  function drawLinks() {
    const spot = looked();
    const find = (kind, layer, n) => boxes.find((box) => box.kind === kind && box.n === n && (kind === 'answer' || box.layer === layer));
    const end = (box, far) => {
      const [w, h] = [box.w ?? box.size, box.h ?? box.size];
      return layout.wide ? [box.x + (far ? w : 0), box.y + h / 2] : [box.x + w / 2, box.y + (far ? h : 0)];
    };
    const line = (a, b, share) => {
      const [[ax, ay], [bx, by]] = [a, b];
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      if (layout.wide) ctx.bezierCurveTo((ax + bx) / 2, ay, (ax + bx) / 2, by, bx, by);
      else ctx.bezierCurveTo(ax, (ay + by) / 2, bx, (ay + by) / 2, bx, by);
      ctx.strokeStyle = pick(share > 0 ? FOR : AGAINST, 0.15 + 0.85 * Math.abs(share));
      ctx.lineWidth = 0.5 + 2.5 * Math.abs(share);
      ctx.stroke();
    };
    inside.sent.forEach((rows, step) => {
      const top = Math.max(1e-6, ...rows.flat().map(Math.abs));
      const links = [];
      rows.forEach((row, to) => row.forEach((value, from) => {
        const share = inside.blank ? 0 : value / top;
        const target = step === 3 ? { kind: 'answer', n: to } : { kind: 'map', layer: step, n: to };
        const source = { kind: 'map', layer: step - 1, n: from };
        if (spot && spot.kind !== 'pitch' ? !same(target, { ...spot, ...(spot.kind === 'answer' && { layer: undefined }) }) && !(step && same(source, spot)) : Math.abs(share) < 0.3) return;
        if (Math.abs(share) > 0.04) links.push([target, source, share]);
      }));
      links.sort((a, b) => Math.abs(a[2]) - Math.abs(b[2]));
      const { x, y, size } = layout.sound;
      for (const [target, source, share] of links) {
        const to = end(find(target.kind, target.layer, target.n), false);
        const start = layout.wide ? [x + size, Math.max(y, Math.min(y + size, to[1]))] : layout.aside ? [x + size, y - 5] : [Math.max(x, to[0]), y + size + 24];
        line(step ? end(find('map', source.layer, source.n), true) : start, to, share);
      }
    });
  }

  function drawWords(elapsed) {
    const head = ({ x, y, center, max }, title, note) => {
      if (!layout.wide && (y || x > layout.sound.x)) { // the links pass behind
        ctx.font = `500 15px ${text}`;
        ctx.fillStyle = ink;
        ctx.fillRect(x, y, Math.max(ctx.measureText(note).width, 100) + 10, note ? 42 : 24);
      }
      write(title, x, y + 17, { size: 17, weight: 700, font: display, align: center ? 'center' : 'left', shade: white });
      write(note, x, y + 36, { align: center ? 'center' : 'left', shade: steel, max });
    };
    head({ x: layout.sound.x, y: layout.sound.y - 46, max: layout.sound.size }, t('Its memory'), t('The last second of sound'));
    SIGHT.forEach(({ after, side }, n) => head(layout.heads[n], t('{n} filters', { n: model.layers[after - 1].out_channels }), t('{n} s at a time', { n: number(side * 0.03, side === 5 ? 2 : 1) })));
    head(layout.heads[3], t('Its answer'), '');
    const spot = looked();
    layout.votes.forEach(({ x, y, w, h }, n) => {
      votes[n] += (inside.votes[n] - votes[n]) * (1 - Math.exp(-elapsed / EASE_MS));
      const on = n < 3 && inside.votes[n] > 0.8;
      const look = same(spot, { kind: 'answer', n, layer: spot?.layer });
      const middle = y + h / 2;
      write(t(NAMES[n]), x, middle - 6, { size: 16, weight: 700, shade: on || look ? sun : mist, max: layout.wide ? w - 52 : w });
      write(t('{n}%', { n: Math.round(100 * votes[n]) }), layout.wide ? x + w : x, middle + (layout.wide ? -6 : 30), { align: layout.wide ? 'right' : 'left', shade: on ? sun : mist });
      ctx.fillStyle = night;
      ctx.fillRect(x, middle + 2, w, 10);
      ctx.fillStyle = on ? sun : steel;
      ctx.fillRect(x, middle + 2, w * votes[n], 10);
      if (n < 3) { // past this line, twice in a row, the rocket obeys
        ctx.fillStyle = white;
        ctx.fillRect(x + 0.8 * w, middle - 1, 2, 16);
      }
    });
  }

  function tell() {
    const spot = looked();
    if (spot?.kind === 'pitch') {
      const [name, letters] = t(VOICES[voiceOf(spot.n)][1]).split(/\s?: /);
      explain(t('This row is the pitch around {n} hertz ({name}). The curve shows how loud it was during the last second.', { n: number(Math.round(pitches[spot.n] / 10) * 10), name: letters ? `${name.toLowerCase()} ${letters}` : name.toLowerCase() }));
    } else if (spot?.kind === 'map') explain(t('Filter {n} of layer {layer} looks for one pattern everywhere in the sound. Its squares light up where it finds it, and the frames show what it was looking at.', { n: spot.n + 1, layer: spot.layer + 1 }));
    else if (spot?.kind === 'answer') explain(t('In green, the sounds that speak for “{word}” rather than for its best rival. A green link pushes toward this answer, a white one away from it.', { word: t(NAMES[spot.n]).toLowerCase() }));
    else explain(t('This network has no other memory than this second of sound: the new comes in on the right, the old falls off on the left, and everything is erased after an order. In green, the sounds that made it answer. Click on a pitch, a filter or an answer.'));
  }

  function under({ offsetX: px, offsetY: py }) {
    const box = boxes.find(({ x, y, w, h, size }) => px >= x && py >= y && px <= x + (w ?? size) && py <= y + (h ?? size));
    return box ? { kind: box.kind, layer: box.layer, n: box.n } : null;
  }
  function look(spot, forGood) {
    if (forGood) chosen = same(chosen, spot) ? null : spot;
    else if (same(pointed, spot) || (!pointed && !spot)) return;
    pointed = forGood ? null : spot;
    canvas.style.cursor = spot ? 'pointer' : '';
    thought = Infinity;
    tell();
  }
  canvas.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse') look(under(event), false); });
  canvas.addEventListener('pointerleave', () => look(null, false));
  canvas.addEventListener('click', (event) => look(under(event), true));
  canvas.addEventListener('mousedown', (event) => event.preventDefault()); // the arrows keep steering the rocket after a click
  // Arrows go through the pitches, the maps and the answers. Escape goes back to the whole network.
  canvas.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (step) {
      const all = ['pitch', 'map', 'answer'].flatMap((kind) => boxes.filter((box) => box.kind === kind));
      const at = all.findIndex((box) => same(box, chosen));
      const { kind, layer, n } = all[Math.max(0, Math.min(all.length - 1, at + step))];
      chosen = null;
      look({ kind, layer, n }, true);
    } else if (event.key === 'Escape' && chosen) look(null, true);
    else return;
    event.preventDefault();
    event.stopPropagation(); // not for the rocket
  });
  document.fonts?.ready.then(() => { shape = ''; });
  tell();

  return {
    show(picture) { live = picture; },
    heard(picture) {
      last = picture;
      held = HOLD_MS;
    },
    keep(on) { kept = on; },
    forget() { last = null; },
    setModel(next) {
      model = next;
      read = createReader(next);
      thought = Infinity;
    },
    draw(elapsed) {
      arrange();
      if (!layout) return;
      held -= elapsed;
      thought += elapsed;
      const picture = last && (kept || held > 0) ? last : live;
      if (!shown || (thought > THINK_MS && (picture !== shown || thought === Infinity))) think(picture);
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      drawLinks();
      drawSound();
      drawMaps();
      drawWords(elapsed);
    },
  };
}
