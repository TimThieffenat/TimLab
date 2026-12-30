// After the finish of Bullseye: where the seconds come from, where each shot landed, and what each target cost on the way.
//   const report = createReport(element);       element is an empty <div>, styled by report.css
//   report.show(game, places, best);            places: where this run was, best: the record before it, both as in ghost.js
import { number, t } from '../../translate.js';
import { BULL, cost, MISSED, STEP_MS, WRONG } from './game.js';
import { EVERY } from './ghost.js';

const RINGS = [1, 0.72, 0.45, BULL]; // those of the targets of the game
const NS = 'http://www.w3.org/2000/svg';

// What the drawings show, one entry per target, in the order of the course.
export function sumUp(game) {
  const marks = game.targets.map(({ from, red, off, spot }) => {
    const hit = off !== null;
    const kind = red ? (hit ? 'hit' : 'missed') : (hit ? 'wrong' : 'spared');
    return { at: from, kind, spot, off, lost: { hit: hit && cost(off), missed: MISSED, wrong: WRONG, spared: 0 }[kind] };
  }).sort((a, b) => a.at - b.at);
  const { hits } = game;
  return { marks, hits: hits.length, reds: hits.length + game.missed, off: hits.length ? hits.reduce((sum, { off }) => sum + off, 0) / hits.length : null };
}

// What each target cost, to keep with the record: [meters, seconds].
export const costs = (game) => sumUp(game).marks.filter(({ lost }) => lost).map(({ at, lost }) => [at, Number(lost.toFixed(3))]);

// Seconds spent since the start, penalties included, when a run is `meters` along the course.
function spent({ total, places, lost }, meters) {
  const seconds = (n) => (n < 0 ? 0 : (n + 1) * EVERY * (STEP_MS / 1000));
  const n = places.findIndex(([, , , , s]) => s >= meters);
  if (n < 0) return total;
  const before = n ? places[n - 1][4] : 0;
  const share = (meters - before) / Math.max(1e-6, places[n][4] - before);
  return seconds(n - 1) + share * (seconds(n) - seconds(n - 1)) + lost.reduce((sum, [at, cost]) => sum + (at <= meters ? cost : 0), 0);
}

// How many seconds behind the record this run was, at each meter. It ends on the difference between the two final times.
export function gaps(run, best, long) {
  const all = Array.from({ length: Math.floor(long) }, (_, meters) => spent(run, meters) - spent(best, meters));
  return [...all, run.total - best.total];
}

function draw(parent, name, attributes, text) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

// A mark says what happened by its shape too, not only by its color.
function mark(parent, kind, x, y, n = 0) {
  const node = draw(parent, 'g', { class: `mark ${kind}`, transform: `translate(${x} ${y})`, 'data-n': n, style: `--n: ${n}` });
  if (kind === 'missed') draw(node, 'path', { d: 'M-5-5 5 5M-5 5 5-5' });
  else if (kind === 'wrong') draw(node, 'path', { d: 'M0-7 7 0 0 7-7 0Z' });
  else draw(node, 'circle', { r: kind === 'spared' ? 4 : 5.5 });
}

function drawTarget(svg, { marks, off }) {
  svg.replaceChildren();
  svg.setAttribute('viewBox', '-101 -101 212 236');
  for (const r of RINGS) draw(svg, 'circle', { class: 'ring', r: 100 * r });
  if (off !== null) draw(svg, 'circle', { class: 'average', r: 100 * off });
  marks.forEach(({ kind, spot }, n) => {
    if (kind === 'hit') draw(svg, 'circle', { class: 'shot', cx: 100 * spot[0], cy: -100 * spot[1], r: 5, 'data-n': n, style: `--n: ${n}` });
  });
  draw(svg, 'path', { class: 'ruler', d: `M0 112H100${[0, ...RINGS].map((r) => `M${100 * r} 108v8`).join('')}` });
  for (const r of [0, ...RINGS]) draw(svg, 'text', { x: 100 * r, y: 131, 'text-anchor': 'middle' }, number(Math.round(100 * r)));
}

