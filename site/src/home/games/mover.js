import { createBlocksView } from '../../demos/blocks/view.js';
import { Mover, ROOMS, STEP_MS } from '../../demos/mover/game.js';
import { timeline as movers } from '../../demos/mover/networks.js';
import { predict } from '../../demos/neurotrain.js';
import { mix, REST } from '../scenes/parts.js';

export function mover(canvas) {
  const view = createBlocksView(canvas);
  if (!view) return null;
  let game, before, now, wait, round = 2; // the first room with a gap
  const look = () => [game.slider.slice(0, 3), ...game.world.falling.map((_, block) => game.where(block))];
  const restart = () => {
    game = new Mover(ROOMS[round++ % ROOMS.length]);
    const [wide, deep] = game.size;
    view.setPlace({ room: [-wide, -deep, wide, deep, 3], blocks: game.blocks });
    before = now = look();
    wait = 0;
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      if (game.done) return ++wait > REST * 3 && restart();
      game.step(predict(movers.at(-1).model, game.observe()));
      [before, now] = [now, look()];
    },
    draw(progress, elapsed) {
      const [at, ...crates] = now.map((end, n) => end.map((value, axis) => mix(before[n][axis], value, game.done ? 1 : progress)));
      view.draw({
        players: [{ kind: 'runner', at, way: [game.slider[3], game.slider[5]], holds: game.held >= 0, block: game.held < 0 ? undefined : crates[game.held] }],
        crates: crates.map((spot, block) => ({ at: spot, cargo: block === 0 })), goal: game.button, pressed: game.won, close: true, elapsed,
      });
    },
  };
}
