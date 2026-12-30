// Every sound of the website except the recorded instruments of the apps (apps/sound.js). All computed here, no file to
// download: plucked strings, like those between the sections, puffs of noise and chirps.
//   const sounds = gameSounds(section);   // one per game, see the list below
// A game is silent until the visitor clicks or types in it, and while its field is off the screen. The button of
// SoundButton.astro, in the settings of every page, turns everything on or off, and the browser remembers.

let ctx;
let output;
let noise;
const plucks = new Map(); // computed strings, by note
const last = {}; // when each sound was played: at high speed, some are skipped

const buttons = globalThis.document?.querySelectorAll('[data-sound]') ?? [];
let on = true;
try { on = localStorage.getItem('sound') !== 'off'; } catch {} // storage can be off, or missing in the tests

// The sound of a plucked string, computed (Karplus-Strong): a short noise goes round and round, a little softer each time.
// `place` is where it is plucked, from 0 to 1: near an end, the sound is brighter.
export function pluckedString(hertz, rate, place = 0.5, seconds = 2.5) {
  const samples = new Float32Array(Math.round(rate * seconds));
  const turn = Math.round(rate / hertz);
  const dull = Math.round(2 + 10 * Math.min(place, 1 - place));
  const noise = Array.from({ length: turn }, () => Math.random() * 2 - 1);
  for (let n = 0; n < turn; n++) {
    for (let k = 0; k < dull; k++) samples[n] += noise[(n + k) % turn] / Math.sqrt(dull);
  }
  for (let n = turn + 1; n < samples.length; n++) samples[n] = 0.498 * (samples[n - turn] + samples[n - turn - 1]);
  const fade = Math.round(rate * 0.2);
  for (let n = 1; n <= fade; n++) samples[samples.length - n] *= n / fade;
  return samples;
}

// Five notes per octave that go well together in any order. It climbs for ten notes, then starts again from the bottom.
export const scale = (n) => 52 + 12 * Math.floor((n % 10) / 5) + [0, 3, 5, 7, 10][n % 5];

// Browsers only allow sound after a click or a key.
function wake() {
  if (!ctx) {
    ctx = new AudioContext();
    output = new DynamicsCompressorNode(ctx);
    output.connect(ctx.destination);
    noise = new AudioBuffer({ length: ctx.sampleRate, sampleRate: ctx.sampleRate });
    noise.copyToChannel(Float32Array.from({ length: ctx.sampleRate }, () => Math.random() * 2 - 1), 0);
  }
  ctx.resume();
}

// How loud a sound may play now: not at all twice within `gap` seconds, softer when it comes back fast, up to 1.
function free(name, gap) {
  const now = ctx.currentTime;
  const since = now - (last[name] ?? -Infinity);
  if (since < gap) return 0;
  last[name] = now;
  return Math.min(1, Math.sqrt(since / 0.6));
}

// Plays a source that fades away in `length` seconds. side goes from -1, left, to 1, right.
function voice(source, { gain, length, side = 0, after = 0, attack = 0.003, filter }) {
  const at = ctx.currentTime + after;
  const volume = new GainNode(ctx, { gain: 0 });
  volume.gain.setValueAtTime(0, at);
  volume.gain.linearRampToValueAtTime(gain, at + attack); // a sudden start clicks
  volume.gain.exponentialRampToValueAtTime(0.0005, at + length);
  (filter ? source.connect(filter) : source).connect(volume).connect(new StereoPannerNode(ctx, { pan: side })).connect(output);
  source.start(at);
  source.stop(at + length);
}

function pluck(midi, place = 0.3) {
  const id = `${midi} ${place}`;
  if (!plucks.has(id)) {
    const samples = pluckedString(440 * 2 ** ((midi - 69) / 12), ctx.sampleRate, place);
    const buffer = new AudioBuffer({ length: samples.length, sampleRate: ctx.sampleRate });
    buffer.copyToChannel(samples, 0);
    plucks.set(id, buffer);
  }
  return new AudioBufferSourceNode(ctx, { buffer: plucks.get(id) });
}

