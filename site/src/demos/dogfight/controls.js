// How a visitor flies. Whatever they touched last has the plane:
// - the mouse, or the stick of a phone: they show a direction, and the plane banks and pulls by itself to get there;
// - the keys: they hold the real stick, and the plane only levels its wings when it is almost flat.
//   const controls = createControls(root, () => pause());   called when Escape takes the mouse back
//   controls.show(true);                                     during a click: takes the mouse and the keys
//   controls.start(plane);                                   a new round
//   game.step([controls.read(plane), ...]);                  once per step
//   controls.aim                                             the direction shown, [x, y, z], or null: for the camera and the instruments
//   controls.looking                                         true while the visitor keeps an eye on the rival
// The buttons for the thumbs are in Thumbs.astro. Settings.astro sets the mouse and every key, and the browser keeps them.
import { t } from '../../translate.js';
import { holdDirections } from '../keys.js';
import { assign, nameOf, restore, usual } from './bindings.js';
import { CRUISE, FX, FY, FZ, STEP, THROTTLE, UX, UY, UZ, VX, VY, VZ } from './game.js';

const clamp = (value, most = 1) => Math.min(most, Math.max(-most, value));
const STEEPEST = 1.4; // radians: a direction shown never points straight up or down, where left and right lose their meaning
const [ACROSS, UPWARD] = [0.0029, 0.0018]; // radians for each dot of the mouse: turning takes wider moves, as in Bullseye
const TRAVEL = 6; // of the stick per second, when a key is pressed
const GAS = 0.8; // of the throttle per second

const rightOf = (p) => [p[FY] * p[UZ] - p[FZ] * p[UY], p[FZ] * p[UX] - p[FX] * p[UZ], p[FX] * p[UY] - p[FY] * p[UX]];
export const headingOf = (p) => ({ yaw: Math.atan2(p[FX], -p[FZ]), pitch: Math.asin(clamp(p[FY])) });
export const wayOf = ({ yaw, pitch }) => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

// [pitch, roll, yaw] that bring the nose to a direction: roll until the wings push that way, gravity counted, then pull.
export function steer(p, [x, y, z]) {
  const right = rightOf(p);
  const speed = Math.hypot(p[VX], p[VY], p[VZ]);
  const ahead = x * p[FX] + y * p[FY] + z * p[FZ];
  let aside = x * right[0] + y * right[1] + z * right[2];
  let above = x * p[UX] + y * p[UY] + z * p[UZ];
  if (ahead < 0) { // behind: the hardest turn, on the nearest side
    const long = Math.hypot(aside, above) || 1;
    [aside, above] = long < 0.01 ? [1, 0] : [aside / long, above / long];
  }
  const push = [12 * aside + right[1], (above < 0 ? 3 : 12) * above + p[UY]]; // a little below the nose, it pushes instead of rolling over
  const lean = Math.hypot(...push) < 0.05 ? 0 : Math.atan2(...push);
  const rise = -(p[VX] * p[UX] + p[VY] * p[UY] + p[VZ] * p[UZ]) / speed;
  const pull = 3 * above * Math.max(0, Math.cos(lean)) + 1.2 * rise * (speed / CRUISE) ** 2; // the second part holds what the air takes back
  return [clamp(pull), clamp(1.2 * lean), clamp(3 * aside * Math.max(0, 1 - 4 * Math.abs(aside)))];
}

const STICK = ['up', 'down', 'left', 'right', 'rudder-left', 'rudder-right'];

