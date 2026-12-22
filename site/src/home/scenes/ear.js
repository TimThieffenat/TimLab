// PerfectPitch: a sound rolls in like a landscape, and the piano names it. Each ridge is one frequency of the sound, straight
// behind its key: the tall one is the note, the smaller ones on its right are its harmonics.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Fog, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { color, drawnTexture } from '../../demos/scene.js';
import { add, ease, paint } from './parts.js';

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const KEY = 1.3; // width of a white key
const KEYS = 19; // white keys: they go on past the edges of the picture
const FIRST = -2; // the first one, counted from the C under the left of the picture
const [FAR, SHORE] = [-22, 10.4]; // where the sound starts, and where it reaches the keys
const SPEED = 4.2;
const [COLUMNS, ROWS] = [150, 130];
const HARMONICS = [[0, 1], [12, 0.6], [19, 0.45], [24, 0.32], [28, 0.24]]; // semitones above the note, and strength

// What the app asks: a note, an interval, a chord one note at a time and then together. [second, semitones from C, length]
const SOUNDS = [
  [0, 4, 1.9],
  [2.3, 0, 0.9], [3.2, 7, 1.7],
  [5.3, 9, 0.5], [5.8, 12, 0.5], [6.3, 16, 0.5], [6.9, 9, 1.8], [6.9, 12, 1.8], [6.9, 16, 1.8],
  [9.2, 11, 1.9],
  [11.5, 5, 0.9], [12.4, 9, 1.7],
  [14.5, 7, 0.5], [15, 11, 0.5], [15.5, 14, 0.5], [16.1, 7, 1.8], [16.1, 11, 1.8], [16.1, 14, 1.8],
];
const LOOP = 18.4;
const TRAVEL = (SHORE - FAR) / SPEED;

export const still = 9.4;
export const size = 16;
export const light = { bloom: 0.4, daylight: 0.75 };

const isWhite = (note) => WHITE.includes(((note % 12) + 12) % 12);
// Middle of a key. Black ones sit between two white ones.
function keyX(note) {
  if (!isWhite(note)) return (keyX(note - 1) + keyX(note + 1)) / 2;
  return (Math.floor(note / 12) * 7 + WHITE.indexOf(((note % 12) + 12) % 12) + 1) * KEY;
}

// Loudness of a note, `age` seconds after it starts.
const loudness = (age, length) => (age <= 0 ? 0 : ease(age, 0, 0.12) * Math.exp(-age * 0.4) * (1 - ease(age, length, length + 0.7)));

function sign(text, tint) {
  const font = getComputedStyle(document.documentElement).getPropertyValue('--text');
  const map = drawnTexture(128, (ctx) => {
    ctx.font = `700 92px ${font}`;
    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 70);
  });
  const plane = new Mesh(new PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map, color: tint, transparent: true, depthWrite: false }));
  return plane;
}

