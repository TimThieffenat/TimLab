// Draws a network exported by NeuroTrain and lights it up as it works.
//
//   const view = createNetworkView(canvas, model, { inputs: ['Ball x', ...], outputs: ['Stay', ...], families: [2, ...] });
//                              // families, for many inputs: how many go together, group after group
//   view.draw(input, action);  // at every move: light follows what the network sees and decides
//                              // leave action out when the outputs all act at once
//   view.setModel(model);      // another point in the training: the weights that change light up
//                              // a network of another size simply takes its place
//   view.focus();              // the input or the output that is pointed at or looked at, or null: marks.js shows it in the game
//
// A click on a layer or on a neuron goes closer: a layer shows the weights and the value of each of its neurons, a neuron
// shows what it hears, what it makes of it, and who listens. network-layout.js says where everything goes.
import { number, t } from '../translate.js';
import { glow, inks, mix, shades } from './ink.js';
import { blockFor, heightFor, layerView, lettersFor, linkWidth, neuronView, whole } from './network-layout.js';
import { predict } from './neurotrain.js';

const EASE_MS = 160; // light fades in and out instead of flashing at every move
const MOVE_MS = 110; // neurons fly from one view to the next
const LEARN_MS = 1400; // time for the old weights to become the new ones

// Values of every column of neurons, from the inputs to the outputs.
export function activations(model, input) {
  const columns = [input];
  for (const layer of model.layers) {
    const values = predict({ layers: [layer] }, columns.at(-1));
    if (layer.type === 'Linear') columns.push(values);
    else columns[columns.length - 1] = values; // an activation belongs to the neurons before it
  }
  return columns;
}

const linears = (model) => model.layers.filter((layer) => layer.type === 'Linear');
const copyWeights = (model) => linears(model).map((layer) => layer.weight.map((row) => [...row]));
const SHADES = 24;
const zeros = (weights) => weights.map((layer) => layer.map((row) => row.map(() => 0)));
const largest = (rows) => Math.max(1e-6, ...rows.flat().map(Math.abs));