export function createControls(root, onLeave = () => {}) {
  const canvas = root.querySelector('.field');
  const pad = root.querySelector('[data-stick]');
  const phone = matchMedia('(pointer: coarse)').matches;
  let playing = false;
  let locked = false; // the mouse belongs to the game
  let shown = null; // { yaw, pitch } of the direction shown with the mouse
  let thumb = null; // [x, y] of the stick of a phone, from -1 to 1
  let plane; // the last one read
  let gas = 0.75;
  let aim = null;
  const stick = [0, 0, 0];
  // Every input of Settings.astro, by its name.
  const set = { 'dogfight-across': '1', 'dogfight-upward': '1' };
  for (const name in set) {
    const inputs = [...root.querySelectorAll(`[name=${name}]`)];
    let kept = null;
    try { kept = localStorage.getItem(name); } catch { /* the usual way */ }
    if (inputs.some(({ value }) => value === kept)) set[name] = kept;
    for (const input of inputs) {
      input.checked = input.value === set[name];
      input.addEventListener('change', () => {
        set[name] = input.value;
        try { localStorage.setItem(name, input.value); } catch { /* until the page closes */ }
      });
    }
  }

  const codes = {}; // what each key does, read by holdDirections
  const pressed = (action) => { if (STICK.includes(action)) shown = null; };
  const held = holdDirections(root, () => playing, pressed, codes);
  const clicks = new Set(); // the same for the buttons of the mouse
  const has = (action) => held.has(action) || clicks.has(action);
  const on = (action) => Number(has(action));
  chooseKeys(root, (keys) => {
    for (const code in codes) delete codes[code];
    for (const action in keys) codes[keys[action]] = action;
  });
  const release = () => { held.clear(); clicks.clear(); };

  canvas.addEventListener('pointermove', (event) => {
    if (!playing || !plane || event.pointerType === 'touch' || !(locked || event.buttons)) return;
    if (!event.movementX && !event.movementY) return;
    if (STICK.some(has)) return; // the keys win while they are down
    shown ??= headingOf(plane);
    shown.yaw += event.movementX * ACROSS * set['dogfight-across'];
    shown.pitch = clamp(shown.pitch - event.movementY * UPWARD * set['dogfight-upward'], STEEPEST);
  });
  // Not pointerdown: it stays silent for a second button while the first one is down.
  canvas.addEventListener('mousedown', (event) => {
    const action = codes[`Mouse${event.button}`];
    if (!playing || phone || !action) return;
    event.preventDefault();
    clicks.add(action);
    pressed(action);
  });
  addEventListener('mouseup', (event) => clicks.delete(codes[`Mouse${event.button}`]));
  canvas.addEventListener('contextmenu', (event) => playing && event.preventDefault());
  addEventListener('blur', () => clicks.clear());
  // The page must not scroll under the game, even for a key that does nothing anymore.
  addEventListener('keydown', (event) => { if (playing && /^(Space|Arrow)/.test(event.code)) event.preventDefault(); });
  canvas.addEventListener('wheel', (event) => {
    if (!playing) return;
    event.preventDefault();
    gas = Math.min(1, Math.max(0, gas - Math.sign(event.deltaY) * 0.1));
  }, { passive: false });
  document.addEventListener('pointerlockchange', () => {
    const now = document.pointerLockElement === canvas;
    const left = locked && !now && playing;
    locked = now;
    if (left) onLeave();
  });

  if (pad) {
    const knob = pad.querySelector('i');
    const slide = (event) => {
      const { left, top, width, height } = pad.getBoundingClientRect();
      const [x, y] = [(event.clientX - left) / (width / 2) - 1, 1 - (event.clientY - top) / (height / 2)];
      const far = Math.max(0.8, Math.hypot(x, y));
      thumb = [x / far, y / far];
      knob.style.translate = `${thumb[0] * 60}% ${-thumb[1] * 60}%`;
    };
    pad.addEventListener('pointerdown', (event) => { event.preventDefault(); pad.setPointerCapture(event.pointerId); shown = null; slide(event); });
    pad.addEventListener('pointermove', (event) => pad.hasPointerCapture(event.pointerId) && slide(event));
    for (const type of ['pointerup', 'pointercancel']) {
      pad.addEventListener(type, () => {
        thumb = [0, 0];
        knob.style.translate = '';
      });
    }
  }

  return {
    get aim() { return aim; },
    get looking() { return has('look'); },
    show(now) {
      playing = now;
      release();
      if (!now) {
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        return;
      }
      canvas.focus({ preventScroll: true });
      if (phone) canvas.scrollIntoView({ block: 'nearest' });
      else Promise.resolve(canvas.requestPointerLock()).catch(() => {}); // refused: the mouse shows the way while its button is down
    },
    start(first) {
      plane = first;
      gas = Math.max(0.75, first[THROTTLE]);
      shown = thumb = aim = null;
      stick.fill(0);
    },
    read(now) {
      plane = now;
      gas = Math.min(1, Math.max(0, gas + (on('faster') - on('slower')) * GAS * STEP));
      const keys = [on('up') - on('down'), on('right') - on('left'), on('rudder-right') - on('rudder-left')];
      if (keys.some(Boolean)) thumb = null;
      if (shown) aim = wayOf(shown);
      else if (thumb) { // a direction beside the nose, as far as the thumb goes
        const { yaw, pitch } = headingOf(now);
        aim = wayOf({ yaw: yaw + 0.7 * thumb[0], pitch: clamp(pitch + 0.5 * thumb[1], STEEPEST - 0.2) });
      } else aim = null;
      if (aim) steer(now, aim).forEach((value, n) => (stick[n] = value));
      else {
        const flat = now[UY] > 0 && Math.abs(rightOf(now)[1]) < 0.26 && !keys[0] && !keys[1];
        if (flat) keys[1] = clamp(1.2 * rightOf(now)[1]);
        keys.forEach((value, n) => (stick[n] += clamp(value - stick[n], TRAVEL * STEP)));
      }
      return [...stick, 2 * gas - 1, has('fire') || has('fire-too') ? 1 : -1];
    },
  };
}

