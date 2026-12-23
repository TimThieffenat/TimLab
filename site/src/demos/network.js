// Draws a network exported by NeuroTrain and lights it up as it works.
//
//   const view = createNetworkView(canvas, model, { inputs: ['Ball x', ...], outputs: ['Stay', ...] });
//   view.draw(input, action);  // at every move: light follows what the network sees and decides
//                              // leave action out when the outputs all act at once
//   view.setModel(model);      // another point in the training: the weights that change light up
//                              // a network of another size simply takes its place
import { t } from '../translate.js';
import { predict } from './neurotrain.js';

const EASE_MS = 160; // light fades in and out instead of flashing at every move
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
const zeros = (weights) => weights.map((layer) => layer.map((row) => row.map(() => 0)));
const largest = (rows) => Math.max(1e-6, ...rows.flat().map(Math.abs));

export function createNetworkView(canvas, model, labels) {
  const css = getComputedStyle(document.documentElement);
  const [push, hold, dim, back, frameColor] = ['--sun', '--apple', '--steel', '--ink', '--night'].map((name) => css.getPropertyValue(name).trim());
  const rest = `color-mix(in oklab, ${dim} 85%, ${back})`; // a neuron at rest
  const font = css.getPropertyValue('--text').trim();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const ctx = canvas.getContext('2d');

  let weights; // what is drawn: moves from one model to the next
  let from;
  let to;
  let change; // how much each weight is changing, 0 to 1
  let learning; // 0 when a new model arrives, 1 once its weights are in place
  let sizes;
  let neurons; // light of each neuron, 0 to 1
  let signals; // light of each connection, -1 to 1
  let targets;
  let input = null;
  let chosen = -1;
  let last = 0;
  let frame = 0;
  let visible = true;

  const sizesOf = (layers) => [layers[0].length, ...layers.map((layer) => layer[0].length)];

  function place(newWeights) {
    weights = from = to = newWeights;
    change = zeros(weights);
    learning = 1;
    sizes = sizesOf(weights);
    neurons = sizes.map((size) => Array(size).fill(0));
    signals = zeros(weights);
    targets = { neurons, signals };
  }
  place(copyWeights(model));

  function aim() {
    if (!input) return;
    const columns = activations(model, input);
    const flow = linears(model).map((layer, l) => layer.weight.map((row, i) => row.map((w) => w * columns[l][i])));
    targets = {
      neurons: columns.map((values, c) => {
        // Without a chosen move, every output counts, such as the joints of a walker.
        if (c === columns.length - 1) return values.map((v, i) => (chosen === undefined ? Math.min(1, Math.abs(v)) : Number(i === chosen)));
        const top = Math.max(1e-6, ...values.map(Math.abs));
        return values.map((v) => Math.abs(v) / (c ? top : Math.max(1, top)));
      }),
      signals: flow.map((rows) => {
        const top = largest(rows);
        return rows.map((row) => row.map((v) => v / top));
      }),
    };
  }

  function advance(ms) {
    const part = still.matches ? 1 : 1 - Math.exp(-ms / EASE_MS);
    let moving = false;
    const ease = (value, target) => {
      if (Math.abs(target - value) < 0.004) return target;
      moving = true;
      return value + (target - value) * part;
    };
    neurons = neurons.map((column, c) => column.map((v, i) => ease(v, targets.neurons[c][i])));
    signals = signals.map((rows, l) => rows.map((row, i) => row.map((v, j) => ease(v, targets.signals[l][i][j]))));
    if (learning < 1) {
      learning = still.matches ? 1 : Math.min(1, learning + ms / LEARN_MS);
      weights = to.map((rows, l) => rows.map((row, i) => row.map((w, j) => from[l][i][j] + (w - from[l][i][j]) * learning)));
      moving = true;
    }
    return moving && !still.matches;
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
    const bottom = h - 26; // room for the name of the hidden layers
    const textSize = (names) => Math.max(9, Math.min(15, (bottom - 8) / names.length)); // many names: smaller, so they do not overlap
    const widest = (names) => {
      ctx.font = `${textSize(names)}px ${font}`;
      return Math.max(...names.map((name) => ctx.measureText(t(name)).width));
    };
    const left = widest(labels.inputs) + 20;
    const beside = w - widest(labels.outputs) - 20;
    // On a phone, the names of a few outputs go above their neurons, which leaves the room to the network.
    const above = (beside - left) / (sizes.length - 1) < 60 && (bottom - 8) / labels.outputs.length >= 40;
    const right = above ? w - 12 : beside;
    const lane = (right - left) / (sizes.length - 1); // between two layers
    // A big layer is folded into a block of several columns, so that each neuron stays visible.
    const wanted = lane < 150 ? 13 : 22;
    const folds = sizes.map((size, c) => (c ? Math.max(1, Math.ceil((size * wanted) / (bottom - 8))) : 1)); // each input stays level with its name
    const rows = sizes.map((size, c) => Math.ceil(size / folds[c]));
    const gaps = rows.map((count) => Math.min(44, (bottom - 8) / count));
    const at = (c, i) => [
      left + lane * c + ((i % folds[c]) - (folds[c] - 1) / 2) * gaps[c],
      bottom / 2 + (Math.floor(i / folds[c]) - (rows[c] - 1) / 2) * gaps[c],
    ];

    const glow = Math.sin(Math.PI * learning); // rises then falls while the weights change
    weights.forEach((layer, l) => {
      const top = largest(layer);
      layer.forEach((row, i) => row.forEach((weight, j) => {
        const strength = Math.abs(weight) / top;
        const signal = signals[l][i][j];
        const changing = glow * change[l][i][j];
        const light = Math.max(signal ** 2, changing);
        if (light < 0.02 && strength < 0.15) return;
        const lit = light >= 0.02;
        ctx.strokeStyle = !lit ? dim : changing > signal ** 2 || signal > 0 ? push : hold;
        ctx.globalAlpha = lit ? Math.min(0.85, 0.12 + 0.75 * light) : 0.22 * strength;
        ctx.lineWidth = lit ? 0.5 + 1.5 * light : 0.6;
        ctx.beginPath();
        ctx.moveTo(...at(l, i));
        ctx.lineTo(...at(l + 1, j));
        ctx.stroke();
      }));
    });

    // The frame shows that the columns of a folded layer are one layer.
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = frameColor;
    folds.forEach((columns, c) => {
      if (columns === 1) return;
      const [x, y] = at(c, 0);
      const half = gaps[c] / 2;
      ctx.fillRect(x - half, y - half, columns * gaps[c], rows[c] * gaps[c]);
    });

    neurons.forEach((column, c) => column.forEach((light, i) => {
      const [x, y] = at(c, i);
      const radius = Math.min(9, gaps[c] * 0.4) * (0.8 + 0.2 * light);
      ctx.globalAlpha = 1;
      ctx.fillStyle = `color-mix(in oklab, ${push} ${Math.round(light * 100)}%, ${rest})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = back; // keeps the neurons apart from the lines behind them
      ctx.lineWidth = Math.min(2, gaps[c] * 0.12);
      ctx.stroke();
    }));

    const write = (names, c, align, x) => {
      ctx.textAlign = align;
      ctx.font = `${textSize(names)}px ${font}`;
      names.forEach((name, i) => {
        ctx.globalAlpha = 0.72 + 0.28 * neurons[c][i];
        ctx.fillStyle = hold;
        const y = at(c, i)[1] - (above && c ? 20 : 0);
        if (above && c) { // apart from the lines behind it
          ctx.strokeStyle = back;
          ctx.lineWidth = 4;
          ctx.strokeText(t(name), x, y);
        }
        ctx.fillText(t(name), x, y);
      });
    };
    write(labels.inputs, 0, 'right', left - 14);
    write(labels.outputs, sizes.length - 1, above ? 'right' : 'left', above ? w : right + 14);
    ctx.globalAlpha = 1;
    ctx.fillStyle = hold;
    ctx.textAlign = 'center';
    ctx.font = `15px ${font}`;
    for (let c = 1; c < sizes.length - 1; c++) ctx.fillText(lane > 90 ? t('{n} neurons', { n: sizes[c] }) : sizes[c], left + lane * c, h - 10);
  }

  function tick(now) {
    frame = 0;
    const moving = advance(Math.min(100, Math.max(0, now - last)));
    last = now;
    paint();
    if (moving && visible) frame = requestAnimationFrame(tick); // not wake(): it would restart the clock at each frame of a slow computer
  }

  function wake() {
    if (frame || !visible) return;
    if (performance.now() - last > 100) last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  new ResizeObserver(wake).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  }).observe(canvas);
  document.fonts.ready.then(wake);

  return {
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
