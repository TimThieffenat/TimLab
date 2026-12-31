// Every sound of the website except the recorded instruments of the apps (apps/sound.js). All computed here, no file to
// download: plucked strings, like those between the sections, puffs of noise and chirps.
//   const sounds = gameSounds(section);   // one per game, see the list below
// A game is silent until the visitor clicks or types in it, and while its field is off the screen. The button of
// SoundButton.astro, in the settings of every page, turns everything on or off, and the browser remembers.

let ctx;
let output;
let noise;
let room; // the echo of the place where Bullseye is played
let place; // its entry in PLACES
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
// echo: how much of it the walls of the place send back.
function voice(source, { gain, length, side = 0, after = 0, attack = 0.003, echo = 0, filter }) {
  const at = ctx.currentTime + after;
  const volume = new GainNode(ctx, { gain: 0 });
  volume.gain.setValueAtTime(0, at);
  volume.gain.linearRampToValueAtTime(gain, at + attack); // a sudden start clicks
  volume.gain.exponentialRampToValueAtTime(0.0005, at + length);
  const heard = (filter ? source.connect(filter) : source).connect(volume).connect(new StereoPannerNode(ctx, { pan: side }));
  heard.connect(output);
  if (echo && room) heard.connect(new GainNode(ctx, { gain: echo })).connect(room);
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

// Noise around a pitch that slides from one frequency to another. rate: another one gives another grain.
function puff([from, to], { type = 'bandpass', rate = 1, ...how }) {
  const at = ctx.currentTime + (how.after ?? 0);
  const filter = new BiquadFilterNode(ctx, { type, frequency: from });
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + how.length);
  voice(new AudioBufferSourceNode(ctx, { buffer: noise, loop: true, playbackRate: rate }), { ...how, filter });
}

// A soft low knock.
function thud([from, to], how) {
  const at = ctx.currentTime + (how.after ?? 0);
  const source = new OscillatorNode(ctx, { frequency: from });
  source.frequency.setValueAtTime(from, at);
  source.frequency.exponentialRampToValueAtTime(to, at + how.length);
  voice(source, how);
}

const about = (value, share = 0.12) => value * (1 + share * (2 * Math.random() - 1)); // never twice the same

// What a shot meets, at 1 for loud. All of them answer with the echo of the place.
const MATTER = {
  wood(gain, after) {
    thud([about(300), 130], { gain: 0.3 * gain, length: 0.07, after, echo: 0.3 });
    puff([about(1300), 500], { gain: 0.3 * gain, length: 0.06, after, rate: about(1), echo: 0.3 });
  },
  stone(gain, after) {
    puff([about(3400), 1300], { gain: 0.7 * gain, length: 0.06, after, rate: about(1), echo: 0.4 });
    grains(4, 2600, 0.22 * gain, after + 0.06);
  },
  // The partials of a sheet of metal are out of tune with each other.
  metal(gain, after) {
    const low = about(410);
    [1, 2.32, 4.25, 6.63].forEach((times, n) => thud([low * times, low * times * 0.995], { gain: (0.13 * gain) / (n + 1), length: 0.6 / (n + 1), after, echo: 0.5 }));
    puff([about(3000), 1800], { gain: 0.3 * gain, length: 0.04, after, echo: 0.5 });
  },
};

// Small stones, or embers: a few very short crackles.
function grains(count, high, gain, after = 0, side = 0) {
  for (let n = 0; n < count; n++) {
    puff([about(high, 0.3), high * 0.7], { gain: gain * Math.random(), length: 0.02 + 0.02 * Math.random(), after, side, rate: about(1, 0.3), echo: 0.4 });
    after += 0.02 + 0.07 * Math.random();
  }
}