// The keys of Settings.astro: press one, then the key or the mouse button to give it. onChange receives them, now and after each change.
function chooseKeys(root, onChange) {
  const buttons = [...root.querySelectorAll('[data-key]')];
  let keys = usual();
  try { keys = restore(localStorage.getItem('dogfight-keys')); } catch { /* the usual ones */ }
  let layout;
  let waiting = null; // the button that waits for its key
  let bound = false; // the click that comes with a left button just given
  const show = () => buttons.forEach((button) => {
    button.textContent = button === waiting ? t('Press a key') : nameOf(keys[button.dataset.key], t, document.documentElement.lang, layout);
    button.classList.toggle('waiting', button === waiting);
  });
  const wait = (button) => { waiting = button; show(); };
  const give = (code) => {
    if (!assign(keys, waiting.dataset.key, code)) return;
    waiting = null;
    changed();
  };
  const changed = () => {
    try { localStorage.setItem('dogfight-keys', JSON.stringify(keys)); } catch { /* until the page closes */ }
    onChange(keys);
    show();
  };
  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (!bound) wait(button);
      bound = false;
    });
    button.addEventListener('mousedown', (event) => {
      bound = false;
      if (button !== waiting) return;
      event.preventDefault();
      bound = event.button === 0;
      give(`Mouse${event.button}`);
    });
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    button.addEventListener('blur', () => { if (button === waiting) wait(null); });
  }
  let swallow = ''; // letting go of the space bar would press the button again
  addEventListener('keydown', (event) => {
    if (!waiting || event.code === 'Tab') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    swallow = event.code;
    if (event.code === 'Escape') wait(null);
    else if (!event.repeat) give(event.code);
  }, true);
  addEventListener('keyup', (event) => {
    if (event.code === swallow) event.preventDefault();
    swallow = '';
  }, true);
  root.querySelector('[data-usual]')?.addEventListener('click', () => {
    keys = usual();
    changed();
  });
  onChange(keys);
  show();
  navigator.keyboard?.getLayoutMap?.().then((map) => { layout = map; show(); }).catch(() => {}); // Chrome and Edge only
}
