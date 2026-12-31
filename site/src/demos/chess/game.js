// The rules of chess, an exact copy of workshop/games/chess.py: a change in one must go into the other.
//
// The board is always seen by the player who is about to move: their pieces are positive and their pawns go up. Playing a
// move turns the board around. A position is 70 numbers: 64 squares from a1 to h8 (1 pawn, 2 knight, 3 bishop, 4 rook,
// 5 queen, 6 king, negative for the opponent), the right to castle (mine on the king side, on the queen side, theirs, theirs),
// the square behind a pawn that has just moved two squares (or -1), and the moves since the last capture or pawn move.
// A move is from + 64 * to + 4096 * promotion.
export const [PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING] = [1, 2, 3, 4, 5, 6];
const [EN_PASSANT, QUIET] = [68, 69];
const JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const LINES = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, -1], [-1, 1]]; // four straight, then four diagonal

export const fromOf = (move) => move % 64;
export const toOf = (move) => (move >> 6) % 64;
export const promotionOf = (move) => move >> 12;

export function start() {
  const state = new Int8Array(70);
  const row = [ROOK, KNIGHT, BISHOP, QUEEN, KING, BISHOP, KNIGHT, ROOK];
  row.forEach((piece, x) => {
    state[x] = piece;
    state[8 + x] = PAWN;
    state[48 + x] = -PAWN;
    state[56 + x] = -piece;
  });
  state.fill(1, 64, 68);
  state[EN_PASSANT] = -1;
  return state;
}

const inside = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8;

// Is this square attacked by the player to move (by = 1) or by the opponent (by = -1)?
function attacked(state, square, by) {
  const [x, y] = [square % 8, square >> 3];
  for (const side of [-1, 1]) if (inside(x + side, y - by) && state[square - 8 * by + side] === by * PAWN) return true;
  for (const [dx, dy] of JUMPS) if (inside(x + dx, y + dy) && state[square + dx + 8 * dy] === by * KNIGHT) return true;
  for (let line = 0; line < 8; line++) {
    const [dx, dy] = LINES[line];
    for (let far = 1, i = x + dx, j = y + dy; inside(i, j); far++, i += dx, j += dy) {
      const piece = state[i + 8 * j] * by;
      if (!piece) continue;
      if (piece === QUEEN || piece === (line < 4 ? ROOK : BISHOP) || (piece === KING && far === 1)) return true;
      break;
    }
  }
  return false;
}

export function inCheck(state, side = 1) {
  const king = state.indexOf(side * KING);
  return king >= 0 && king < 64 && attacked(state, king, -side);
}

// The position after the move, turned around.
export function play(state, move) {
  const [from, to, promotion] = [fromOf(move), toOf(move), promotionOf(move)];
  const piece = state[from];
  const out = new Int8Array(70);
  for (let square = 0; square < 64; square++) out[square ^ 56] = -state[square];
  out[from ^ 56] = 0;
  out[to ^ 56] = -(promotion || piece);
  if (piece === PAWN && to === state[EN_PASSANT]) out[(to - 8) ^ 56] = 0;
  if (piece === KING && to - from === 2) [out[7 ^ 56], out[5 ^ 56]] = [0, -ROOK];
  if (piece === KING && from - to === 2) [out[0 ^ 56], out[3 ^ 56]] = [0, -ROOK];
  out[66] = state[64] && piece !== KING && from !== 7 ? 1 : 0;
  out[67] = state[65] && piece !== KING && from !== 0 ? 1 : 0;
  out[64] = state[66] && to !== 63 ? 1 : 0;
  out[65] = state[67] && to !== 56 ? 1 : 0;
  // Only counts if a pawn is there to take it, or a repeated position looks new.
  const beside = piece === PAWN && to - from === 16 && ((to % 8 > 0 && state[to - 1] === -PAWN) || (to % 8 < 7 && state[to + 1] === -PAWN));
  out[EN_PASSANT] = beside ? (from + 8) ^ 56 : -1;
  out[QUIET] = piece === PAWN || state[to] ? 0 : Math.min(state[QUIET] + 1, 100);
  return out;
}