export function createNetworkView(canvas, model, labels) {
  const [sun, green, white, mist, back, night] = inks('--sun', '--green', '--apple', '--mist', '--ink', '--night');
  const [text, display] = inks('--text', '--display');
  const dark = mix(back, night, 0.8);
  // From nothing to a lot: green for more than zero, white for less, as in Digits.
  const tint = {
    neuron: [glow(SHADES, night, green, sun), shades(SHADES, (v) => mix(night, mist, v))],
    side: [shades(SHADES, (v) => mix(back, green, 0.25 + 0.4 * v)), shades(SHADES, (v) => mix(back, mist, 0.2 + 0.4 * v))],
    link: [shades(SHADES, (v) => mix(dark, sun, v)), shades(SHADES, (v) => mix(dark, mist, 0.8 * v))],
  };
  const shade = (kind, value) => tint[kind][value < 0 ? 1 : 0][Math.round(SHADES * Math.min(1, Math.abs(value)))];
  const plain = (value) => `${value <= -0.005 ? '−' : ''}${number(Math.abs(value), 2)}`;
  const signed = (value) => `${value >= 0.005 ? '+' : ''}${plain(value)}`;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const ctx = canvas.getContext('2d');
  const least = parseFloat(getComputedStyle(canvas).minHeight) || 0;

  let weights; // what is drawn: moves from one model to the next
  let from;
  let to;
  let change; // how much each weight is changing, 0 to 1
  let learning; // 0 when a new model arrives, 1 once its weights are in place
  let sizes;
  let neurons; // light of each neuron, -1 to 1
  let signals; // light of each connection, -1 to 1
  let targets;
  let values = null; // of each neuron, as the network computes them
  let flow = null; // what goes through each connection
  let input = null;
  let chosen = -1;
  let last = 0;
  let frame = 0;
  let visible = true;

  let where = null; // the closer view: { layer } or { layer, neuron }
  let pointed = null; // the layer or the neuron under the mouse
  let layout; // of the view, from network-layout.js
  let places; // of each neuron, on their way to layout.places
  let shape = ''; // what the layout was made for
  let arrived = 1; // 0 when the view changes, 1 once everything is there
  let near = null; // the family of inputs written larger: { x, y, w, h, line, first, count }
  let buttons = []; // drawn on the canvas: { x, y, w, h, go }
  let pictures = []; // the weights of each neuron, drawn once

  const sizesOf = (layers) => [layers[0].length, ...layers.map((layer) => layer[0].length)];

  function place(newWeights) {
    weights = from = to = newWeights;
    change = zeros(weights);
    learning = 1;
    sizes = sizesOf(weights);
    neurons = sizes.map((size) => Array(size).fill(0));
    signals = zeros(weights);
    targets = { neurons, signals };
    values = flow = where = pointed = places = null;
    pictures = [];
    shape = '';
    canvas.style.minHeight = `${Math.max(least, heightFor(sizes[0], labels.families))}px`; // every input keeps a name that can be read
  }
  place(copyWeights(model));

  function aim() {
    if (!input) return;
    values = activations(model, input);
    flow = linears(model).map((layer, l) => layer.weight.map((row, i) => row.map((w) => w * values[l][i])));
    targets = {
      neurons: values.map((column, c) => {
        // Without a chosen move, every output counts, such as the joints of a walker.
        if (c === values.length - 1) return column.map((v, i) => (chosen === undefined ? Math.max(-1, Math.min(1, v)) : Number(i === chosen)));
        const top = Math.max(1e-6, ...column.map(Math.abs));
        return column.map((v) => v / (c ? top : Math.max(1, top)));
      }),
      signals: flow.map((rows, l) => {
        // Outputs that act at once are as many decisions: the links of each are compared with each other, or a strong one would hide the rest.
        const alone = chosen === undefined && l === flow.length - 1;
        const top = alone ? 0 : largest(rows);
        const tops = rows[0].map((_, j) => top || largest(rows.map((row) => row[j])));
        return rows.map((row) => row.map((v, j) => v / tops[j]));
      }),
    };
  }

  function advance(ms) {
    let moving = false;
    const easing = (time, near) => {
      const part = still.matches ? 1 : 1 - Math.exp(-ms / time);
      return (value, target) => {
        if (Math.abs(target - value) < near) return target;
        moving = true;
        return value + (target - value) * part;
      };
    };
    const ease = easing(EASE_MS, 0.004);
    neurons = neurons.map((column, c) => column.map((v, i) => ease(v, targets.neurons[c][i])));
    signals = signals.map((rows, l) => rows.map((row, i) => row.map((v, j) => ease(v, targets.signals[l][i][j]))));
    if (learning < 1) {
      learning = still.matches ? 1 : Math.min(1, learning + ms / LEARN_MS);
      weights = to.map((rows, l) => rows.map((row, i) => row.map((w, j) => from[l][i][j] + (w - from[l][i][j]) * learning)));
      pictures = [];
      moving = true;
    }
    if (places) {
      const move = easing(MOVE_MS, 0.2);
      places = places.map((column, c) => column.map((spot, i) => spot.map((v, k) => move(v, layout.places[c][i][k]))));
      arrived = easing(MOVE_MS * 1.5, 0.01)(arrived, 1);
    }
    return moving && !still.matches;
  }

  // Names. Only the inputs and the outputs have one of their own.
  const lastLayer = () => sizes.length - 1;
  const namesOf = (layer) => (layer === 0 ? labels.inputs : layer === lastLayer() ? labels.outputs : null);
  const layerName = (layer) => (layer === 0 ? t('Inputs') : layer === lastLayer() ? t('Outputs') : t('Layer {n}', { n: layer }));
  const nameOf = (layer, neuron) => {
    const name = namesOf(layer)?.[neuron];
    return name === undefined ? t('Neuron {n}', { n: neuron + 1 }) : t(name);
  };

  const pen = (size, family = text, weight = 400) => (ctx.font = `${weight} ${size}px ${family}`);
  const measure = (words, size) => {
    pen(size);
    return Math.max(0, ...words.map((word) => ctx.measureText(word).width));
  };
  const everyName = (layer) => Array.from({ length: sizes[layer] }, (_, i) => nameOf(layer, i));
  let ample = 0; // the width that lets names and neurons grow: none when the layers would be too close to each other
  const textSize = (gap) => lettersFor(gap, ample);
  const beside = (size) => Math.max(18, size / 2 + 9); // from the middle of a neuron to its name

  function arrange(w, h) {
    const wanted = [w, h, where?.layer, where?.neuron, labels.inputs, sizes, learning === 1].join();
    if (wanted === shape) return;
    const resized = !places || !shape.startsWith([w, h, ''].join());
    shape = wanted;
    ample = w;
    if (!where) {
      const room = h - 48;
      const aside = (layer) => measure(everyName(layer), textSize(room / sizes[layer])) + beside(blockFor(room / sizes[layer], ample)) + 6;
      ample = w;
      if ((w - aside(0) - aside(lastLayer())) / (sizes.length - 1) < 100) ample = 0;
      const left = aside(0);
      const right = w - aside(lastLayer());
      // On a phone, the names of a few outputs go above their neurons, which leaves the room to the network.
      const above = (right - left) / (sizes.length - 1) < 60 && room / sizes.at(-1) >= 56; // and a line above the first
      layout = { ...whole(sizes, ample, h, left, above ? w - 18 : right, labels.families), above };
    } else if (where.neuron === undefined) {
      const named = namesOf(where.layer);
      layout = layerView(sizes, w, h, where.layer, named ? measure(everyName(where.layer), textSize(56)) + 60 : 0);
    } else {
      const { layer, neuron } = where;
      // On a phone, the numbers after the neuron leave their place to the names: the color of the links says enough.
      const narrow = w < 440;
      const digits = measure(['−00.00'], closeSize(56)) + 6;
      const side = (c, most, numbers) => (sizes[c] ? Math.min(measure(everyName(c), closeSize(56)) + 26 + numbers, w * most) : w * 0.12);
      const x = { before: side(layer - 1, narrow ? 0.47 : 0.38, digits), after: w - side(layer + 1, narrow ? 0.27 : 0.38, narrow ? 0 : digits) };
      x.middle = (x.before + x.after) / 2;
      layout = { narrow, ...neuronView(sizes, w, h, where, { before: to[layer - 1]?.map((row) => row[neuron]), after: to[layer]?.[neuron] }, x) };
    }
    if (resized) places = layout.places;
  }

  const closeSize = (gap) => Math.min(gap * 0.8, Math.max(14, textSize(gap) - 2)); // in the lists around a neuron

  // The weights a neuron listens with, one square for each neuron before it: its picture, like the filters of Digits.
  function pictureOf(layer, neuron) {
    pictures[layer] ??= [];
    return (pictures[layer][neuron] ??= draw());
    function draw() {
      const heard = weights[layer - 1].map((row) => row[neuron]);
      const top = largest([heard]);
      const side = Math.ceil(Math.sqrt(heard.length));
      const picture = document.createElement('canvas');
      picture.width = picture.height = side * 8;
      const brush = picture.getContext('2d');
      heard.forEach((weight, i) => {
        brush.fillStyle = shade('neuron', weight / top);
        brush.fillRect((i % side) * 8, Math.floor(i / side) * 8, 7, 7);
      });
      return picture;
    }
  }

  // Links, the strongest on top. In the whole network the mouse leaves only those of the neuron it points at.
  function drawLinks() {
    const glow = Math.sin(Math.PI * learning); // rises then falls while the weights change
    const zoomed = where?.neuron !== undefined;
    const only = zoomed ? where : pointed?.neuron !== undefined ? pointed : null;
    if (where && !only) return;
    const wide = linkWidth(sizes);
    const strands = Array.from({ length: SHADES + 1 }, () => [[], []]);
    weights.forEach((rows, l) => {
      if (only && l !== only.layer && l !== only.layer - 1) return;
      const top = largest(rows);
      const mine = (i, j) => !only || (l === only.layer ? i : j) === only.neuron;
      // The links of a single neuron are compared with each other, not with the whole layer.
      const most = only ? Math.max(1e-6, ...signals[l].flatMap((row, i) => row.filter((_, j) => mine(i, j)).map(Math.abs))) : 1;
      rows.forEach((row, i) => row.forEach((weight, j) => {
        if (!mine(i, j) || places[l][i][2] < 1 || places[l + 1][j][2] < 1) return;
        const signal = signals[l][i][j] / most;
        const changing = glow * change[l][i][j];
        const light = Math.max(Math.abs(signal), changing);
        if (!only && light < 0.12 / wide && Math.abs(weight) / top < 0.4 / wide) return;
        strands[Math.round(SHADES * Math.min(1, light))][changing <= Math.abs(signal) && signal < 0 ? 1 : 0].push([places[l][i], places[l + 1][j]]);
      }));
    });
    ctx.globalAlpha = 1;
    strands.forEach((pair, n) => pair.forEach((links, against) => {
      if (!links.length) return;
      ctx.strokeStyle = tint.link[against][n];
      ctx.lineWidth = 0.7 * wide + (zoomed ? 6 : 3 * wide) * (n / SHADES) ** 1.5;
      ctx.beginPath();
      for (const [a, b] of links) {
        ctx.moveTo(a[0] + a[2] / 2 + 1, a[1]);
        ctx.lineTo(b[0] - b[2] / 2 - 1, b[1]);
      }
      ctx.stroke();
    }));
  }

  // A neuron is a small block that rises and lights up.
  function drawNeuron(c, i) {
    const [x, y, size] = places[c][i];
    if (size < 1) return;
    const light = neurons[c][i];
    const half = size / 2;
    const rise = size * (0.05 + 0.13 * Math.abs(light));
    ctx.fillStyle = back; // keeps the neurons apart from the lines behind them
    ctx.fillRect(x - half - 1, y - half - rise - 1, size + 2, size + rise + 2);
    ctx.fillStyle = shade('side', light);
    ctx.fillRect(x - half, y - half, size, size);
    ctx.fillStyle = shade('neuron', light);
    ctx.fillRect(x - half, y - half - rise, size, size);
    if (where?.layer === c && c && where.neuron === undefined && !namesOf(c) && size > 20) {
      const edge = size * 0.1;
      ctx.fillStyle = back;
      ctx.fillRect(x - half + edge, y - half - rise + edge, size - 2 * edge, size - 2 * edge);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(pictureOf(c, i), x - half + edge + 1, y - half - rise + edge + 1, size - 2 * edge - 2, size - 2 * edge - 2);
    }
    if (pointed?.layer === c && (pointed.neuron === i || (pointed.neuron === undefined && !where))) {
      ctx.strokeStyle = white;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - half - 1, y - half - rise - 1, size + 2, size + rise + 2);
    }
  }

  function write(words, x, y, { size = 15, align = 'left', color = white, alpha = 1, room, family, weight, apart } = {}) {
    pen(size, family, weight);
    ctx.textAlign = align;
    ctx.globalAlpha = alpha * arrived;
    if (apart) { // from the lines behind it
      ctx.strokeStyle = back;
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeText(words, x, y, room);
    }
    ctx.fillStyle = color;
    ctx.fillText(words, x, y, room);
  }

  // Flat, with a small green square, like every button of the site. x: its left side.
  function button(words, x, y, go, square = true) {
    pen(15, display, 650);
    const w = ctx.measureText(words).width + (square ? 34 : 21);
    const over = pointed && go && pointed.layer === go.layer && pointed.neuron === undefined;
    ctx.globalAlpha = arrived;
    ctx.fillStyle = over ? mix(night, mist, 0.2) : night;
    ctx.fillRect(x, y, w, 30);
    ctx.fillStyle = sun;
    if (square) ctx.fillRect(x + 11, y + 12, 7, 7);
    write(words, x + (square ? 24 : 10.5), y + 16, { family: display, weight: 650, color: mist });
    buttons.push({ x, y, w, h: 30, go });
    return x + w;
  }

  function drawWhole(w, h) {
    const { above, lane, gaps } = layout;
    const label = (c, x, align) => everyName(c).forEach((name, i) => {
      const spot = layout.places[c][i];
      const up = above && c;
      write(name, x, spot[1] - (up ? spot[2] * 0.7 + 10 : 0), { size: textSize(gaps[c]), align, alpha: 0.72 + 0.28 * Math.abs(neurons[c][i]), apart: up });
    });
    label(0, layout.places[0][0][0] - beside(layout.places[0][0][2]), 'right');
    label(lastLayer(), above ? w : layout.places.at(-1)[0][0] + beside(layout.places.at(-1)[0][2]), above ? 'right' : 'left');
    drawNear(h);
    // The layers, to look at one closer: each button under its layer, or one after the other when they do not all fit there.
    const names = sizes.map((size, c) => (c && c < lastLayer() ? (lane > 104 ? t('{n} neurons', { n: size }) : String(size)) : layerName(c)));
    pen(15, display, 650);
    const wide = names.map((name) => ctx.measureText(name).width + 34);
    const middle = (c) => layout.places[0][0][0] + lane * c;
    let starts = wide.map((size, c) => (c === 0 ? middle(0) + 12 - size : c < lastLayer() ? middle(c) - size / 2 : w - size));
    const fits = starts.every((x, c) => x >= 0 && (!c || x >= starts[c - 1] + wide[c - 1] + 6));
    if (!fits) {
      const square = wide.reduce((a, b) => a + b, 6 * lastLayer()) <= w ? 0 : 13; // no room for the green squares
      const free = (w - wide.reduce((all, size) => all + size - square, 0)) / lastLayer();
      let x = 0;
      starts = wide.map((size) => (x += size - square + free) - (size - square + free));
      names.forEach((name, c) => button(name, starts[c], h - 32, { layer: c }, !square));
    } else names.forEach((name, c) => button(name, starts[c], h - 32, { layer: c }));
  }

  // Many inputs have small names: the family that is pointed at comes closer, over the others.
  function drawNear(h) {
    const { places: spots, gaps } = layout;
    near = null;
    if (pointed?.layer !== 0 || pointed.neuron === undefined || textSize(gaps[0]) >= 14) return;
    let [first, count] = [0, 0];
    for (const size of labels.families ?? [sizes[0]]) {
      [first, count] = [first + count, size];
      if (pointed.neuron < first + count) break;
    }
    const line = Math.min(20, (h - 48) / count);
    const size = Math.min(15, line * 0.8);
    const names = everyName(0).slice(first, first + count);
    const x = Math.max(spots[0][0][0], measure(names, size) + 32); // of the neurons
    const middle = (spots[0][first][1] + spots[0][first + count - 1][1]) / 2;
    const tall = line * count + 12;
    near = { x: 0, y: Math.max(1, Math.min(h - 41 - tall, middle - tall / 2)), w: x + 14, h: tall, line, first, count };
    ctx.globalAlpha = arrived;
    ctx.fillStyle = back;
    ctx.fillRect(1, near.y, near.w, tall);
    ctx.strokeStyle = mix(night, mist, 0.3);
    ctx.lineWidth = 1;
    ctx.strokeRect(1.5, near.y + 0.5, near.w - 1, tall - 1);
    names.forEach((name, n) => {
      const y = near.y + 6 + line * (n + 0.5);
      const mine = pointed.neuron === first + n;
      const light = neurons[0][first + n];
      ctx.globalAlpha = arrived;
      ctx.fillStyle = shade('neuron', light);
      ctx.fillRect(x - 6, y - 6, 12, 12);
      write(name, x - 16, y, { size, align: 'right', color: mine ? sun : white, alpha: mine ? 1 : 0.8 + 0.2 * Math.abs(light) });
    });
  }

  function drawLayer(w) {
    const { layer } = where;
    const end = button(t('Whole network'), 0, 0, null);
    write(namesOf(layer) ? layerName(layer) : `${layerName(layer)}, ${t('{n} neurons', { n: sizes[layer] })}`, w, 16, { align: 'right', room: w - end - 12 });
    const [wide, tall] = layout.cell;
    layout.places[layer].forEach(([x, y, size], i) => {
      const value = values ? plain(values[layer][i]) : '';
      if (!namesOf(layer)) return void (size > 26 && write(value, x, y + size / 2 + Math.min(11, size * 0.17), { size: Math.min(14, size * 0.26), align: 'center', alpha: 0.72 + 0.28 * Math.abs(neurons[layer][i]) }));
      const font = textSize(tall * 0.9);
      const from = x + size / 2 + 8;
      const numbers = measure(['−00.00'], font);
      write(value, from, y, { size: font, color: sun });
      write(nameOf(layer, i), from + numbers + 8, y, { size: font, room: wide - size - numbers - 24 });
    });
  }

  function drawCloser(w, h) {
    const { layer, neuron } = where;
    const end = button(t('Whole network'), 0, 0, null);
    button(layerName(layer), end + 6, 0, { layer });
    const list = (name, c, sent) => {
      if (!layout[name]) return;
      const { shown, gap } = layout[name];
      const [way, align] = name === 'before' ? [-1, 'right'] : [1, 'left'];
      const size = closeSize(gap);
      const numbers = measure(['−00.00'], size);
      for (const i of shown) {
        const [x, y, side] = layout.places[c][i];
        const edge = x + way * (side / 2 + 8);
        const counted = flow && (way < 0 || !layout.narrow);
        if (counted) write(signed(sent(i)), edge, y, { size, align, color: sent(i) >= 0.005 ? sun : white, alpha: Math.abs(sent(i)) < 0.005 ? 0.5 : 1 });
        const start = counted ? edge + way * (numbers + 6) : edge;
        write(nameOf(c, i), start, y, { size, align, alpha: 0.72 + 0.28 * Math.abs(neurons[c][i]), room: Math.max(10, name === 'before' ? start : w - start) });
      }
      const hidden = sizes[c] - shown.length;
      if (hidden) write(t('{n} weaker links', { n: hidden }), name === 'before' ? 0 : w, h - 10, { size: 13, align: name === 'before' ? 'left' : 'right', alpha: 0.72 });
    };
    list('before', layer - 1, (i) => flow[layer - 1][i][neuron]);
    list('after', layer + 1, (j) => flow[layer][neuron][j]);

    const [x, y, size] = layout.places[layer][neuron];
    const free = (layout.after ? layout.places[layer + 1][layout.after.shown[0]][0] : w) - (layout.before ? layout.places[layer - 1][layout.before.shown[0]][0] : 0) - 24; // between the two lists
    const middle = { align: 'center', apart: true, room: free };
    write(nameOf(layer, neuron), x, y - size * 0.7 - 14, { ...middle, size: 17, weight: 700 });
    if (!values) return;
    const lines = [];
    if (layer) {
      const linear = model.layers.indexOf(linears(model)[layer - 1]);
      const bias = model.layers[linear].bias?.[neuron] ?? 0;
      const sum = flow[layer - 1].reduce((all, row) => all + row[neuron], bias);
      lines.push([t('Bias'), signed(bias)], [t('Sum'), signed(sum)]);
      const after = model.layers[linear + 1];
      if (after?.type === 'Activation') lines.push([after.name, signed(values[layer][neuron])]);
    }
    write(plain(values[layer][neuron]), x, y + size / 2 + 26, { ...middle, size: 28, family: display, weight: 800, color: values[layer][neuron] < 0 ? white : sun });
    lines.forEach(([name, value], n) => write(`${name} ${value}`, x, y + size / 2 + 56 + 20 * n, { ...middle, size: 14 }));
  }

  function paint() {
    const ratio = devicePixelRatio;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return; // hidden: painted again once it has a size
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.textBaseline = 'middle';
    arrange(w, h);
    drawLinks();
    // The frame shows that the columns of a folded layer are one layer.
    if (!where) {
      ctx.globalAlpha = arrived;
      ctx.strokeStyle = mix(night, mist, 0.3);
      ctx.lineWidth = 1;
      layout.folds.forEach((columns, c) => {
        if (columns === 1) return;
        const [[x, y], gap] = [layout.places[c][0], layout.gaps[c]];
        ctx.strokeRect(x - gap / 2 - 1, y - gap / 2 - 2, columns * gap + 2, layout.rows[c] * gap + 3);
      });
    }
    ctx.globalAlpha = 1;
    neurons.forEach((column, c) => column.forEach((_, i) => drawNeuron(c, i)));
    buttons = [];
    near = null;
    if (!where) drawWhole(w, h);
    else if (where.neuron === undefined) drawLayer(w);
    else drawCloser(w, h);
    ctx.globalAlpha = 1;
  }

  function tick(now) {
    frame = 0;
    const ms = Math.min(100, Math.max(0, now - last));
    last = now;
    if (canvas.clientWidth && canvas.clientHeight) {
      ctx.textBaseline = 'middle';
      arrange(canvas.clientWidth, canvas.clientHeight);
    }
    const moving = advance(ms);
    paint();
    if (moving && visible) frame = requestAnimationFrame(tick); // not wake(): it would restart the clock at each frame of a slow computer
  }

  function wake() {
    if (frame || !visible) return;
    if (performance.now() - last > 100) last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function go(next) {
    where = next;
    pointed = null;
    arrived = 0;
    canvas.style.cursor = '';
    wake();
  }

  // What is under a point of the canvas: { go } for a button, { layer, neuron } for a neuron, null for nothing.
  function under({ offsetX: x, offsetY: y, pointerType }) {
    const button = buttons.find((one) => x >= one.x && x <= one.x + one.w && y >= one.y - 4 && y <= one.y + one.h + 4);
    if (button) return { go: button.go };
    if (!layout) return null;
    if (near && x <= near.w && y >= near.y && y < near.y + near.h) {
      return { layer: 0, neuron: near.first + Math.max(0, Math.min(near.count - 1, Math.floor((y - near.y - 6) / near.line))) };
    }
    let best = null;
    let nearest = Infinity;
    layout.places.forEach((column, layer) => column.forEach(([px, py, size], neuron) => {
      if (size < 1) return;
      // The names are part of their neurons.
      const named = where?.neuron !== undefined ? (layer < where.layer ? x < px : layer > where.layer && x > px)
        : where ? layer === where.layer && namesOf(layer) && x > px && x < px + layout.cell[0] - size
          : layer === 0 ? x < px : layer === lastLayer() && !layout.above && x > px;
      const [dx, dy] = [named ? 0 : Math.abs(x - px), Math.abs(y - py)];
      const reach = Math.max(size / 2 + 3, pointerType === 'touch' ? 22 : 9);
      if (dx <= reach && dy <= reach && dx + dy < nearest) {
        nearest = dx + dy;
        best = { layer, neuron };
      }
    }));
    // Small names: a finger first brings their family closer.
    if (best?.layer === 0 && pointerType === 'touch' && !where && textSize(layout.gaps[0]) < 14) return { closer: best };
    // A finger is too large for the small neurons of a layer: it opens the layer, where they are bigger.
    if (best && pointerType === 'touch' && !where && layout.gaps[best.layer] < 30) return { go: { layer: best.layer } };
    if (best && where && where.neuron === undefined && best.layer !== where.layer) return { go: { layer: best.layer } };
    if (best && best.layer === where?.layer && best.neuron === where.neuron) return { go: { layer: best.layer } };
    return best;
  }

  const said = document.createElement('div'); // read aloud to those who do not see the drawing
  said.setAttribute('aria-live', 'polite');
  canvas.append(said);
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application'); // the arrows move in the network
  const say = (spot) => {
    if (!spot) said.textContent = t('Whole network');
    else if (spot.neuron === undefined) said.textContent = layerName(spot.layer);
    else said.textContent = `${layerName(spot.layer)}, ${nameOf(spot.layer, spot.neuron)}${values ? ` ${plain(values[spot.layer][spot.neuron])}` : ''}`;
  };

  canvas.addEventListener('mousedown', (event) => event.preventDefault()); // the keyboard stays with the game
  canvas.addEventListener('click', (event) => {
    const hit = under(event);
    if (!hit || hit.closer) {
      pointed = hit?.closer ?? null;
      return wake();
    }
    go('go' in hit ? hit.go : hit);
    canvas.dispatchEvent(new Event('look', { bubbles: true })); // the game may have to come back in sight: see marks.js
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    const hit = under(event);
    canvas.style.cursor = hit ? 'pointer' : '';
    const next = hit && 'go' in hit ? hit.go : hit;
    if (next?.layer === pointed?.layer && next?.neuron === pointed?.neuron) return;
    pointed = next;
    wake();
  });
  for (const end of ['pointerleave', 'blur']) canvas.addEventListener(end, (event) => {
    if (event.pointerType === 'touch') return; // a finger that is lifted leaves the names it brought closer
    pointed = null;
    wake();
  });
  canvas.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    const at = where?.neuron !== undefined ? where : pointed ?? where;
    if (step) {
      const layer = Math.max(0, Math.min(lastLayer(), at ? at.layer + step[0] : 0));
      const neuron = at?.neuron === undefined ? 0 : Math.max(0, Math.min(sizes[layer] - 1, at.neuron + step[1]));
      if (where?.neuron !== undefined) go({ layer, neuron });
      else if (where && layer !== where.layer) go({ layer });
      else pointed = { layer, neuron };
      say(where?.neuron !== undefined ? where : pointed ?? where);
    } else if (event.key === 'Enter' && pointed) {
      go(pointed);
      say(where);
    } else if (event.key === 'Escape' && where) {
      go(where.neuron === undefined ? null : { layer: where.layer });
      say(where);
    } else return;
    event.preventDefault();
    event.stopPropagation(); // not for the game
    wake();
  });

  new ResizeObserver(wake).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  }).observe(canvas);
  document.fonts.ready.then(() => {
    shape = ''; // the names have another width
    wake();
  });

  return {
    canvas,
    focus() {
      const spot = pointed?.neuron !== undefined ? pointed : where;
      if (!values || spot?.neuron === undefined || !namesOf(spot.layer)) return null;
      const { layer, neuron: index } = spot;
      return { output: layer > 0, index, name: namesOf(layer)[index], value: values[layer][index], seen: input };
    },
    draw(newInput, action) {
      input = newInput.map(Number);
      chosen = action;
      aim();
      wake();
    },
    setModel(newModel) {
      const next = copyWeights(newModel);
      model = newModel;
      if (String(sizesOf(next)) !== String(sizes)) {
        if (input?.length !== next[0].length) input = null; // wait for a draw that fits the new inputs
        place(next);
        aim();
        wake();
        return;
      }
      from = weights;
      to = next;
      change = to.map((rows, l) => {
        const moves = rows.map((row, i) => row.map((w, j) => Math.abs(w - from[l][i][j])));
        const top = largest(moves);
        return moves.map((row) => row.map((v) => (v / top) ** 2));
      });
      learning = 0;
      aim();
      wake();
    },
  };
}
