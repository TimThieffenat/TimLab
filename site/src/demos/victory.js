// The screen of a win (Victory.astro). It stops the game at any speed: the game must not play while victory.open.
//   const victory = createVictory(section);
//   victory.show({ title, facts: [[label, value]], note, button, next, auto });
// button is its text, and next() what it does. With auto, for games that play by themselves, next() also comes after
// five seconds. The game calls victory.hide() each time it starts again, whatever started it.
import { bend, LIFE } from '../home/strings.js';

const RINGS = 800; // ms before the string is across the screen, see victory.css

export function createVictory(section) {
  const box = section.querySelector('[data-victory]');
  const find = (name) => box.querySelector(`[data-${name}]`);
  const button = box.querySelector('button');
  const path = box.querySelector('path');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let next;
  let shown = 0; // which win: an older one must not go on ringing

  function ring(win, begin) {
    if (win !== shown) return;
    const age = performance.now() - begin;
    path.setAttribute('d', bend(20, age > 0 && age < LIFE ? 18 : 0, 7, age));
    if (age < LIFE) requestAnimationFrame(() => ring(win, begin));
  }

  const victory = {
    open: false,
    show({ title, facts, note = '', button: text, next: then, auto = false }) {
      find('title').textContent = title;
      find('note').textContent = note;
      find('next').textContent = text;
      find('facts').replaceChildren(...facts.map(([label, value]) => {
        const fact = document.createElement('div');
        fact.append(Object.assign(document.createElement('dt'), { textContent: label }), Object.assign(document.createElement('dd'), { textContent: value }));
        return fact;
      }));
      next = then;
      victory.open = true;
      box.classList.remove('held');
      box.classList.toggle('auto', auto && !calm);
      box.classList.add('open');
      const win = ++shown;
      if (!calm) ring(win, performance.now() + RINGS);
      // Someone who was playing goes on with the keyboard, but not with the key they were still pressing.
      if (!auto) setTimeout(() => win === shown && section.contains(document.activeElement) && button.focus({ preventScroll: true }), RINGS);
    },
    hide() {
      if (!victory.open) return;
      victory.open = false;
      shown++;
      box.classList.remove('open', 'auto');
    },
  };

  function go() {
    victory.hide();
    next();
  }
  button.addEventListener('click', go);
  button.addEventListener('animationend', ({ animationName }) => animationName === 'victory-wait' && victory.open && go());
  section.querySelector('[data-pause]')?.addEventListener('click', () => box.classList.toggle('held'));
  return victory;
}