// captures: only the moves that take a piece or promote to a queen.
export function legalMoves(state, captures = false) {
  const moves = [];
  const add = (from, to) => {
    const promotes = state[from] === PAWN && to >= 56;
    const move = from + 64 * to + (promotes ? 4096 * QUEEN : 0);
    if (inCheck(play(state, move), -1)) return;
    moves.push(move);
    if (promotes) for (const piece of [ROOK, BISHOP, KNIGHT]) moves.push(from + 64 * to + 4096 * piece);
  };
  for (let from = 0; from < 64; from++) {
    const piece = state[from];
    if (piece <= 0) continue;
    const [x, y] = [from % 8, from >> 3];
    if (piece === PAWN) {
      if (!state[from + 8] && (!captures || y === 6)) {
        add(from, from + 8);
        if (y === 1 && !state[from + 16]) add(from, from + 16);
      }
      for (const side of [-1, 1]) {
        const to = from + 8 + side;
        if (x + side >= 0 && x + side < 8 && (state[to] < 0 || to === state[EN_PASSANT])) add(from, to);
      }
      continue;
    }
    const lines = piece === KNIGHT ? JUMPS : piece === BISHOP ? LINES.slice(4) : piece === ROOK ? LINES.slice(0, 4) : LINES;
    for (const [dx, dy] of lines) {
      for (let i = x + dx, j = y + dy; inside(i, j); i += dx, j += dy) {
        const to = i + 8 * j;
        if (state[to] > 0) break;
        if (state[to] < 0 || !captures) add(from, to);
        if (state[to] < 0 || piece === KNIGHT || piece === KING) break;
      }
    }
    if (piece === KING && !captures && from === 4 && !attacked(state, 4, -1)) {
      if (state[64] && !state[5] && !state[6] && !attacked(state, 5, -1)) add(4, 6);
      if (state[65] && !state[3] && !state[2] && !state[1] && !attacked(state, 3, -1)) add(4, 2);
    }
  }
  return moves;
}

// Nobody can win: only the two kings, with at most one knight or bishop.
function tooFew(state) {
  let small = 0;
  for (let square = 0; square < 64; square++) {
    const piece = Math.abs(state[square]);
    if (piece === KNIGHT || piece === BISHOP) small++;
    else if (piece && piece !== KING) return false;
  }
  return small <= 1;
}

export const isDead = (state) => state[QUIET] >= 100 || tooFew(state);

// How many times this position, number count of the game, was already there before.
export function seen(history, count, state) {
  let times = 0;
  for (let i = count - 2; i >= Math.max(0, count - state[QUIET]); i -= 2) {
    if (history[i].every((value, n) => n === QUIET || value === state[n])) times++;
  }
  return times;
}

// A whole game. history: every position, the last one being the current one, each seen by the player to move.
export class Chess {
  constructor() {
    this.history = [start()];
    this.moves = []; // each one seen by the player who made it
    this.update();
  }

  get state() { return this.history.at(-1); }
  get turn() { return this.moves.length % 2; } // 0: white, 1: black

  update() {
    this.legal = legalMoves(this.state);
    this.check = inCheck(this.state);
    const again = seen(this.history, this.history.length - 1, this.state) >= 2;
    // How the game ended, or null: the player to move is mated, or nobody can win anymore.
    this.end = !this.legal.length ? (this.check ? 'mate' : 'stalemate') : again ? 'repetition' : tooFew(this.state) ? 'material' : this.state[QUIET] >= 100 ? 'fifty' : null;
  }

  play(move) {
    this.history.push(play(this.state, move));
    this.moves.push(move);
    this.update();
  }

  undo() {
    this.history.pop();
    this.moves.pop();
    this.update();
  }
}
