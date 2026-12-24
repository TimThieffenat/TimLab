// Draws one measure, as one or several lines that the visitor can explore with the pointer or the arrow keys.
import { number } from '../translate.js';
import { say, stepOf } from './measures.js';

const NS = 'http://www.w3.org/2000/svg';
const DRAW_MS = 1100;

// Round numbers from 0 to at least top.
export function ticks(top, wanted = 4) {
  const rough = top / wanted;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * unit).find((n) => n >= rough);
  return Array.from({ length: Math.ceil(top / step - 1e-9) + 1 }, (_, i) => Number((i * step).toPrecision(12)));
}

export function createPlot(svg, onPoint) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let measure;
  let place; // point of the data to point of the drawing
  let cursor; // drawn over the point being read
  let at = null; // its index in the lines
  let drawn = false;

  const add = (name, attributes, text) => {
    const node = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    svg.append(node);
    return node;
  };
  const path = (points) => points.map((point, i) => `${i ? 'L' : 'M'}${place(point).map((n) => n.toFixed(1)).join(' ')}`).join('');

  function draw(animate) {
    const { clientWidth: w, clientHeight: h } = svg;
    if (!w || !h || !measure) return;
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const { lines, noise, moments } = measure;
    const levels = ticks(Math.max(...lines.flat().concat(noise).map(([, y]) => y)));
    const digits = Math.max(measure.digits, ...levels.map((n) => (String(n).split('.')[1] ?? '').length));
    const names = levels.map((n) => say(n, { ...measure, digits: n ? digits : 0 }));
    const [left, right, top, bottom] = [Math.max(...names.map((name) => name.length)) * 10 + 18, w - 16, 52, h - 56];
    const last = lines[0].at(-1)[0];
    place = ([x, y]) => [left + (x / last) * (right - left), bottom - (y / levels.at(-1)) * (bottom - top)];

    levels.forEach((level, i) => {
      const y = place([0, level])[1];
      add('line', { class: 'grid', x1: left, x2: right, y1: y, y2: y });
      add('text', { x: left - 10, y, 'text-anchor': 'end', 'dominant-baseline': 'central' }, names[i]);
    });
    for (const x of ticks(last, w < 500 ? 3 : 6)) {
      if (x <= last) add('text', { x: place([x, 0])[0], y: bottom + 24, 'text-anchor': x === last ? 'end' : 'middle' }, number(x));
    }
    add('text', { class: 'axis', x: (left + right) / 2, y: h - 8, 'text-anchor': 'middle' }, measure.xName);
    add('text', { class: 'axis', x: 0, y: 16 }, measure.unit ? `${measure.name} (${measure.unit})` : measure.name);

    if (noise.length) add('path', { class: 'noise', d: path(noise) });
    lines.forEach((line, i) => {
      const curve = add('path', { class: `curve ${lines.length > 1 ? `line-${stepOf(i, lines.length)}` : ''}`, d: path(line) });
      if (!animate || still.matches) return;
      const length = curve.getTotalLength();
      curve.animate({ strokeDasharray: [`0 ${length}`, `${length} 0`] }, { duration: DRAW_MS, easing: 'ease-in-out' });
    });
    cursor = add('g', { class: 'cursor', visibility: 'hidden' });
    cursor.append(add('line', { y1: top, y2: bottom }), ...lines.map(() => add('circle', { r: 5 })));
    moments.forEach(({ point }, i) => {
      const [x, y] = place(point);
      add('circle', { class: 'moment', cx: x, cy: y, r: 13 });
      add('text', { class: 'number', x, y, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, i + 1);
    });
    if (at !== null) read(at);
  }

  function read(index) {
    at = index;
    cursor?.setAttribute('visibility', at === null ? 'hidden' : 'visible');
    const points = at === null ? null : measure.lines.map((line) => line[at]);
    onPoint(points);
    if (!points || !cursor) return;
    const [rule, ...dots] = cursor.children;
    dots.forEach((dot, i) => {
      const [x, y] = place(points[i]);
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
      rule.setAttribute('x1', x);
      rule.setAttribute('x2', x);
    });
  }

  svg.addEventListener('pointermove', (event) => {
    if (!place) return;
    const x = event.clientX - svg.getBoundingClientRect().left;
    const far = (point) => Math.abs(place(point)[0] - x);
    read(measure.lines[0].reduce((best, point, i, all) => (far(point) < far(all[best]) ? i : best), 0));
  });
  svg.addEventListener('pointerleave', () => read(null));
  svg.addEventListener('blur', () => read(null));
  svg.addEventListener('keydown', (event) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    const count = measure.lines[0].length;
    read(at === null ? (move > 0 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, at + move)));
  });
  new ResizeObserver(() => drawn && draw(false)).observe(svg);
  // The line draws itself the first time it is seen.
  new IntersectionObserver(([entry], watcher) => {
    if (!entry.isIntersecting) return;
    watcher.disconnect();
    drawn = true;
    draw(true);
  }, { threshold: 0.3 }).observe(svg);

  return (next) => {
    measure = next;
    read(null);
    if (drawn) draw(true);
  };
}