// How each place of Bullseye sounds.
//   ring: seconds that its echo lasts; back: far walls that send the sound back, [seconds, loudness]; wet: loudness of the echo
//   ground: [pitch of the heel, from, to: pitch of what is under the sole, seconds, loudness]
//   wind: [pitch, narrowness, loudness]; hum: loudness of the machines
//   now and then, every so many seconds: what is heard far away
const PLACES = {
  forest: {
    ring: 0.5, back: [], wet: 0.35, matter: 'wood', ground: [105, 2200, 3600, 0.09, 0.13], wind: [620, 0.5, 0.023],
    every: [5, 12], far: (side) => (Math.random() < 0.5 ? hoot(0.035, side) : chirp({ times: 3, gain: 0.016, side })),
  },
  rooftops: {
    ring: 0.4, back: [[0.21, 0.7], [0.38, 0.35]], wet: 0.5, matter: 'stone', ground: [125, 1000, 500, 0.05, 0.13], wind: [190, 0.4, 0.033],
    every: [7, 16], far: (side) => [311, 392].forEach((hertz) => thud([hertz, hertz * 0.985], { gain: 0.012, length: 0.7, attack: 0.05, side, echo: 1 })), // a car horn, streets below
  },
  warehouse: {
    ring: 1.9, back: [], wet: 0.7, matter: 'metal', ground: [135, 2300, 1100, 0.035, 0.12], wind: [240, 0.5, 0.012], hum: 0.011,
    every: [5, 13], far: () => MATTER.metal(0.12, 0),
  },
  canyon: {
    ring: 0.7, back: [[0.33, 0.8], [0.62, 0.5], [1.05, 0.28]], wet: 0.7, matter: 'stone', ground: [100, 1500, 2600, 0.08, 0.17], wind: [430, 5, 0.09],
    every: [4, 10], far: (side) => grains(7, 1900, 0.07, 0, side),
  },
  tower: {
    ring: 1, back: [[0.12, 0.4]], wet: 0.45, matter: 'stone', ground: [140, 1700, 800, 0.045, 0.13], wind: [330, 1.6, 0.066],
    every: [0.3, 1.6], far: (side) => grains(3, 1500, 0.03, 0, side), // the fires
  },
};

function hoot(gain, side = 0) {
  for (const [after, length] of [[0, 0.16], [0.24, 0.42]]) {
    const source = new OscillatorNode(ctx, { frequency: 330 });
    source.frequency.setValueCurveAtTime([300, 345, 335, 290], ctx.currentTime + after, length);
    voice(source, { gain, length, side, after, attack: 0.05, echo: 1 });
  }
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
    if (free('hoot', 0.6)) hoot(0.14);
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
  // Bullseye: a short dry shot and the bolt that comes back, then the target that rings, higher in the middle, or a low note
  // for one to spare. Targets click as they rise.
  shot() {
    puff([about(5200), 1500], { gain: 0.3, length: 0.05, rate: about(1), echo: 0.4 });
    puff([about(2600), 200], { type: 'lowpass', gain: 0.26, length: 0.18, rate: about(1), echo: 0.6 });
    thud([about(180), 45], { gain: 0.28, length: 0.14, echo: 0.3 });
    puff([3900, 3300], { gain: 0.09, length: 0.025, after: 0.085 });
    puff([2700, 2300], { gain: 0.11, length: 0.03, after: 0.14 });
  },
  // The shot meets something else, that many meters away: later and softer from afar.
  impact(far) {
    MATTER[place?.matter ?? 'stone'](0.7 / (1 + far / 9), far / 340);
  },
  ring(middle) {
    note(middle ? 76 : 64, { gain: 0.24, length: 0.7, after: 0.03, echo: 0.3 });
    if (middle) note(83, { gain: 0.16, length: 0.8, after: 0.1, echo: 0.3 });
  },
  // One step of a run, left (0) or right (1), then both feet after a jump.
  stride: (foot) => tread(1, foot ? 0.12 : -0.12),
  land: () => tread(2.4, 0),
  wrong: () => run([43, 38]),
  rise() {
    if (free('rise', 0.08)) puff([500, 1500], { gain: 0.08, length: 0.09 });
  },
  leap() {
    if (free('leap', 0.1)) puff([350, 900], { gain: 0.05, length: 0.12 });
  },
  // Dogfight. The gun: ten rounds a second, a burst rather than ten shots. far: meters to the plane that fires, 0 for one's own.
  gun(far = 0, side = 0) {
    const loud = free(`gun ${far > 0}`, 0.05) && 1 / (1 + far / 150);
    if (!loud) return;
    puff([about(1900) * (0.35 + 0.65 * loud), 160], { type: 'lowpass', gain: 0.22 * loud, length: 0.11, side, rate: about(1) });
    thud([about(125), 42], { gain: 0.2 * loud, length: 0.1, side });
    if (!far) puff([about(3600), 1900], { gain: 0.09, length: 0.03, rate: about(1) });
  },
  // A round goes through one's own plane, or touches the other one.
  struck() {
    const loud = free('struck', 0.05);
    if (!loud) return;
    MATTER.metal(0.9 * loud, 0);
    thud([about(95), 36], { gain: 0.3 * loud, length: 0.22 });
  },
  touched(side) {
    if (free('touched', 0.05)) puff([about(2900), 2300], { gain: 0.55, length: 0.05, after: 0.03, side: side * 0.5 });
  },
  jammed() {
    for (const after of [0, 0.09]) puff([about(2100), 1500], { gain: 0.16, length: 0.03, after });
  },
  // What the plane tells its pilot: 'ground' rises, 'slow' trembles, 'zone' is one short note. Called as long as it lasts.
  alarm(what) {
    const [gap, tones, length] = { ground: [0.6, [[520, 980]], 0.32], slow: [0.5, [[330, 330], [330, 330]], 0.07], zone: [1, [[660, 655]], 0.13] }[what];
    if (free('alarm', gap)) tones.forEach((tone, n) => thud(tone, { gain: 0.1, length, after: n * 0.11, attack: 0.012 }));
  },
  // A plane is lost, that many meters away, on the ground or on the water. Sound is late, but not as late as it should be.
  explosion(far, side, wet) {
    const after = Math.min(0.5, far / 1500);
    const loud = 1 / (1 + far / 900);
    puff([1500 * loud, 50], { type: 'lowpass', gain: 0.5 * loud, length: 3.6, after, side, attack: 0.008, rate: 0.6 });
    thud([about(75), 24], { gain: 0.36 * loud, length: 1.2, after, side });
    if (wet) puff([2600, 700], { gain: 0.3 * loud, length: 1.6, after: after + 0.1, side, attack: 0.15 });
    else grains(12, 1700, 0.3 * loud, after + 0.25, side);
  },
  bump(birds) {
    if (free('bump', 0.06)) thud([240, 90], { gain: Math.min(0.25, 0.08 * Math.sqrt(birds)), length: 0.08 });
  },
};

