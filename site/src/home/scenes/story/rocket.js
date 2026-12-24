// Under Rocket: three words as the network sees them, then the network that listens to them.
import { BoxGeometry, Color } from 'three';
import voice from '../../../data/rocket-voice.json';
import { ANSWERS, createEar, PITCHES } from '../../../demos/rocket/ear.js';
import { stages } from '../../../demos/rocket/stages.js';
import { color } from '../../../demos/scene.js';
import { copies, createGround, low } from '../field.js';
import { ease } from '../parts.js';
import { clock, light, middle, size, tray } from './tools.js';

const [sun, white, sky] = [color('--sun'), color('--apple'), color('--steel')];
const shade = new Color();
const top = Math.max(...voice.flat());
const quiet = [...voice.flat()].sort((a, b) => a - b)[Math.floor(voice.length * PITCHES * 0.6)]; // the noise behind the voice
const loud = (value) => Math.max(0, (value - quiet) / (top - quiet));
const relief = (value) => shade.copy(low).lerp(sun, Math.min(1, value * 1.6)).lerp(white, Math.max(0, value * 2 - 1));

// The whole recording, which draws itself from left to right. Low pitches in front.
export const spoken = {
  size, light, still: 7,
  create(stage) {
    tray(stage);
    const cols = 74;
    const step = voice.length / cols;
    const ground = createGround(stage.scene, { x: middle, z: middle, cols, rows: PITCHES / 2, tile: 0.42, rise: 7 });
    const value = (n) => {
      const pitch = PITCHES - 2 - 2 * Math.floor(n / cols);
      const moment = voice[Math.floor((n % cols) * step)];
      return loud(Math.max(moment[pitch], moment[pitch + 1]));
    };
    const values = Array.from({ length: (cols * PITCHES) / 2 }, (_, n) => value(n));
    return (seconds) => {
      const t = seconds % 9;
      const open = 1 - ease(t, 8.2, 8.9);
      const height = (n) => values[n] * open * ease(t * 14, n % cols, (n % cols) + 5);
      ground.draw(height, (n) => relief(height(n)));
    };
  },
};

// The last second of sound, which the network hears one column at a time, and its four answers. The one it gives turns green.
export const hearing = {
  size, light, still: 2.2,
  create(stage) {
    tray(stage);
    const ground = createGround(stage.scene, { x: middle - 6, z: middle, cols: PITCHES, rows: PITCHES, tile: 0.5, rise: 5 });
    const bars = copies(stage.scene, new BoxGeometry(1, 1, 1), ANSWERS.length);
    const ear = createEar(stages.at(-1).model, 16000);
    let at = 0;
    const given = ANSWERS.map(() => 0); // how lit each answer still is
    const next = clock(30, () => {
      ear.look(voice[at], (word) => (given[ANSWERS.indexOf(word)] = 1));
      at = (at + 1) % voice.length;
    });
    return (_, elapsed) => {
      next(elapsed > 1 ? 0.2 : elapsed);
      const heard = ear.steps.slice(-PITCHES);
      const most = Math.max(2.5, ...heard.flatMap(({ sound }) => sound));
      const value = (n) => Math.max(0, (heard[(n % PITCHES) - PITCHES + heard.length]?.sound[PITCHES - 1 - Math.floor(n / PITCHES)] ?? 0) / most);
      ground.draw(value, (n) => relief(value(n)));
      ANSWERS.forEach((_, n) => {
        given[n] = Math.max(0, given[n] - elapsed / 0.9);
        const high = 0.3 + 5 * Math.max(ear.shares[n], given[n]);
        bars.put(n, middle + 7 + 2.6 * n, high / 2, middle, [1.8, high, 1.8], shade.copy(sky).lerp(sun, Math.min(1, given[n] * 3)));
      });
      bars.done();
    };
  },
};