export function create({ scene, sun: lamp, look }) {
  const [ink, night, green, sun, mist] = ['--ink', '--night', '--green', '--sun', '--mist'].map(color);
  scene.background = ink;
  scene.fog = new Fog(ink, 20, 42);
  lamp.position.set(size / 2 - 12, 9, 2);

  // The piano.
  const keys = new Map();
  for (let n = 0, note = FIRST * 12; n < KEYS; note++) {
    const white = isWhite(note);
    if (note < -3) continue; // out of the picture
    const shape = white ? new BoxGeometry(KEY * 0.95, 0.6, 4.6) : new BoxGeometry(KEY * 0.56, 0.7, 2.8);
    const material = paint(white ? mist : night, { roughness: 0.3, emissive: sun, emissiveIntensity: 0 });
    const [y, z] = white ? [0, SHORE + 2.4] : [0.42, SHORE + 1.5];
    const body = add(scene, shape, material, keyX(note), y, z);
    keys.set(note, { body, y, plain: material.color.clone() });
    if (white) n++;
  }
  // The names of the notes that are played, each on its key.
  const names = new Map();
  for (const [, note] of SOUNDS) {
    if (names.has(note)) continue;
    const name = sign(NAMES[note % 12], ink);
    scene.add(name);
    names.set(note, name);
  }
  add(scene, new BoxGeometry(size + 14, 0.9, 0.35), paint(ink, { roughness: 0.5 }), size / 2, 0.05, SHORE - 0.1); // the edge of the lid

  // The sound.
  const wide = size + 18;
  const sea = new PlaneGeometry(wide, SHORE - FAR, COLUMNS, ROWS).rotateX(-Math.PI / 2);
  const { position, normal } = sea.attributes;
  const tints = new BufferAttribute(new Float32Array(position.count * 3), 3);
  sea.setAttribute('color', tints);
  add(scene, sea, paint(0xffffff, { vertexColors: true, roughness: 0.6 }), size / 2, 0, (FAR + SHORE) / 2).frustumCulled = false;
  // Thin lines from left to right, like the paper of a recorder.
  const strokes = [];
  for (let row = 0; row <= ROWS; row += 2) {
    for (let n = 0; n < COLUMNS; n++) strokes.push(row * (COLUMNS + 1) + n, row * (COLUMNS + 1) + n + 1);
  }
  const paper = new BufferGeometry().setAttribute('position', position).setIndex(strokes);
  const drawn = new LineSegments(paper, new LineBasicMaterial({ color: mist, transparent: true, opacity: 0.28 }));
  drawn.position.set(size / 2, 0.015, (FAR + SHORE) / 2);
  drawn.frustumCulled = false;
  scene.add(drawn);
  const across = Array.from({ length: COLUMNS + 1 }, (_, n) => size / 2 - wide / 2 + (n / COLUMNS) * wide);
  // The shape of each note from left to right, computed once.
  const ridges = new Map(SOUNDS.map(([, note]) => [note, across.map((x) =>
    HARMONICS.reduce((sum, [up, strength]) => sum + strength * Math.exp(-(((x - keyX(note + up)) / 0.5) ** 2)), 0))]));
  // Four shades of height, ready to use.
  const shades = Array.from({ length: 64 }, (_, n) => {
    const high = n / 63;
    return new Color().copy(night).lerp(ink, 0.25).lerp(green, ease(high, 0, 0.4)).lerp(sun, ease(high, 0.25, 0.7)).lerp(mist, 0.8 * ease(high, 0.75, 1));
  });
  look(size / 2, 7.7, size - 0.6, 1.08);

  const line = new Float32Array(COLUMNS + 1);
  const heights = new Float32Array(position.count);
  const wavesAcross = across.map((x) => Math.sin(x * 1.7));
  const [stepX, stepZ] = [wide / COLUMNS, (SHORE - FAR) / ROWS];
  return (seconds) => {
    const now = seconds % LOOP;
    const age = (at) => (now - at + LOOP) % LOOP; // the end of the loop is still rolling when it starts again
    for (let row = 0; row <= ROWS; row++) {
      const late = (row / ROWS) * TRAVEL;
      const shore = ease(ROWS - row, 0, 5); // flat again where it meets the piano
      line.fill(0);
      for (const [at, note, length] of SOUNDS) {
        const since = age(at) - late;
        const loud = loudness(since, length);
        if (loud < 0.004) continue;
        const ridge = ridges.get(note);
        const swell = loud * (0.9 + 0.1 * Math.sin(since * 26)); // a string beats a little
        for (let n = 0; n <= COLUMNS; n++) line[n] += swell * ridge[n];
      }
      for (let n = 0; n <= COLUMNS; n++) {
        const height = shore * (1 - Math.exp(-line[n] * 1.4));
        const at = row * (COLUMNS + 1) + n;
        heights[at] = height * 3.4 + 0.05 * wavesAcross[n] * Math.sin(late * 7 - seconds);
        const shade = shades[Math.min(63, Math.floor(height * 80))];
        tints.array[at * 3] = shade.r;
        tints.array[at * 3 + 1] = shade.g;
        tints.array[at * 3 + 2] = shade.b;
      }
    }
    // The way each point faces, from the height of its neighbors.
    for (let at = 0; at < heights.length; at++) {
      const dx = ((heights[at - 1] ?? 0) - (heights[at + 1] ?? 0)) / (2 * stepX);
      const dz = ((heights[at - COLUMNS - 1] ?? 0) - (heights[at + COLUMNS + 1] ?? 0)) / (2 * stepZ);
      const long = Math.sqrt(dx * dx + dz * dz + 1);
      position.array[at * 3 + 1] = heights[at];
      normal.array[at * 3] = dx / long;
      normal.array[at * 3 + 1] = 1 / long;
      normal.array[at * 3 + 2] = dz / long;
    }
    position.needsUpdate = normal.needsUpdate = tints.needsUpdate = true;

    // The keys answer when the sound reaches them.
    const pressed = new Map();
    for (const [at, note, length] of SOUNDS) {
      const since = (age(at) - TRAVEL + LOOP) % LOOP;
      pressed.set(note, Math.max(pressed.get(note) ?? 0, ease(since, 0, 0.08) * (1 - ease(since, length, length + 0.35))));
    }
    for (const [note, down] of pressed) {
      const { body, y, plain } = keys.get(note);
      body.position.y = y - 0.16 * down;
      body.material.color.copy(plain).lerp(sun, down);
      body.material.emissiveIntensity = 0.7 * down;
      const name = names.get(note);
      name.visible = down > 0.05;
      name.material.opacity = down;
      name.position.set(body.position.x, body.position.y + (isWhite(note) ? 0.31 : 0.36), SHORE + (isWhite(note) ? 3.5 : 2.3));
    }
  };
}
