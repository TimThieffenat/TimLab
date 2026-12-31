// What the pages of the games share: the Pause button, taking the controls, and what is left without 3D.
import { calm } from '../calm.js';
import { t } from '../translate.js';

// Leaves alone a text that does not change: screen readers read again what is written again.
export const write = (element, text) => { if (element.textContent !== text) element.textContent = text; };

// The Pause button. pause.on is true while the game waits: from the start for visitors who prefer less motion.
export function createPause(button, on = calm) {
  const pause = {
    get on() { return on; },
    set on(value) {
      on = value;
      button.textContent = on ? t('Play') : t('Pause');
    },
  };
  pause.on = on;
  button.addEventListener('click', () => (pause.on = !on));
  return pause;
}

// The visitor takes the controls: the keys go to the game, or the space bar would press the same button again.
export function takeControls(canvas) {
  canvas.focus({ preventScroll: true });
  canvas.scrollIntoView({ block: 'nearest' });
}

// A button that stays pressed until it is pressed again.
export const isOn = (button) => button.getAttribute('aria-pressed') === 'true';
export const press = (button, on = !isOn(button)) => button.setAttribute('aria-pressed', String(on));

// No mouse, only fingers.
export const touch = matchMedia('(pointer: coarse)').matches;

// Whether a key pressed on the page is for something else than the game: a shortcut, a field or a button.
export const elsewhere = (event) => event.ctrlKey || event.metaKey || event.altKey || Boolean(event.target.closest?.('select, input, a, button, summary'));

// Without 3D, nothing in the game answers anymore, and status says why.
export function turnOff(root, status, text = 'This game needs 3D graphics, which this browser has turned off.') {
  for (const control of root.querySelectorAll('button, select, input')) control.disabled = true;
  status.textContent = t(text);
}