// Along the course: what each target cost, in seconds, and under it how far behind the record the run was.
function drawCourse(svg, { marks }, long, behind) {
  svg.replaceChildren();
  const [w, h] = [svg.clientWidth, svg.clientHeight];
  if (!w) return;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const top = Math.max(MISSED, WRONG);
  const [left, right, high, low] = [34, w - 10, 12, behind ? 100 : h - 28];
  const x = (meters) => left + (meters / long) * (right - left);
  const y = (seconds) => low - (seconds / top) * (low - high);
  for (let s = 0; s <= top; s++) {
    draw(svg, 'line', { class: 'grid', x1: left, x2: right, y1: y(s), y2: y(s) });
    draw(svg, 'text', { x: left - 10, y: y(s), 'text-anchor': 'end', 'dominant-baseline': 'central' }, number(s));
  }
  const step = [10, 20, 25, 50, 100, 200].find((n) => (long / n) * 48 < w) ?? 500;
  for (let m = 0; m <= long; m += step) draw(svg, 'text', { x: x(m), y: h - 6, 'text-anchor': 'middle' }, number(m));
  if (behind) {
    const [up, down] = [low + 44, h - 32];
    const [most, least] = [Math.max(0.5, ...behind), Math.min(-0.5, ...behind)];
    const tall = (seconds) => up + ((most - seconds) / (most - least)) * (down - up);
    draw(svg, 'text', { x: 0, y: low + 32 }, t('Gap with the record, in seconds'));
    for (const [kind, part] of [['late', (seconds) => Math.max(0, seconds)], ['early', (seconds) => Math.min(0, seconds)]]) {
      draw(svg, 'path', { class: kind, d: `M${x(0)} ${tall(0)}${behind.map((seconds, m) => `V${tall(part(seconds))}H${x(Math.min(long, m + 1))}`).join('')}V${tall(0)}Z` });
    }
    draw(svg, 'line', { class: 'zero', x1: left, x2: right, y1: tall(0), y2: tall(0) });
    const unit = [0.5, 1, 2, 5, 10, 20, 50].find((n) => (n / (most - least)) * (down - up) > 20) ?? 100;
    for (let n = -Math.floor(-least / unit) || 0; n * unit <= most; n++) draw(svg, 'text', { x: left - 10, y: tall(n * unit), 'text-anchor': 'end', 'dominant-baseline': 'central' }, `${n > 0 ? '+' : ''}${number(n * unit)}`);
  }
  marks.forEach(({ at, kind, lost }, n) => {
    if (lost) draw(svg, 'line', { class: `stem ${kind}`, x1: x(at), x2: x(at), y1: low, y2: y(lost), style: `--n: ${n}` });
    mark(svg, kind, x(at), y(lost), n);
  });
}

const node = (tag, className, ...inside) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...inside);
  return element;
};

function figure(name, title, label, axes, legend) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  const list = node('ul', 'legend', ...legend.map(([kind, text]) => {
    const key = document.createElementNS(NS, 'svg');
    key.setAttribute('viewBox', '-9 -9 18 18');
    key.setAttribute('aria-hidden', 'true');
    if (kind === 'shot') draw(key, 'circle', { class: 'shot', r: 5 });
    else if (kind === 'average') draw(key, 'path', { class: 'average', d: 'M-9 0H9' });
    else if (kind === 'late' || kind === 'early') draw(key, 'rect', { class: kind, x: -7, y: -7, width: 14, height: 14 });
    else mark(key, kind, 0, 0);
    return node('li', kind, key, text);
  }));
  return [node('figure', name, node('figcaption', '', title), ...(axes[1] ? [node('p', 'axis', axes[1])] : []), svg, node('p', 'axis across', axes[0]), list), svg];
}