function tread(loud, side) {
  const [heel, from, to, length, gain] = (place ?? PLACES.tower).ground;
  thud([about(heel), heel / 2], { gain: 0.11 * loud, length: 0.07, side, echo: 0.25 });
  puff([about(from), to], { gain: gain * loud, length: length * about(1), side, attack: 0.008, rate: about(1, 0.2), echo: 0.4 });
}

// What the place sends back of a click: noise that dies out, and its far walls.
function echoOf({ ring, back }) {
  const rate = ctx.sampleRate;
  const buffer = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(rate * (ring + 0.2 + (back.at(-1)?.[0] ?? 0))), sampleRate: rate });
  for (const channel of [0, 1]) {
    const samples = buffer.getChannelData(channel);
    let soft = 0;
    for (let n = 0; n < samples.length; n++) {
      const seconds = n / rate;
      let loud = 0.35 * Math.exp((-6.9 * seconds) / ring);
      for (const [late, share] of back) if (seconds > late) loud += share * Math.exp(-28 * (seconds - late));
      soft += 0.35 * (Math.random() * 2 - 1 - soft); // walls keep the high notes
      samples[n] = soft * loud;
    }
  }
  return buffer;
}

// The air of a place, which only changes, like the engine below: wind in gusts, machines, and what is heard far away.
function createAir() {
  const all = new GainNode(ctx, { gain: 0 });
  all.connect(output);
  room = new ConvolverNode(ctx);
  const wet = new GainNode(ctx);
  room.connect(wet).connect(output);
  const filter = new BiquadFilterNode(ctx, { type: 'bandpass' });
  const gust = new GainNode(ctx, { gain: 0 });
  filter.connect(gust).connect(all);
  // Two speeds of the same noise: one alone would be heard coming round.
  for (const playbackRate of [0.37, 0.61]) {
    const source = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true, playbackRate });
    source.connect(filter);
    source.start();
  }
  const machines = new GainNode(ctx, { gain: 0 });
  machines.connect(all);
  for (const [frequency, gain] of [[50, 1], [100.4, 0.6], [199.5, 0.2]]) {
    const source = new OscillatorNode(ctx, { frequency });
    source.connect(new GainNode(ctx, { gain })).connect(machines);
    source.start();
  }
  const echoes = new Map();
  let [blows, calls] = [0, 0]; // when the wind changes, when something is heard far away
  const later = ([from, to]) => ctx.currentTime + from + (to - from) * Math.random();
  // name: of PLACES, or null for silence.
  return (name) => {
    const now = ctx.currentTime;
    all.gain.setTargetAtTime(name ? 1 : 0, now, 0.4);
    if (!name) return;
    if (place !== PLACES[name]) {
      place = PLACES[name];
      if (!echoes.has(place)) echoes.set(place, echoOf(place));
      room.buffer = echoes.get(place);
      wet.gain.value = place.wet;
      machines.gain.value = place.hum ?? 0;
      [blows, calls] = [0, later(place.every)];
    }
    if (now > blows) {
      const [pitch, narrow, loud] = place.wind;
      filter.frequency.setTargetAtTime(about(pitch, 0.35), now, 1.2);
      filter.Q.value = narrow;
      gust.gain.setTargetAtTime(loud * (0.45 + 0.55 * Math.random()), now, 1.2);
      blows = later([1.5, 4]);
    }
    if (now > calls) {
      place.far(1.6 * Math.random() - 0.8);
      calls = later(place.every);
    }
  };
}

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

