// Under Chess: five ways to read a board, a game the AI played against itself, how it looks ahead, and what each network
// looks at. The game and the numbers are real: they come from workshop/train_chess.py.
import { Group } from 'three';
import shown from '../../../data/chess/shown.json';
import { fromOf, play, start, toOf } from '../../../demos/chess/game.js';
import { chessSet } from '../../../demos/chess/view.js';
import { color } from '../../../demos/scene.js';
import { balls } from '../field.js';
import { ease } from '../parts.js';
import { light, middle, rod, size, tray } from './tools.js';

const [sun, white, gray, ink] = [color('--sun'), color('--apple'), color('--steel'), color('--ink')];
const faint = gray.clone().lerp(ink, 0.6);

// The whole game, each position seen by white.
const history = shown.moves.reduce((all, move) => [...all, play(all.at(-1), move)], [start()]);
const boards = history.map((state, n) => Array.from({ length: 64 }, (_, square) => (n % 2 ? -state[square ^ 56] : state[square])));
const real = (square, n) => (n % 2 ? square ^ 56 : square); // move number n, seen by white

function lay(stage, scale, x = middle, z = middle) {
  const group = new Group();
  group.scale.setScalar(scale);
  group.position.set(x - 4.5 * scale, 0, z - 4.5 * scale);
  stage.scene.add(group);
  return chessSet(group);
}
const at = (square) => [middle + ((square % 8) - 3.5) * 2.1, middle + (3.5 - (square >> 3)) * 2.1];

// One square at a time, then one kind of piece, a filter, a row, and a piece that looks at the others.
export const readings = {
  size, light, still: 7.6,
  create(stage) {
    tray(stage, 21);
    const set = lay(stage, 2.1);
    const board = boards[shown.middle];
    const placed = board.flatMap((piece, square) => (piece ? [square] : []));
    const [from] = placed.filter((square) => Math.abs(board[square]) === 5).concat(placed);
    const rods = placed.filter((square) => square !== from).map((square) => [square, rod(stage.scene, sun, 0.16, 2.4)]);
    const ways = [
      (t) => (square) => square === Math.floor(t * 16),
      (t) => (square) => board[square] === [1, 2, 3, 4, 5, 6, -1, -2][Math.floor(t * 2)],
      (t) => (square) => Math.abs((square % 8) - 1 - Math.floor(t * 6) % 6) < 2 && Math.abs((square >> 3) - 6 + Math.floor(t * 1.5)) < 2,
      (t) => (square) => square >> 3 === Math.floor(t * 2),
      () => (square) => square === from,
    ];
    return (seconds) => {
      const now = Math.floor(seconds / 4) % ways.length;
      const read = ways[now](seconds % 4);
      set.draw({ board, tint: (square) => ({ green: read(square) ? 0.7 : 0 }) });
      const share = now === 4 ? ease(seconds % 4, 0, 1.4) : 0;
      for (const [square, line] of rods) line(...at(from), ...at(square), share);
    };
  },
};

// The game, with a bar on the side: how sure the white player is to win.
export const alone = {
  size, light, still: 24,
  create(stage) {
    tray(stage, 34);
    const set = lay(stage, 2.05, middle - 3);
    const [own, other] = [rod(stage.scene, white, 1.6, 0.8), rod(stage.scene, faint, 1.6, 0.8)];
    const x = middle + 11;
    let sure = 0.5;
    return (seconds, elapsed) => {
      const last = boards.length - 1;
      const step = Math.min(last, Math.floor(seconds % (last + 5)));
      const move = shown.moves[step - 1];
      const [from, to] = step ? [real(fromOf(move), step - 1), real(toOf(move), step - 1)] : [-1, -1];
      set.draw({ board: boards[step], from, to, progress: step === last ? 1 : Math.min(1, ((seconds % (last + 5)) - step) * 2.5), tint: (square) => ({ green: square === from || square === to ? 0.3 : 0 }) });
      sure += (0.5 + shown.values[step] / 2 - sure) * Math.min(1, elapsed * 4);
      own(x, middle + 9, x, middle + 9 - 18 * sure);
      other(x, middle - 9, x, middle - 9 + 18 * (1 - sure));
    };
  },
};

// Its moves, then the replies to each. As soon as one reply is bad enough, the others are not worth a look.
const REPLIES = [[0.6, 0.45, 0.7, 0.5], [0.55, 0.2], [0.8, 0.62, 0.55, 0.75], [0.3], [0.7, 0.4]]; // looked at, out of 4
export const ahead = {
  size, light, still: 9,
  create(stage) {
    tray(stage);
    const nodes = balls(stage.scene, 1 + 5 * 5, 0.75);
    const top = [middle, 9];
    const moves = REPLIES.map((_, n) => [middle + (n - 2) * 6.4, 16]);
    const spots = moves.flatMap(([x], n) => [0, 1, 2, 3].map((r) => ({ n, r, x: x + (r - 1.5) * 1.5, z: 23, order: REPLIES.slice(0, n).flat().length + r })));
    const [stems, leaves] = [moves.map(() => rod(stage.scene, gray, 0.22)), spots.map(() => rod(stage.scene, gray, 0.14))];
    const chosen = rod(stage.scene, sun, 0.36, 0.8);
    const worst = REPLIES.map((values) => Math.min(...values));
    const best = worst.indexOf(Math.max(...worst));
    return (seconds) => {
      const t = seconds % 13;
      nodes.put(0, top[0], 0.8, top[1], 1.3, white);
      moves.forEach(([x, z], n) => {
        const born = ease(t, 0.2 + n * 0.1, 0.8 + n * 0.1);
        stems[n](...top, x, z, born);
        const known = t > 1.5 + 0.5 * (REPLIES.slice(0, n + 1).flat().length);
        nodes.put(1 + n, x, 0.8, z, born, known && n === best && t > 9 ? sun : known && n !== best ? faint : white);
      });
      spots.forEach(({ n, r, x, z, order }, i) => {
        const seen = r < REPLIES[n].length ? ease(t, 1.5 + 0.5 * order, 1.9 + 0.5 * order) : 0;
        leaves[i](...moves[n], x, z, seen);
        nodes.put(6 + i, x, 0.7, z, r < REPLIES[n].length ? 0.75 * seen : 0.35 * ease(t, 1, 1.5), r >= REPLIES[n].length ? faint : REPLIES[n][r] === worst[n] ? sun : white);
      });
      chosen(...top, ...moves[best], ease(t, 9, 9.8));
      nodes.done();
    };
  },
};

// The same position, as each of the five networks weighs its pieces.
export const looks = {
  size, light, still: 0.5,
  create(stage) {
    tray(stage, 21);
    const set = lay(stage, 2.1);
    let [now, before] = [0, 0];
    return (seconds) => {
      const turn = Math.floor(seconds / 3) % shown.looks.length;
      if (turn !== now) [before, now] = [now, turn];
      const share = ease(seconds % 3, 0, 0.6);
      set.draw({ board: boards[shown.middle], tint: (square) => ({ green: shown.looks[before][square] * (1 - share) + shown.looks[now][square] * share }) });
    };
  },
};
