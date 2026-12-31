import { Highway, LONG, STEP_MS } from '../../demos/highway/game.js';
import { createHighwayView } from '../../demos/highway/view.js';
import { REST } from '../scenes/parts.js';

// Goes to the freest lane, with its thrusters when it is in a hurry, and jumps when even that one is not free.
function overtake({ car, traffic }) {
  const free = [-1.5, -0.5, 0.5, 1.5].map((x) => {
    const ahead = traffic.filter((t) => t.used && Math.min(Math.abs(t.x - x), Math.abs(t.to - x)) < 0.75 && t.s + t.long / 2 > car.s - LONG);
    const gaps = ahead.map((t) => (t.s - car.s - (t.long + LONG) / 2) / Math.max(1, car.ahead - t.speed)); // in seconds
    return { x, gap: Math.min(3, ...gaps) - 0.25 * Math.abs(x - car.x), tall: ahead.some((t) => t.tall > 1 && t.s - car.s < 12) };
  });
  // A lane further away is no better than the one to cross to get there.
  const at = free.findIndex(({ x }) => Math.abs(x - car.x) <= 0.5);
  free.forEach((lane, n) => { if (Math.abs(n - at) > 1 && Math.min(...free.slice(Math.min(n, at) + 1, Math.max(n, at)).map(({ gap }) => gap)) < 0.4) lane.gap = -1; });
  const best = free.reduce((a, b) => (b.gap > a.gap ? b : a));
  const here = free.reduce((a, b) => (Math.abs(b.x - car.x) < Math.abs(a.x - car.x) ? b : a));
  const slow = here.gap < 0.75 && best.gap < 1.1;
  const turn = Math.max(-1, Math.min(1, 2.5 * (best.x - car.x) - 0.3 * car.aside));
  return [turn, 1, slow && here.gap < 0.38 ? 1 : -1, here.tall ? 1 : -1, here.gap > 1.5 && car.fuel > 0.8 ? 1 : 0, here.gap < 1.2 ? turn : 0, 0];
}

export function highway(canvas) {
  const view = createHighwayView(canvas);
  if (!view) return null;
  let game, action, wait;
  const restart = () => {
    [game, action, wait] = [new Highway(), [0, 1, -1, -1, 0, 0, 0], 0];
    view.reset(game);
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      if (game.crashed) return ++wait > REST * 5 && restart();
      view.keep(game);
      action = overtake(game);
      game.step(action);
    },
    draw: (progress, elapsed) => view.draw({ game, action, progress: game.crashed ? 1 : progress, elapsed }),
  };
}
