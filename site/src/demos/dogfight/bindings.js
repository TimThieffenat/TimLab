// Which key or mouse button does what in Dogfight. Settings.astro shows them, controls.js changes, keeps and reads them.
// A key is known by its place (event.code): KeyW is Z on a French keyboard. Mouse0, Mouse1, Mouse2: left, middle, right.
export const ACTIONS = [ // id, what it says, usual key: all under the left hand
  ['up', 'Nose up', 'KeyS'],
  ['down', 'Nose down', 'KeyW'],
  ['left', 'Roll left', 'KeyA'],
  ['right', 'Roll right', 'KeyD'],
  ['rudder-left', 'Rudder left', 'KeyQ'],
  ['rudder-right', 'Rudder right', 'KeyE'],
  ['faster', 'More throttle', 'KeyR'],
  ['slower', 'Less throttle', 'KeyF'],
  ['fire', 'Fire', 'Space'],
  ['fire-too', 'Fire, second choice', 'Mouse0'],
  ['look', 'See the rival', 'KeyC'],
];
export const usual = () => Object.fromEntries(ACTIONS.map(([id, , code]) => [id, code]));

// Escape frees the mouse, Tab moves on the page, and the browser keeps F1 to F12 and what goes with Ctrl, Alt or the system key.
export const allowed = (code) => typeof code === 'string' && /^(?!Escape$|Tab$|F\d|Control|Alt|Meta|OS|Mouse[^012]|Unidentified)\w+$/.test(code);

// Gives a key to an action. The action that had it takes the old one, so that nothing is left without a key.
export function assign(keys, action, code) {
  if (!allowed(code)) return false;
  const other = Object.keys(keys).find((id) => keys[id] === code);
  if (other) keys[other] = keys[action];
  keys[action] = code;
  return true;
}

// What the browser kept, or the usual keys if anything in it is wrong.
export function restore(text) {
  const keys = usual();
  try {
    const kept = JSON.parse(text);
    const codes = Object.keys(keys).map((id) => kept[id]);
    if (codes.every(allowed) && new Set(codes).size === codes.length) for (const id in keys) keys[id] = kept[id];
  } catch { /* the usual ones */ }
  return keys;
}

const NAMES = { Space: 'Space', ArrowUp: 'Up arrow', ArrowDown: 'Down arrow', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click' };
const FRENCH = { KeyW: 'Z', KeyZ: 'W', KeyA: 'Q', KeyQ: 'A', Semicolon: 'M', KeyM: ',' };

// The name on the key. layout: the real letters, where the browser tells them; otherwise the usual keyboard of the language.
export function nameOf(code, t, lang, layout) {
  if (NAMES[code]) return t(NAMES[code]);
  const letter = layout?.get(code) ?? (lang === 'fr' ? FRENCH[code] : undefined);
  return letter?.toUpperCase() ?? code.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z\d])/g, '$1 $2');
}