export function createReport(element) {
  element.classList.add('report');
  element.hidden = true;
  const rows = node('tbody');
  const words = node('p', 'words');
  const [aim, target] = figure('aim', t('Where the shots landed'), t('A red target seen from the front, with a dot for each shot that hit one.'), [t('Distance from the middle, in %')], [['shot', t('One shot')], ['average', '']]);
  const [way, course] = figure('way', t('What each target cost'), t('Every target along the course, higher when it cost more seconds.'), [t('Distance along the course, in meters'), t('Time lost, in seconds')], [['hit', t('Red, hit')], ['missed', t('Red, missed')], ['wrong', t('Green, hit')], ['spared', t('Green, left alone')], ['late', t('Behind the record')], ['early', t('Ahead of it')]]);
  element.append(node('div', 'sum', node('table', '', rows), words), aim, way);
  const average = aim.querySelector('li.average');
  let shown;

  // Each target can be read, with the pointer or the arrow keys: it lights up on both drawings.
  const title = way.querySelector('figcaption');
  let at = null;
  function read(n) {
    at = n;
    for (const one of element.querySelectorAll('[data-n]')) one.classList.toggle('read', Number(one.dataset.n) === n);
    title.classList.toggle('reading', n !== null);
    if (n === null) return void (title.textContent = t('What each target cost'));
    const { at: meters, kind, off, lost } = shown[0].marks[n];
    title.textContent = t({
      hit: '{m} m: hit, {p}% from the middle, +{s} s', missed: '{m} m: missed, +{s} s', wrong: '{m} m: green one hit, +{s} s', spared: '{m} m: green one, left alone',
    }[kind], { m: number(Math.round(meters)), p: number(Math.round(100 * off)), s: number(lost, 2) });
  }
  course.setAttribute('tabindex', '0');
  for (const svg of [course, target]) {
    svg.addEventListener('pointermove', (event) => {
      const far = (one) => {
        const { left, top, width, height } = one.getBoundingClientRect();
        return Math.hypot(left + width / 2 - event.clientX, top + height / 2 - event.clientY);
      };
      const [near] = [...svg.querySelectorAll('[data-n]')].map((one) => [far(one), Number(one.dataset.n)]).sort((a, b) => a[0] - b[0]);
      read(near && near[0] < 40 ? near[1] : null);
    });
    svg.addEventListener('pointerleave', () => read(null));
  }
  course.addEventListener('blur', () => read(null));
  course.addEventListener('keydown', (event) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move || !shown) return;
    event.preventDefault();
    const last = shown[0].marks.length - 1;
    read(at === null ? (move > 0 ? 0 : last) : Math.min(last, Math.max(0, at + move)));
  });
  new ResizeObserver(() => shown && drawCourse(course, ...shown)).observe(course);

  return {
    show(game, places, best) {
      const sum = sumUp(game);
      const behind = best?.lost && gaps({ total: game.total, places, lost: costs(game) }, best, game.course.long); // a record from before had no costs
      shown = [sum, game.course.long, behind];
      way.classList.toggle('raced', Boolean(behind));
      const time = (value, sign = '') => `${sign}${number(value, 2)}\u00a0s`;
      rows.replaceChildren(...[
        [t('Running'), '', time(game.time)],
        [t('Red targets missed'), game.missed, time(MISSED * game.missed, '+')],
        [t('Green targets hit'), game.wrong, time(WRONG * game.wrong, '+')],
        [t('Shots off the middle'), sum.marks.filter(({ kind, lost }) => kind === 'hit' && lost).length, time(game.wide, '+')],
        [t('Final time'), '', time(game.total)],
      ].map(([name, count, value]) => {
        const row = node('tr', '', node('th', '', name), node('td', 'count', count === '' ? '' : `×\u00a0${number(count)}`), node('td', '', value));
        row.firstChild.scope = 'row';
        row.classList.toggle('none', count === 0);
        return row;
      }));
      const gap = best ? game.total - best.total : 0;
      words.textContent = [
        best && t(gap < 0 ? '{s} s faster than your old record.' : '{s} s slower than your record.', { s: number(Math.abs(gap), 2) }),
        t('{hits} red targets hit out of {reds}, in {shots} shots.', { hits: number(sum.hits), reds: number(sum.reds), shots: number(game.shots) }),
        game.falls && t(game.falls > 1 ? '{n} falls.' : '1 fall.', { n: number(game.falls) }),
      ].filter(Boolean).join(' ');
      element.hidden = false;
      average.hidden = sum.off === null;
      average.lastChild.textContent = t('Average distance: {p}%', { p: number(Math.round(100 * sum.off)) });
      drawTarget(target, sum);
      drawCourse(course, ...shown);
      read(null);
    },
    hide() { element.hidden = true; },
  };
}