const note = (midi, how) => voice(pluck(midi), how);

// Noise around a pitch that slides from one frequency to another.
function puff([from, to], { type = 'bandpass', ...how }) {
  const filter = new BiquadFilterNode(ctx, { type, frequency: from });
  filter.frequency.setValueAtTime(from, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + how.length);
  voice(new AudioBufferSourceNode(ctx, { buffer: noise, loop: true }), { ...how, filter });
}

// A soft low knock.
function thud([from, to], how) {
  const source = new OscillatorNode(ctx, { frequency: from });
  source.frequency.setValueAtTime(from, ctx.currentTime);
  source.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + how.length);
  voice(source, how);
}

// "Tweet tweet", like a sparrow: very short whistles that leap up, then drop. `high` is the top of the leap, in hertz.
function chirp({ high = 3200 + 1800 * Math.random(), times = 2, gain, side }) {
  const length = 0.08 + 0.03 * Math.random();
  for (let n = 0; n < times; n++) {
    const source = new OscillatorNode(ctx, { type: 'triangle' });
    const top = high * (0.95 + 0.1 * Math.random()); // never twice the same
    const after = n * (length + 0.045);
    source.frequency.setValueCurveAtTime([0.6, 0.85, 1, 0.97, 0.8, 0.62].map((part) => part * top), ctx.currentTime + after, length);
    voice(source, { gain, length, side, after, attack: 0.025 });
  }
}

const run = (notes) => notes.forEach((midi, n) => note(midi, { gain: 0.12, length: 1.2, after: n * 0.09 }));

