// Direction keys: the arrows, and W A S D by position, which are Z Q S D on a French keyboard.
const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
};

// Returns the set of directions held down. They work wherever the focus is, but only while isPlaying() is true:
// the arrows scroll the page the rest of the time. Buttons with data-hold count as keys. A game may bring its own keys.
export function holdDirections(root, isPlaying, onPress = () => {}, keys = KEYS) {
  const held = new Set();
  addEventListener('keydown', (event) => {
    const direction = keys[event.code];
    if (!direction || !isPlaying() || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLSelectElement) event.target.blur(); // the arrows would change its value
    event.preventDefault();
    held.add(direction);
    if (!event.repeat) onPress(direction);
  });
  addEventListener('keyup', (event) => held.delete(keys[event.code]));
  addEventListener('blur', () => held.clear());
  for (const button of root.querySelectorAll('[data-hold]')) {
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      held.add(button.dataset.hold);
    });
    for (const type of ['pointerup', 'pointercancel']) {
      button.addEventListener(type, () => held.delete(button.dataset.hold));
    }
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  }
  return held;
}
