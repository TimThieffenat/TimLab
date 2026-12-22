// Under Pong: where the ball hits decides where it goes, and the AI that learned against itself.
import { BoxGeometry, Color } from 'three';
import ai from '../../../data/pong/00600.json';
import { activations } from '../../../demos/network.js';
import { PADDLE, Pong, SIZE, STEP_MS } from '../../../demos/pong/game.js';
import { color } from '../../../demos/scene.js';
import { balls, copies, high, low } from '../field.js';
import { ease, mix } from '../parts.js';
import { clock, light, middle, rod, size, tray } from './tools.js';

const [sun, white, sky] = [color('--sun'), color('--apple'), color('--sky')];

export const angles = {
  size, light, still: 7.4,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const HITS = [0, -0.45, 0.45, -0.9, 0.9]; // as in demos/pong/game.js: the farther from the middle, the steeper
    const TURN = 1.8;
    const [LEFT, FAR] = [6, 29];
    const paddle = copies(scene, new BoxGeometry(1.2, 1.2, 7), 1);
    const ball = balls(scene, 1, 0.75);
    const trails = HITS.map((hit) => rod(scene, color('--sun').lerp(color('--night'), Math.abs(hit) * 0.7), 0.24, 0.4));
    // The paddle moves, the ball always comes along the middle.
    const place = (n) => middle - (HITS[n] ?? 0) * 3.5;
    return (seconds) => {
      const t = seconds % (HITS.length * TURN + 2);
      const now = Math.min(HITS.length - 1, Math.floor(t / TURN));
      const since = t - now * TURN;
      const z = mix(now ? place(now - 1) : middle, place(now), ease(since, 0, 0.6));
      paddle.put(0, LEFT - 1.5, 0.6, z, 1, sky);
      paddle.done();
      const out = (n) => [FAR, middle + HITS[n] * 9];
      const back = ease(since, 0.8, 1.7);
      const [x, bz] = since < 0.8 ? [mix(FAR, LEFT, since / 0.8), middle] : [mix(LEFT, FAR, back), mix(middle, out(now)[1], back)];
      ball.put(0, x, 0.8, bz, back < 1 ? 1 : 0, white);
      ball.done();
      trails.forEach((trail, n) => trail(LEFT, middle, ...out(n), n < now ? 1 : n === now ? back : 0));
    };
  },
};

// The real game and the real network, on both sides.
export const selfplay = {
  size, light, still: 5,
  create(stage) {
    const { scene } = stage;
    tray(stage);
    const UNIT = 17 / SIZE;
    const NEURONS = 12;
    const at = (v) => (v - SIZE / 2) * UNIT;
    const blocks = copies(scene, new BoxGeometry(1, 1, 1), 5, { roughness: 0.7 });
    const minds = balls(scene, NEURONS * 2, 0.6);
    const tint = new Color();
    let game = new Pong();
    let lights = Array(NEURONS * 2).fill(0);
    let before = [game.x, game.y];
    const play = clock(STEP_MS * 1.3, () => {
      if (game.done) game = new Pong();
      before = [game.x, game.y];
      const { score: [a, b] } = game;
      const columns = [0, 1].map((player) => activations(ai.model, game.observe(player)));
      lights = columns.flatMap(([, neurons]) => neurons.map((v) => Math.abs(v) / Math.max(0.001, ...neurons.map(Math.abs))));
      game.step(columns.map((all) => all.at(-1).indexOf(Math.max(...all.at(-1)))));
      if (game.score[0] !== a || game.score[1] !== b) before = [game.x, game.y];
    });
    const shown = [...lights];
    return (seconds, elapsed) => {
      const share = play(elapsed);
      blocks.put(0, middle, 0.1, middle, [17, 0.2, 17], low);
      blocks.put(1, middle, 0.25, middle, [0.15, 0.2, 17], high);
      game.paddles.forEach((top, player) => blocks.put(2 + player, middle + (player ? 1 : -1) * (8.5 - UNIT / 2), 0.6, middle + at(top + PADDLE / 2), [UNIT * 0.8, 1, PADDLE * UNIT], sun));
      blocks.put(4, middle + at(mix(before[0], game.x, share) + 0.5), 0.7, middle + at(mix(before[1], game.y, share) + 0.5), UNIT * 0.8, white);
      blocks.done();
      shown.forEach((value, n) => {
        shown[n] = mix(value, lights[n], Math.min(1, elapsed * 9));
        const side = n < NEURONS ? -1 : 1;
        minds.put(n, middle + side * (11.5 + (n % 2) * 2), 0.6, middle + (Math.floor((n % NEURONS) / 2) - 2.5) * 2.7, 0.8 + 0.4 * shown[n], tint.copy(high).multiplyScalar(0.45).lerp(sun, shown[n]));
      });
      minds.done();
    };
  },
};