// The sounds of the games. side goes from -1, left, to 1, right.
const recipes = {
  // Pong. rally: hits since the serve, each one a note higher.
  hit(side, rally) {
    const loud = free('hit', 0.05);
    if (loud) note(scale(Math.min(rally, 9)), { gain: 0.25 * loud, length: 0.45, side: side * 0.6 });
  },
  wall(side) {
    if (free('wall', 0.05)) note(40, { gain: 0.16, length: 0.12, side: side * 0.6 });
  },
  goal(side) {
    if (!free('goal', 0.15)) return;
    puff([1800, 90], { type: 'lowpass', gain: 0.16, length: 1.1, side: side * 0.5 });
    thud([130, 34], { gain: 0.22, length: 0.7, side: side * 0.3 });
  },
  // Snake, and the gates of Flappy.
  gain(count) {
    const loud = free('gain', 0.09);
    if (loud) note(scale(count), { gain: 0.22 * loud, length: 0.6 });
  },
  turn() {
    if (free('turn', 0.05)) note(64, { gain: 0.05, length: 0.05 });
  },
  // Any game that ends.
  won: () => free('end', 0.5) && run([52, 59, 64, 68, 71]),
  lost: () => free('end', 0.5) && run([55, 52, 47, 40]),
  crash() {
    if (!free('crash', 0.3)) return;
    thud([110, 40], { gain: 0.26, length: 0.35 });
    puff([700, 120], { type: 'lowpass', gain: 0.12, length: 0.3 });
  },
  // Walker. Each leg has its own pitch.
  foot(leg) {
    const loud = free(`foot ${leg}`, 0.1);
    if (!loud) return;
    thud([120 + 14 * leg, 55], { gain: 0.24 * loud, length: 0.11, side: leg % 2 ? 0.2 : -0.2 });
    puff([900, 300], { gain: 0.07 * loud, length: 0.05 });
  },
  // Maze: the cube rolls to the next square, knocks on a wall, and lights a square. count: squares lit before this one.
  roll(side = 0) {
    const loud = free('roll', 0.06);
    if (!loud) return;
    thud([210 + 30 * Math.random(), 110], { gain: 0.24 * loud, length: 0.07, side: side * 0.6 });
    puff([600, 250], { gain: 0.12 * loud, length: 0.05, side: side * 0.6 });
  },
  knock(side = 0) {
    const loud = free('knock', 0.09);
    if (!loud) return;
    thud([100, 48], { gain: 0.3 * loud, length: 0.13, side: side * 0.6 });
    puff([900, 260], { gain: 0.16 * loud, length: 0.07, side: side * 0.6 });
  },
  light(count) {
    const loud = free('light', 0.09);
    if (loud) note(scale(count), { gain: 0.18 * loud, length: 0.9 });
  },
  // Cat and Mouse: the landing of each one, low for the cat, light for the mouse, then the catch.
  paw(player, side = 0) {
    const loud = free(`paw ${player}`, 0.09);
    if (loud) thud(player ? [420, 210] : [150, 70], { gain: (player ? 0.07 : 0.14) * loud, length: player ? 0.04 : 0.08, side: side * 0.6 });
  },
  caught() {
    if (free('caught', 0.3)) chirp({ high: 3400, times: 2, gain: 0.2 });
  },
  // Hoot has something to say.
  hoot() {
    if (!free('hoot', 0.6)) return;
    for (const [after, length] of [[0, 0.16], [0.24, 0.42]]) {
      const source = new OscillatorNode(ctx, { frequency: 330 });
      source.frequency.setValueCurveAtTime([300, 345, 335, 290], ctx.currentTime + after, length);
      voice(source, { gain: 0.14, length, after, attack: 0.05 });
    }
  },
  // Flappy: the visitor chirps once at each flap, higher than the flock. birds: how many of the flock still fly.
  flap() {
    const loud = free('flap', 0.05);
    if (loud) chirp({ high: 4600 + 500 * Math.random(), times: 1, gain: 0.2 * loud });
  },
  chirps(birds) {
    const loud = birds && free('chirps', (0.6 + 1.2 * Math.random()) / (1 + Math.sqrt(birds)));
    if (loud) chirp({ gain: 0.07 * loud, side: 1.4 * Math.random() - 0.7 });
  },
  // Rocket: the engines on the pad, then a short push of gas on the other side of where it goes.
  launch() {
    if (!free('launch', 1)) return;
    puff([90, 420], { type: 'lowpass', gain: 0.24, length: 2.6, attack: 0.25 });
    thud([70, 38], { gain: 0.2, length: 1.4, attack: 0.1 });
  },
  thrust(side) {
    if (free('thrust', 0.1)) puff([1400, 500], { gain: 0.09, length: 0.28, side: side * -0.6, attack: 0.02 });
  },
  // Bullseye: a short dry shot, then the target that rings, higher in the middle, or a low note for one to spare. Targets click as they rise.
  shot() {
    puff([2600, 240], { type: 'lowpass', gain: 0.24, length: 0.16 });
    thud([190, 48], { gain: 0.24, length: 0.12 });
  },
  ring(middle) {
    note(middle ? 76 : 64, { gain: 0.24, length: 0.7, after: 0.03 });
    if (middle) note(83, { gain: 0.16, length: 0.8, after: 0.1 });
  },
  wrong: () => run([43, 38]),
  rise() {
    if (free('rise', 0.08)) puff([500, 1500], { gain: 0.08, length: 0.09 });
  },
  leap() {
    if (free('leap', 0.1)) puff([350, 900], { gain: 0.05, length: 0.12 });
  },
  bump(birds) {
    if (free('bump', 0.06)) thud([240, 90], { gain: Math.min(0.25, 0.08 * Math.sqrt(birds)), length: 0.08 });
  },
};

