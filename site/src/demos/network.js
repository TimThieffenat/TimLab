// Draws a network exported by NeuroTrain and lights it up as it works.
//
//   const view = createNetworkView(canvas, model, { inputs: ['Ball x', ...], outputs: ['Stay', ...] });
//   view.draw(input, action);  // at every move: light follows what the network sees and decides
//   view.setModel(model);      // another point in the training: the weights that change light up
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
  const [push, hold, dim] = ['--sun', '--apple', '--steel'].map((name) => css.getPropertyValue(name).trim());
  const font = css.getPropertyValue('--text').trim();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const ctx = canvas.getContext('2d');

  let weights = copyWeights(model); // what is drawn: moves from one model to the next
  let from = weights;
  let to = weights;
  let change = zeros(weights); // how much each weight is changing, 0 to 1
  let learning = 1; // 0 when a new model arrives, 1 once its weights are in place
  let sizes = [weights[0].length, ...weights.map((layer) => layer[0].length)];
  let neurons = sizes.map((size) => Array(size).fill(0)); // light of each neuron, 0 to 1
  let signals = zeros(weights); // light of each connection, -1 to 1
  let targets = { neurons, signals };
  let input = null;
  let chosen = -1;
  let last = 0;
  let frame = 0;
  let visible = true;

  function aim() {
    if (!input) return;
    const columns = activations(model, input);
    const flow = linears(model).map((layer, l) => layer.weight.map((row, i) => row.map((w) => w * columns[l][i])));
    targets = {
      neurons: columns.map((values, c) => {
        if (c === columns.length - 1) return values.map((_, i) => Number(i === chosen));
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
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.font = `15px ${font}`;
    ctx.textBaseline = 'middle';
    const widest = (names) => Math.max(...names.map((name) => ctx.measureText(name).width));
    const left = widest(labels.inputs) + 20;
    const right = w - widest(labels.outputs) - 20;
    const place = (c, i) => {
      const gap = Math.min(44, (h - 16) / sizes[c]);
      // A long column zigzags so that its neurons do not overlap.
      const shift = gap < 14 ? (i % 2 ? 6 : -6) : 0;
      return [left + ((right - left) * c) / (sizes.length - 1) + shift, h / 2 + (i - (sizes[c] - 1) / 2) * gap];
    };

    const glow = Math.sin(Math.PI * learning); // rises then falls while the weights change
    weights.forEach((rows, l) => {
      const top = largest(rows);
      rows.forEach((row, i) => row.forEach((weight, j) => {
        const strength = Math.abs(weight) / top;
        const signal = signals[l][i][j];
        const changing = glow * change[l][i][j];
        const light = Math.max(signal ** 2, changing);
        if (light < 0.02 && strength < 0.15) return;
        const lit = light >= 0.02;
        ctx.strokeStyle = !lit ? dim : changing > signal ** 2 || signal > 0 ? push : hold;
        ctx.globalAlpha = lit ? Math.min(1, 0.15 + light) : 0.22 * strength;
        ctx.lineWidth = lit ? 0.6 + 2 * light : 0.6;
        ctx.beginPath();
        ctx.moveTo(...place(l, i));
        ctx.lineTo(...place(l + 1, j));
        ctx.stroke();
      }));
    });

    neurons.forEach((column, c) => column.forEach((light, i) => {
      const [x, y] = place(c, i);
      const radius = Math.min(8, Math.max(3, (h / sizes[c]) * 0.3));
      ctx.globalAlpha = 1;
      ctx.fillStyle = `color-mix(in oklab, ${push} ${Math.round(light * 100)}%, ${dim})`;
      ctx.beginPath();
      ctx.arc(x, y, radius * (0.75 + 0.35 * light), 0, 2 * Math.PI);
      ctx.fill();
    }));

    const write = (names, c, align, x) => {
      ctx.textAlign = align;
      names.forEach((name, i) => {
        ctx.globalAlpha = 0.72 + 0.28 * neurons[c][i];
        ctx.fillStyle = hold;
        ctx.fillText(name, x, place(c, i)[1]);
      });
    };
    write(labels.inputs, 0, 'right', left - 14);
    write(labels.outputs, sizes.length - 1, 'left', right + 14);
    ctx.globalAlpha = 1;
  }

  function tick(now) {
    frame = 0;
    const moving = advance(Math.min(100, now - last));
    last = now;
    paint();
    if (moving) wake();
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
      const newSizes = [next[0].length, ...next.map((layer) => layer[0].length)];
      if (String(newSizes) !== String(sizes)) throw new Error(`Network of ${newSizes} neurons, expected ${sizes}`);
      model = newModel;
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
