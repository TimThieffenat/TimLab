// The words of the Chess page: the networks and the moves.
import { fromOf, inCheck, legalMoves, PAWN, play, promotionOf, toOf } from './game.js';

// How each network reads the board, from the simplest to the most elaborate.
export const NETWORKS = {
  squares: { name: 'Squares', reads: 'One input per square: a number says which piece is there, from 1 for a pawn to 6 for a king, negative for the opponent.' },
  pieces: { name: 'Switches', reads: '768 inputs, on or off: one for each kind of piece on each square.' },
  cnn: { name: 'CNN', reads: 'Twelve pictures of the board, one per kind of piece. Small filters of 3 by 3 squares slide over them, looking for patterns.' },
  gru: { name: 'GRU', reads: 'It reads the board one row at a time, from its own side to the other, and keeps what matters in a memory of 32 numbers.' },
  attention: { name: 'Attention', reads: 'Each piece looks at all the others and picks those that matter to it, as in the networks that write text.' },
};


const SIGNS = ['', '♟', '♞', '♝', '♜', '♛', '♚'];
const signOf = (piece) => SIGNS[piece];
const squareName = (square) => 'abcdefgh'[square % 8] + ((square >> 3) + 1);

// The usual name of a move, for example ♞f3 or exd5. state: before the move, seen by its player. turn: 0 for white.
export function nameOf(state, move, turn) {
  const [from, to] = [fromOf(move), toOf(move)];
  const real = (square) => (turn ? square ^ 56 : square); // the player with black sees the board turned
  const piece = state[from];
  const after = play(state, move);
  const end = !inCheck(after) ? '' : legalMoves(after).length ? '+' : '#';
  if (piece === 6 && Math.abs(to - from) === 2) return (to > from ? 'O-O' : 'O-O-O') + end;
  const takes = state[to] || (piece === PAWN && from % 8 !== to % 8) ? 'x' : '';
  if (piece === PAWN) return (takes ? squareName(real(from))[0] + takes : '') + squareName(real(to)) + (promotionOf(move) ? `=${signOf(promotionOf(move))}` : '') + end;
  const twins = legalMoves(state).filter((other) => toOf(other) === to && fromOf(other) !== from && state[fromOf(other)] === piece).map(fromOf);
  const column = twins.length && twins.every((other) => other % 8 !== from % 8);
  const which = !twins.length ? '' : column ? squareName(real(from))[0] : twins.every((other) => other >> 3 !== from >> 3) ? squareName(real(from))[1] : squareName(real(from));
  return signOf(piece) + which + takes + squareName(real(to)) + end;
}