// The engine of a car, which only changes: started once, then silent or not. It is heard when the speed changes, and
// steps back at a steady speed, or it would tire the ear.
function createEngine() {
  const low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 300 });
  const motor = new GainNode(ctx, { gain: 0 });
  low.connect(motor).connect(output);
  const oscillators = [['sawtooth', 1], ['triangle', 2], ['triangle', 0.5]].map(([type, times]) => {
    const oscillator = new OscillatorNode(ctx, { type, frequency: 45 * times });
    oscillator.connect(low);
    oscillator.start();
    return [oscillator, times];
  });
  const rough = (frequency, Q) => {
    const source = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
    const volume = new GainNode(ctx, { gain: 0 });
    source.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q })).connect(volume).connect(output);
    source.start();
    return volume;
  };
  const tyres = rough(1500, 3);
  const grass = rough(260, 0.7);
  const reach = (param, value) => param.setTargetAtTime(value, ctx.currentTime, 0.08);
  let usual = 0; // the speed of the last second or so
  let before = 0;
  // speed and slide from 0 to 1; null when there is nothing to hear.
  return (state) => {
    const { speed, slide, onGrass } = state ?? { speed: 0, slide: 0 };
    const effort = Math.min(1, 4 * Math.abs(speed - usual));
    usual += (speed - usual) * Math.min(1, ctx.currentTime - before);
    before = ctx.currentTime;
    for (const [oscillator, times] of oscillators) reach(oscillator.frequency, (45 + 95 * speed) * times);
    reach(low.frequency, 220 + 350 * speed + 250 * effort);
    reach(motor.gain, state ? 0.014 + 0.016 * effort : 0);
    reach(tyres.gain, Math.min(0.08, Math.max(0, slide - 0.08) * 0.4));
    reach(grass.gain, onGrass ? 0.06 + 0.2 * speed : 0);
  };
}

export function gameSounds(section) {
  let awake = false;
  let seen = false;
  let engine;
  for (const type of ['click', 'keydown']) {
    // Before the game hears of it, so that the first click has its sound.
    section.addEventListener(type, () => {
      awake = true;
      if (on) wake();
    }, { capture: true });
  }
  new IntersectionObserver((entries) => (seen = entries.at(-1).isIntersecting)).observe(section.querySelector('canvas'));
  const ready = () => on && awake && seen && ctx?.state === 'running';
  const sounds = Object.fromEntries(Object.entries(recipes).map(([name, play]) => [name, (...how) => ready() && play(...how)]));
  // Called at each picture with a function, so that nothing is computed in silence.
  sounds.engine = (state) => {
    if (!ready() && !engine) return;
    engine ??= createEngine();
    engine(ready() ? state() : null);
  };
  return sounds;
}

// The strings between the sections, left to ring until they stop by themselves.
export function playString(midi, place) {
  if (!on) return;
  wake();
  const source = pluck(midi, Math.round(place * 10) / 10);
  source.connect(new GainNode(ctx, { gain: 0.35 })).connect(output);
  source.start();
}

// The flock of the TimLab page, which chirps in alarm. scare: from 0, calm and silent, to 1, when all of it flees.
// It flees a pointer that only moves. A browser that has seen no click on the website yet refuses the sound until there is one.
export function playFlight(scare, side) {
  if (!on || scare < 0.02) return;
  if (!ctx) wake();
  // Uneven, like many birds that do not wait for each other. The more of them flee, the more chirps.
  if (ctx.state !== 'running' || !free('flight', (0.03 + 0.12 * Math.random()) / Math.sqrt(scare))) return;
  chirp({ times: 1 + Math.floor(3 * Math.random()), gain: 0.12 * Math.sqrt(scare) * (0.3 + 0.7 * Math.random()), side });
}

function show() {
  for (const button of buttons) button.setAttribute('aria-pressed', String(on));
}
for (const button of buttons) {
  button.addEventListener('click', () => {
    on = !on;
    try { localStorage.setItem('sound', on ? 'on' : 'off'); } catch {}
    show();
    if (on) playString(64, 0.3);
  });
}

if (globalThis.document) {
  show();
  // Everything that can be pressed answers with a short muted string. A mouse is heard as it goes down, before the page changes.
  const press = ({ type, pointerType, target }) => {
    if (!on || (type === 'pointerdown') !== (pointerType === 'mouse')) return;
    const pressed = target.closest?.('.button, .cube');
    if (!pressed || pressed.disabled) return;
    wake();
    if (free('press', 0.3)) note(52, { gain: 0.14, length: 0.09 });
  };
  document.addEventListener('pointerdown', press);
  document.addEventListener('click', press);
  document.addEventListener('click', () => on && ctx && wake()); // refused until now, perhaps
  // Pictures stop in a hidden tab: an engine would go on forever.
  document.addEventListener('visibilitychange', () => ctx && (document.hidden ? ctx.suspend() : ctx.resume()));
}
