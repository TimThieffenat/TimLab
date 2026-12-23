// Makes the guitar strings between the sections vibrate when the pointer crosses them or when they come on screen.
// A click on a string plays it.
import { playString } from '../sounds.js';

const STILL = 'M0 5H100';
export const LIFE = 1400; // ms before a plucked string is still again
const NOTES = [40, 45, 50, 55, 59, 64]; // the open strings of a guitar, from the thickest
const REACH = 14; // pixels around a string where a click plays it

// The string pulled at x, from 0 to 100, "age" ms after it was plucked. A curve only reaches half way to its control point, hence the 2.
export const bend = (x, size, hertz, age) => `M0 5Q${x} ${5 + 2 * size * Math.exp(-age / 300) * Math.cos((age / 1000) * hertz * 2 * Math.PI)} 100 5`;

export function start() {
  const strings = [...document.querySelectorAll('[data-string]')].map((svg, i) => ({
    svg,
    paths: svg.querySelectorAll('path'),
    hertz: 9 + i * 1.5, // slow enough to be seen; thin strings go faster
    midi: NOTES[i % NOTES.length],
    pluck: null,
  }));
  let moving = false;
  let frame = 0;
  let last = null;

  const shape = ({ paths }, d) => paths.forEach((path) => path.setAttribute('d', d));

  function draw(now) {
    frame = 0;
    for (const string of strings) {
      if (!string.pluck) continue;
      const { x, size, at } = string.pluck;
      const age = now - at;
      if (age > LIFE || !moving) {
        string.pluck = null;
        shape(string, STILL);
        continue;
      }
      shape(string, bend(x, size, string.hertz, age));
      frame ||= requestAnimationFrame(draw);
    }
  }

  function pluck(string, x, size) {
    if (!moving) return;
    string.pluck = { x: x * 100, size, at: performance.now() };
    frame ||= requestAnimationFrame(draw);
  }

  // The string under the pointer, and where along it, from 0 to 1.
  function under({ clientX, clientY, target }) {
    if (target.closest?.('a, button, input, select, canvas')) return [];
    for (const string of strings) {
      const box = string.svg.getBoundingClientRect();
      const x = (clientX - box.left) / box.width;
      if (x >= 0 && x <= 1 && Math.abs(clientY - box.top - box.height / 2) < REACH) return [string, x];
    }
    return [];
  }

  document.addEventListener('click', (event) => {
    const [string, x] = under(event);
    if (!string) return;
    pluck(string, x, 12);
    playString(string.midi, x);
  });

  // Fingers never cross a string without touching it: each one also moves when it arrives.
  const arrivals = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      arrivals.unobserve(target);
      pluck(strings.find(({ svg }) => svg === target), 0.2, 9);
    }
  }, { rootMargin: '0px 0px -15% 0px' });
  for (const { svg } of strings) arrivals.observe(svg);

  document.addEventListener('pointermove', (event) => {
    const { clientX, clientY } = event;
    document.documentElement.style.cursor = under(event)[0] ? 'pointer' : '';
    const before = last;
    last = clientY;
    if (!moving || before === null || before === clientY) return;
    for (const string of strings) {
      const box = string.svg.getBoundingClientRect();
      const line = box.top + box.height / 2;
      if (before < line === clientY < line) continue;
      if (clientX < box.left || clientX > box.right) continue;
      const force = Math.min(12, 4 + Math.abs(clientY - before) / 6);
      pluck(string, (clientX - box.left) / box.width, clientY > before ? force : -force);
    }
  });
  // Scrolling moves the strings under a pointer that did not move: forget where it was.
  document.addEventListener('scroll', () => (last = null), { passive: true });

  return (on) => (moving = on);
}
