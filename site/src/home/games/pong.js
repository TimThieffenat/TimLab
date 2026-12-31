import { PADDLE, Pong } from '../../demos/pong/game.js';
import { createPongView } from '../../demos/pong/view.js';
import { mix } from '../scenes/parts.js';

export function pong(canvas) {
  const view = createPongView(canvas);
  if (!view) return null;
  let game = new Pong();
  const look = () => ({ x: game.x, y: game.y, vx: game.vx, tops: game.paddles, points: game.score[0] + game.score[1] });
  let before = look();
  // Each player follows the ball once it is coming.
  const follow = (player) => {
    if (game.vx > 0 !== Boolean(player)) return 0;
    const gap = game.y + 0.5 - (game.paddles[player] + PADDLE / 2);
    return gap < -0.6 ? 1 : gap > 0.6 ? 2 : 0;
  };
  return {
    stepMs: 65,
    step() {
      if (game.done) game = new Pong();
      before = look();
      game.step([follow(0), follow(1)]);
      const scored = look().points !== before.points;
      if (!scored && Math.sign(game.vx) !== Math.sign(before.vx)) view.flash(before.vx < 0 ? 0 : 1);
    },
    draw(progress, elapsed) {
      const jumped = look().points !== before.points; // after a point the ball is back in the middle
      const share = jumped ? 1 : progress;
      view.draw({
        x: mix(before.x, game.x, share),
        y: mix(before.y, game.y, share),
        tops: game.paddles.map((top, player) => mix(before.tops[player], top, progress)),
        jumped,
        elapsed,
      });
    },
  };
}