// Inside a fighter plane, and the other one that goes by. Like the car, it is heard when something changes and steps back
// when nothing does.
function createJet() {
  const reach = (param, value, seconds = 0.12) => param.setTargetAtTime(value, ctx.currentTime, seconds);
  // Noise through a filter. Two speeds of the same noise: one alone would be heard coming round.
  const breath = (type, Q) => {
    const filter = new BiquadFilterNode(ctx, { type, Q });
    const volume = new GainNode(ctx, { gain: 0 });
    const pan = new StereoPannerNode(ctx);
    const sources = [0.43, 0.71].map((playbackRate) => new AudioBufferSourceNode(ctx, { buffer: noise, loop: true, playbackRate }));
    for (const source of sources) {
      source.connect(filter);
      source.start();
    }
    filter.connect(volume).connect(pan).connect(output);
    return { pitch: filter.frequency, gain: volume.gain, pan: pan.pan };
  };
  const [roar, wind, other] = [breath('lowpass', 0.7), breath('bandpass', 0.8), breath('lowpass', 1.5)];
  const whine = new GainNode(ctx, { gain: 0 });
  whine.connect(output);
  // The blades of the turbine: two notes a little out of tune.
  const blades = [1, 1.503].map((times) => {
    const oscillator = new OscillatorNode(ctx, { type: 'triangle' });
    oscillator.connect(new GainNode(ctx, { gain: 1 / times })).connect(whine);
    oscillator.start();
    return [oscillator.frequency, times];
  });
  let usual = 0.5; // the throttle of the last seconds
  let before = 0;
  // throttle from 0 to 1; speed: 1 at cruise; g; far: meters to the other plane; side: where it is, from -1 to 1;
  // closing: how fast it comes, in m/s. leaving: the picture goes elsewhere, all of it fades slowly.
  // null when there is nothing to hear.
  return (state) => {
    const level = (param, value, seconds = 0.12) => (state && !state.leaving ? reach(param, value, seconds) : reach(param, 0, state ? 0.8 : 0.12));
    const { throttle, speed, g, far, side, closing } = state ?? { throttle: 0, speed: 0, g: 1, far: 1e4, side: 0, closing: 0 };
    const effort = Math.min(1, 3 * Math.abs(throttle - usual));
    usual += (throttle - usual) * Math.min(1, (ctx.currentTime - before) / 1.5);
    before = ctx.currentTime;
    reach(roar.pitch, 130 + 330 * throttle + 160 * effort);
    level(roar.gain, 0.042 + 0.066 * throttle + 0.05 * effort);
    for (const [frequency, times] of blades) reach(frequency, (620 + 620 * throttle) * times, 0.3);
    level(whine.gain, 0.0022 + 0.005 * effort);
    // The air tears off the wings in a hard turn.
    reach(wind.pitch, 380 + 420 * speed + 60 * Math.abs(g - 1));
    level(wind.gain, 0.034 * speed * speed + 0.012 * Math.min(8, Math.abs(g - 1)) * speed);
    reach(other.pitch, 520 * (1 + Math.max(-300, Math.min(300, closing)) / 600), 0.06);
    level(other.gain, 0.25 / (1 + (far / 60) ** 2), 0.06);
    reach(other.pan, 0.8 * side, 0.06);
  };
}

export function gameSounds(section) {
  let awake = false;
  let seen = false;
  let engine;
  let air;
  let jet;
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
  sounds.jet = (state) => {
    if (!ready() && !jet) return;
    jet ??= createJet();
    jet(ready() ? state() : null);
  };
  // The same for the air of a place: the function gives its name, or null.
  sounds.air = (where) => {
    if (!ready() && !air) return;
    air ??= createAir();
    air(ready() ? where() : null);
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
