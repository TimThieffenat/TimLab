// Under Digits: the filters that training makes out of noise, a drawing that goes to the middle, and real mistakes.
import { Color } from 'three';
import misread from '../../../data/misread.json';
import { ink, prepared, SIDE, WRITTEN } from '../../../demos/digits/pen.js';
import { stages } from '../../../demos/digits/stages.js';
import { color } from '../../../demos/scene.js';
import { createGround, low } from '../field.js';
import { ease, mix } from '../parts.js';
import { light, middle, size, tray } from './tools.js';

const [sun, white] = [color('--sun'), color('--apple')];
const shade = new Color();

// The filters of the first layer, from one stage of the training to the next.
export const filters = {
  size, light, still: 9.5,
  create(stage) {
    tray(stage);
    const HOLD = 1.6;
    const looks = stages.map(({ model }) => model.layers[0].weight.map(([filter]) => {
      const top = Math.max(...filter.flat().map(Math.abs));
      return filter.flat().map((weight) => weight / top);
    }));
    const grounds = looks[0].map((_, n) => createGround(stage.scene, {
      x: middle + (n - (looks[0].length - 1) / 2) * 7.8, z: middle, cols: 5, rows: 5, tile: 1.3, rise: 1.3,
    }));
    return (seconds) => {
      const t = seconds % ((looks.length + 1) * HOLD);
      const now = Math.min(looks.length - 1, Math.floor(t / HOLD));
      const share = now ? ease(t - now * HOLD, 0, 0.9) : 1;
      grounds.forEach((ground, n) => {
        const weight = (k) => mix(looks[Math.max(0, now - 1)][n][k], looks[now][n][k], share);
        ground.draw((k) => Math.abs(weight(k)), (k) => shade.copy(low).lerp(weight(k) > 0 ? sun : white, Math.abs(weight(k))));
      });
    };
  },
};

const board = (scene, x, tile = 0.56) => createGround(scene, { x, z: middle, cols: SIDE, rows: SIDE, tile, rise: 2.4 });
const show = (ground, picture, tint, open = 1) => ground.draw((n) => picture[n] * open, (n) => shade.copy(low).lerp(tint, picture[n] * open));

// Small, large or in a corner on the left, always the same on the right: what the network sees.
export const centered = {
  size, light, still: 3,
  create(stage) {
    tray(stage);
    const [drawn, seen] = [board(stage.scene, middle - 8.4), board(stage.scene, middle + 8.4)];
    const TURN = 2.4;
    const PLACES = [[0.45, 1, 1], [0.6, 11, 9], [0.35, 17, 2], [1.1, -1.5, -1.5], [0.5, 1, 13]]; // zoom, then where
    let before = -1;
    let result;
    return (seconds) => {
      const turn = Math.floor(seconds / TURN);
      const at = (n) => PLACES[(n + PLACES.length) % PLACES.length];
      const share = ease(seconds - turn * TURN, 0, 0.8);
      const [zoom, x, y] = at(turn).map((value, n) => mix(at(turn - 1)[n], value, share));
      const strokes = WRITTEN[5].map((stroke) => stroke.map(([px, py]) => [px * zoom + x, py * zoom + y]));
      if (share === 1 && before === turn) return; // nothing moves
      before = share === 1 ? turn : -1;
      result = prepared(strokes);
      show(drawn, ink(strokes), white);
      show(seen, result, sun);
    };
  },
};

// Digits of the exam that it reads wrong: on the left as they were written, on the right what it reads.
export const misreads = {
  size, light, still: 2,
  create(stage) {
    tray(stage);
    const [written, answered] = [board(stage.scene, middle - 8.4), board(stage.scene, middle + 8.4)];
    const TURN = 3.4;
    const pictures = misread.map(({ image }) => image.map((value) => value / 255));
    const answers = misread.map(({ read }) => ink(WRITTEN[read]));
    return (seconds) => {
      const n = Math.floor(seconds / TURN) % misread.length;
      const t = seconds % TURN;
      const close = 1 - ease(t, TURN - 0.4, TURN);
      show(written, pictures[n], white, ease(t, 0, 0.4) * close);
      show(answered, answers[n], sun, ease(t, 0.8, 1.3) * close);
    };
  },
};
