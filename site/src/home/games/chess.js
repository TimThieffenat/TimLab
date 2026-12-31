import { Chess, fromOf, toOf } from '../../demos/chess/game.js';
import { createChessView } from '../../demos/chess/view.js';
import chessGame from '../../data/chess/shown.json';

// Chess replays games of the tournament, already chosen when they were played: thinking here would slow the page down.
export function chess(canvas) {
  const view = createChessView(canvas);
  if (!view) return null;
  const { moves } = chessGame;
  let game, wait;
  const restart = () => {
    [game, wait] = [new Chess(), 0];
  };
  restart();
  for (let n = 0; n < 12; n++) game.play(moves[n]); // the first picture already has pieces out
  return {
    stepMs: 1100,
    step() {
      if (game.moves.length === moves.length) return ++wait > 3 && restart();
      game.play(moves[game.moves.length]);
    },
    draw(progress) {
      const real = (square) => (game.turn ? square : square ^ 56);
      const last = game.moves.at(-1);
      const [from, to] = last === undefined ? [-1, -1] : [real(fromOf(last)), real(toOf(last))];
      view.draw({
        board: Array.from({ length: 64 }, (_, square) => (game.turn ? -game.state[square ^ 56] : game.state[square])),
        from, to, progress: Math.min(1, progress * 2.8 + (wait ? 1 : 0)),
        tint: (square) => ({ green: square === from || square === to ? 0.3 : 0 }),
      });
    },
  };
}
