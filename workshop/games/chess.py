"""The rules of chess, compiled with Numba, and the search that every network plays with.

The board is always seen by the player who is about to move: their pieces are positive and their pawns go up. Playing a move
turns the board around, so one network plays both colors and the rules are written only once.

A position is 70 small numbers: 64 squares from a1 to h8 (1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king, negative for the
opponent), then the right to castle (mine on the king side, mine on the queen side, theirs, theirs), the square behind a pawn
that has just moved two squares (or -1), and the moves since the last capture or pawn move.

A move is from + 64 * to + 4096 * promotion. site/src/demos/chess/game.js is an exact copy.
"""

import numpy as np
from numba import njit

PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING = range(1, 7)
EN_PASSANT, QUIET = 68, 69
SIZE = 70
MOST_MOVES = 256  # no position has more than 218
JUMPS = np.array([(1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2)])
LINES = np.array([(0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (1, -1), (-1, -1), (-1, 1)])  # four straight, then four diagonal


def start():
    state = np.zeros(SIZE, np.int8)
    state[:8] = [ROOK, KNIGHT, BISHOP, QUEEN, KING, BISHOP, KNIGHT, ROOK]
    state[8:16] = PAWN
    state[48:56] = -PAWN
    state[56:64] = -state[:8]
    state[64:68] = 1
    state[EN_PASSANT] = -1
    return state


@njit(cache=True)
def attacked(state, square, by):
    """Is this square attacked by the player to move (by = 1) or by the opponent (by = -1)?"""
    x, y = square % 8, square // 8
    for side in (-1, 1):  # my pawns attack upward, theirs downward
        if 0 <= x + side < 8 and 0 <= y - by < 8 and state[square - 8 * by + side] == by * PAWN:
            return True
    for dx, dy in JUMPS:
        if 0 <= x + dx < 8 and 0 <= y + dy < 8 and state[square + dx + 8 * dy] == by * KNIGHT:
            return True
    for line in range(8):
        dx, dy = LINES[line]
        i, j, far = x + dx, y + dy, 1
        while 0 <= i < 8 and 0 <= j < 8:
            piece = state[i + 8 * j] * by
            if piece:
                if piece == QUEEN or piece == (ROOK if line < 4 else BISHOP) or (piece == KING and far == 1):
                    return True
                break
            i, j, far = i + dx, j + dy, far + 1
    return False


@njit(cache=True)
def in_check(state, side=1):
    for square in range(64):
        if state[square] == side * KING:
            return attacked(state, square, -side)
    return False


@njit(cache=True)
def play(state, move, out):
    """Plays the move and turns the board around, into out."""
    start, end, promotion = move % 64, move // 64 % 64, move // 4096
    piece = state[start]
    taken = state[end]
    en_passant = state[EN_PASSANT]
    for square in range(64):
        out[square ^ 56] = -state[square]
    out[start ^ 56] = 0
    out[end ^ 56] = -(promotion if promotion else piece)
    if piece == PAWN and end == en_passant:
        out[(end - 8) ^ 56] = 0
    if piece == KING and end - start == 2:
        out[7 ^ 56], out[5 ^ 56] = 0, -ROOK
    if piece == KING and start - end == 2:
        out[0 ^ 56], out[3 ^ 56] = 0, -ROOK
    out[66] = state[64] and piece != KING and start != 7
    out[67] = state[65] and piece != KING and start != 0
    out[64] = state[66] and end != 63
    out[65] = state[67] and end != 56
    out[EN_PASSANT] = -1
    if piece == PAWN and end - start == 16:  # only counts if a pawn is there to take it, or a repeated position looks new
        x = end % 8
        if (x > 0 and state[end - 1] == -PAWN) or (x < 7 and state[end + 1] == -PAWN):
            out[EN_PASSANT] = (start + 8) ^ 56
    out[QUIET] = 0 if piece == PAWN or taken else min(state[QUIET] + 1, 100)


@njit(cache=True)
def _add(state, moves, count, start, end, board):
    """Keeps the move if it does not leave the king in check."""
    promotes = state[start] == PAWN and end >= 56
    move = start + 64 * end + (4096 * QUEEN if promotes else 0)
    play(state, move, board)
    if in_check(board, -1):
        return count
    moves[count] = move
    count += 1
    if promotes:
        for piece in (ROOK, BISHOP, KNIGHT):
            moves[count] = start + 64 * end + 4096 * piece
            count += 1
    return count


@njit(cache=True)
def legal_moves(state, moves, captures=False):
    """Writes the legal moves and returns how many. captures: only those that take a piece or promote to a queen."""
    board = np.empty(SIZE, np.int8)
    count = 0
    for start in range(64):
        piece = state[start]
        if piece <= 0:
            continue
        x, y = start % 8, start // 8
        if piece == PAWN:
            if state[start + 8] == 0 and (not captures or y == 6):
                count = _add(state, moves, count, start, start + 8, board)
                if y == 1 and state[start + 16] == 0:
                    count = _add(state, moves, count, start, start + 16, board)
            for side in (-1, 1):
                end = start + 8 + side
                if 0 <= x + side < 8 and (state[end] < 0 or end == state[EN_PASSANT]):
                    count = _add(state, moves, count, start, end, board)
            continue
        directions = JUMPS if piece == KNIGHT else LINES
        first, last = (4, 8) if piece == BISHOP else (0, 4) if piece == ROOK else (0, 8)
        for line in range(first, last):
            dx, dy = directions[line]
            i, j = x + dx, y + dy
            while 0 <= i < 8 and 0 <= j < 8:
                end = i + 8 * j
                if state[end] > 0:
                    break
                if state[end] < 0 or not captures:
                    count = _add(state, moves, count, start, end, board)
                if state[end] < 0 or piece == KNIGHT or piece == KING:
                    break
                i, j = i + dx, j + dy
        if piece == KING and not captures and start == 4 and not attacked(state, 4, -1):
            if state[64] and state[5] == 0 and state[6] == 0 and not attacked(state, 5, -1):
                count = _add(state, moves, count, 4, 6, board)
            if state[65] and state[3] == 0 and state[2] == 0 and state[1] == 0 and not attacked(state, 3, -1):
                count = _add(state, moves, count, 4, 2, board)
    return count


@njit(cache=True)
def too_few(state):
    """Nobody can win: only the two kings, with at most one knight or bishop."""
    small = 0
    for square in range(64):
        piece = abs(state[square])
        if piece == KNIGHT or piece == BISHOP:
            small += 1
        elif piece and piece != KING:
            return False
    return small <= 1


@njit(cache=True)
def seen(history, count, state):
    """How many times this position, number count of the game, was already there before."""
    times = 0
    for i in range(count - 2, max(-1, count - 1 - state[QUIET]), -2):
        if np.array_equal(history[i, :QUIET], state[:QUIET]):
            times += 1
    return times


@njit(cache=True)
def count_games(state, depth):
    """How many different games of this length exist from here: the usual way to check the rules (perft)."""
    moves = np.empty(MOST_MOVES, np.int64)
    count = legal_moves(state, moves)
    if depth == 1:
        return count
    after = np.empty(SIZE, np.int8)
    total = 0
    for i in range(count):
        play(state, moves[i], after)
        total += count_games(after, depth - 1)
    return total


def from_fen(fen):
    """A position written the usual way, seen by the player to move."""
    board, turn, castling, en_passant, quiet = fen.split()[:5]
    state = np.zeros(SIZE, np.int8)
    square = 56
    for letter in board:
        if letter == "/":
            square -= 16
        elif letter.isdigit():
            square += int(letter)
        else:
            state[square] = (" PNBRQK".index(letter.upper())) * (1 if letter.isupper() else -1)
            square += 1
    state[64:68] = [letter in castling for letter in "KQkq"]
    state[EN_PASSANT] = -1 if en_passant == "-" else "abcdefgh".index(en_passant[0]) + 8 * (int(en_passant[1]) - 1)
    state[QUIET] = int(quiet)
    if turn == "b":
        turned = state.copy()
        turned[:64] = -state[np.arange(64) ^ 56]
        turned[64:68] = state[[66, 67, 64, 65]]
        turned[EN_PASSANT] = -1 if state[EN_PASSANT] < 0 else state[EN_PASSANT] ^ 56
        state = turned
    return state
