// PerfectPitch: a note sounds as a wave, higher notes having shorter waves. A key answers: green when it is the right one.
import { BoxGeometry, InstancedMesh, Object3D, SphereGeometry } from 'three';
import { color } from '../../demos/scene.js';
import { add, ease, paint } from './parts.js';

const TURN = 4; // seconds for one note
const BEADS = 160;
const WHITE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16]; // in semitones, from C to E
const BLACK = [1, 3, 6, 8, 10, 13, 15];
// The note played, then the key pressed: some answers are wrong, and the right key then lights up.
const ROUNDS = [[7, 7], [4, 5], [12, 12], [2, 2], [9, 7], [14, 14], [0, 0], [11, 11]];

export const still = 2.6;
export const size = 12;
export const light = { bloom: 0.4, daylight: 0.6 };

export function create({ scene, look }) {
  scene.background = color('--ink');
  const keys = new Map();
  WHITE.forEach((note, n) => {
    const material = paint(color('--mist'), { roughness: 0.3, emissive: color('--sun'), emissiveIntensity: 0 });
    keys.set(note, add(scene, new BoxGeometry(1.12, 0.6, 4.4), material, 0.6 + n * 1.2, 0, 8));
  });
  for (const note of BLACK) {
    const before = WHITE.indexOf(note - 1);
    const material = paint(color('--night'), { roughness: 0.3, emissive: color('--sun'), emissiveIntensity: 0 });
    keys.set(note, add(scene, new BoxGeometry(0.66, 0.7, 2.7), material, 1.2 + before * 1.2, 0.4, 7.1));
  }
  for (const key of keys.values()) key.userData = { y: key.position.y, plain: key.material.color.clone() };

  const wave = new InstancedMesh(new SphereGeometry(0.09, 10, 8), paint(color('--sun'), { emissive: color('--sun'), emissiveIntensity: 1.5 }), BEADS);
  wave.frustumCulled = false;
  scene.add(wave);
  const pose = new Object3D();
  look(size / 2 + 0.07, size / 2 + 0.3, 13.1, 0.8);

  return (seconds) => {
    const [note, answer] = ROUNDS[Math.floor(seconds / TURN) % ROUNDS.length];
    const t = seconds % TURN;
    const loud = ease(t, 0.1, 0.5) * (1 - ease(t, 2.2, 3.8));
    const cycles = 3 * 2 ** (note / 12);
    for (let n = 0; n < BEADS; n++) {
      const share = n / (BEADS - 1);
      const height = 0.95 * loud * Math.sin(share * Math.PI) * Math.sin(2 * Math.PI * cycles * share - seconds * 9);
      pose.position.set(share * size, 1.3 + height, 3.6);
      pose.updateMatrix();
      wave.setMatrixAt(n, pose.matrix);
    }
    wave.instanceMatrix.needsUpdate = true;

    const press = ease(t, 1.6, 1.75) * (1 - ease(t, 3, 3.3));
    const reveal = ease(t, 2.2, 2.4) * (1 - ease(t, 3.4, 3.8)); // the right key, after a wrong answer
    for (const [key, { position, material, userData }] of keys) {
      const down = key === answer ? press : 0;
      const right = key === note ? (note === answer ? press : reveal) : 0;
      position.y = userData.y - 0.2 * down;
      material.color.copy(userData.plain).lerp(color(right ? '--sun' : '--steel'), Math.max(right, down));
      material.emissiveIntensity = 0.9 * right;
    }
  };
}
