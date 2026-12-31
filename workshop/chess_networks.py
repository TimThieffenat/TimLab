"""Five ways to look at a chessboard: the networks that play chess, built with NeuroTrain.

They all answer the same question, how good is this position for the player about to move, from -1 (lost) to 1 (won), and they
all choose their moves the same way (think() below). Only the way they read the board changes.

- squares: one input per square, holding a number for the piece;
- pieces: one input per piece and per square, 768 switches, on or off;
- cnn: twelve pictures of the board, one per kind of piece, read by small filters;
- gru: reads the board row by row, with a memory;
- attention: each piece looks at all the others, the way a transformer does.

NeuroTrain trains them. To play thousands of games, evaluate() does the same math compiled with Numba, on all the weights in a
row. site/src/demos/chess/networks.js is an exact copy. Numba does not keep the compiled functions (cache=True) from one run
to the next: with functions that call themselves, it crashes.
"""

import numpy as np
from numba import njit

from brain import Linear, NeuralNetwork, Tensor, relu
from games.chess import MOST_MOVES, QUIET, SIZE, in_check, legal_moves, play, seen, too_few
from Core.activation import tanh
from Core.attention import SelfAttention
from Core.convolution import Conv2D, Flatten
from Core.layer import Layer
from Core.recurrent import GRU

KINDS = ["squares", "pieces", "cnn", "gru", "attention"]
SQUARES, PIECES, CNN, GRU_ROWS, ATTENTION = range(5)
FILTERS, MEMORY = 16, 32
FEATURES, HEADS, ROUNDS = 32, 4, 1


class PieceAttention(Layer):
    """One item per piece on the board: what it is and where it stands. One round of attention, then the average."""

    def __init__(self):
        self.embedding = Linear(76, FEATURES, bias=False)  # 12 kinds of pieces and 64 squares: each has its own row, added up
        self.rounds = [(SelfAttention(FEATURES, HEADS), Linear(FEATURES, 2 * FEATURES), Linear(2 * FEATURES, FEATURES)) for _ in range(ROUNDS)]

    def forward(self, codes: Tensor):
        """codes: 32 pieces per board, each with 2 switches on out of 76, or none for the pieces already taken."""
        present = codes.data.any(2)
        x = self.embedding(codes)
        for attention, wide, narrow in self.rounds:
            x = x + attention.forward(x, present)
            x = x + narrow(relu(wide(x)))
        shares = (present / present.sum(1, keepdims=True))[..., None].astype(np.float32)
        return (x * shares).sum(axis=1)

    def parameters(self):
        layers = [self.embedding, *(layer for one in self.rounds for layer in one)]
        return [parameter for layer in layers for parameter in layer.parameters()]


def build(kind):
    name = KINDS[kind]
    model = NeuralNetwork()
    if name == "squares":
        model.add(Linear(64, 128)).add(relu).add(Linear(128, 64)).add(relu).add(Linear(64, 1))
    elif name == "pieces":
        model.add(Linear(768, 64)).add(relu).add(Linear(64, 32)).add(relu).add(Linear(32, 1))
    elif name == "cnn":
        model.add(Conv2D(12, FILTERS, 3, padding=1)).add(relu).add(Conv2D(FILTERS, FILTERS, 3, padding=1)).add(relu)
        model.add(Flatten()).add(Linear(64 * FILTERS, 32)).add(relu).add(Linear(32, 1))
    elif name == "gru":
        model.add(GRU(96, MEMORY)).add(Linear(MEMORY, 32)).add(relu).add(Linear(32, 1))
    else:
        model.add(PieceAttention()).add(Linear(FEATURES, 1))
    model.add(tanh)
    for parameter in model.parameters():
        parameter.data = parameter.data.astype(np.float32)
    return model


def flat(model):
    return np.concatenate([parameter.data.ravel() for parameter in model.parameters()]).astype(np.float32)


def unflat(model, weights):
    start = 0
    for parameter in model.parameters():
        parameter.data = weights[start : start + parameter.size].reshape(parameter.shape).astype(np.float32)
        start += parameter.size
    return model


def inputs(kind, boards):
    """What each network receives, for boards of shape (samples, 64)."""
    if kind == SQUARES:
        return Tensor((boards / 6).astype(np.float32), copy=False)
    codes = np.where(boards > 0, boards - 1, 5 - boards)  # my pawn 0 ... my king 5, their pawn 6 ... their king 11
    if kind == ATTENTION:
        found = np.zeros((len(boards), 32, 76), np.float32)
        rows, squares = np.nonzero(boards)
        places = np.concatenate([np.arange(count) for count in (boards != 0).sum(1)])
        found[rows, places, codes[rows, squares]] = found[rows, places, 12 + squares] = 1
        return Tensor(found, copy=False)
    planes = np.zeros((len(boards), 12, 64), np.float32)
    rows, squares = np.nonzero(boards)
    planes[rows, codes[rows, squares], squares] = 1
    if kind == PIECES:
        return Tensor(planes.reshape(len(boards), 768), copy=False)
    planes = planes.reshape(len(boards), 12, 8, 8)
    if kind == CNN:
        return Tensor(planes, copy=False)
    return Tensor(planes.transpose(0, 2, 1, 3).reshape(len(boards), 8, 96), copy=False)  # rows, then piece * 8 + column


@njit(fastmath=True)
def _linear(x, w, at, outs, bias=True):
    """The next layer, for each row of x, and where the weights of the one after start."""
    end = at + x.shape[1] * outs
    y = np.dot(x, w[at:end].reshape(x.shape[1], outs))
    if bias:
        for i in range(len(y)):
            for o in range(outs):
                y[i, o] += w[end + o]
        end += outs
    return y, end


@njit(fastmath=True)
def _switches(places, w, at, ins, outs):
    """The first layer, when its inputs are switches: only the rows of those that are on count. places: which ones."""
    y = np.zeros((1, outs), np.float32)
    for place in places:
        row = at + place * outs
        for o in range(outs):
            y[0, o] += w[row + o]
    end = at + ins * outs
    for o in range(outs):
        y[0, o] += w[end + o]
    return y, end + outs


@njit(fastmath=True)
def _relu(x):
    return np.maximum(x, np.float32(0))


@njit
def _pieces(state):
    """Which of the 768 switches are on: piece * 64 + square."""
    places = np.empty(32, np.int64)
    count = 0
    for square in range(64):
        piece = state[square]
        if piece:
            places[count] = (piece - 1 if piece > 0 else 5 - piece) * 64 + square
            count += 1
    return places[:count]


@njit(fastmath=True)
def _conv(x, w, at, outs):
    """3 x 3 filters with a border of zeros. x: channels, rows, columns."""
    channels = len(x)
    padded = np.zeros((channels, 10, 10), np.float32)
    padded[:, 1:9, 1:9] = x
    patches = np.empty((64, channels * 9), np.float32)
    for c in range(channels):
        for j in range(8):
            for i in range(8):
                for k in range(3):
                    for m in range(3):
                        patches[j * 8 + i, c * 9 + k * 3 + m] = padded[c, j + k, i + m]
    end = at + outs * channels * 9
    y = np.dot(w[at:end].reshape(outs, channels * 9), patches.T)
    for o in range(outs):
        y[o] += w[end + o]
    return np.maximum(y, np.float32(0)).reshape(outs, 8, 8), end + outs


@njit(fastmath=True)
def _gru(places, w, at):
    n, wide = MEMORY, 96
    one = wide * n + n + n * n  # input weights, bias, memory weights: for update, reset and new
    memory = np.zeros((1, n), np.float32)
    gates = np.zeros((3, 1, n), np.float32)
    for row in range(8):
        here = places[places // 8 % 8 == row]
        here = here // 64 * 8 + here % 8
        for g in range(3):
            total, end = _switches(here, w, at + g * one, wide, n)
            total += _linear(memory if g < 2 else memory * gates[1], w, end, n, False)[0]
            gates[g] = np.tanh(total) if g == 2 else 1 / (1 + np.exp(-total))
        memory = memory + gates[0] * (gates[2] - memory)
    return memory, at + 3 * one


@njit(fastmath=True)
def _attention(places, w):
    n, size = FEATURES, FEATURES // HEADS
    count = len(places)
    x = np.zeros((count, n), np.float32)
    for i in range(count):
        kind, square = places[i] // 64 * n, (12 + places[i] % 64) * n
        for o in range(n):
            x[i, o] = w[kind + o] + w[square + o]
    at = 76 * n
    for _ in range(ROUNDS):
        query, at = _linear(x, w, at, n, False)
        key, at = _linear(x, w, at, n, False)
        value, at = _linear(x, w, at, n, False)
        heard = np.empty((count, n), np.float32)
        for head in range(HEADS):
            part = slice(head * size, (head + 1) * size)
            scores = np.dot(query[:, part].copy(), key[:, part].copy().T) / np.sqrt(np.float32(size))
            for i in range(count):
                shares = np.exp(scores[i] - scores[i].max())
                scores[i] = shares / shares.sum()
            heard[:, part] = np.dot(scores, value[:, part].copy())
        out, at = _linear(heard, w, at, n)
        x = x + out
        wide, at = _linear(x, w, at, 2 * n)
        out, at = _linear(_relu(wide), w, at, n)
        x = x + out
    mean = np.zeros((1, n), np.float32)
    for i in range(count):
        mean[0] += x[i] / np.float32(count)
    return mean, at


@njit(fastmath=True)
def evaluate(kind, w, state):
    """How good the position is for the player about to move, from -1 to 1."""
    if kind == SQUARES:
        x = np.empty((1, 64), np.float32)
        for square in range(64):
            x[0, square] = state[square] / 6
        x, at = _linear(x, w, 0, 128)
        x, at = _linear(_relu(x), w, at, 64)
        x = _relu(x)
    else:
        places = _pieces(state)
        if kind == ATTENTION:
            x, at = _attention(places, w)
        else:
            if kind == PIECES:
                x, at = _switches(places, w, 0, 768, 64)
                x = _relu(x)
            elif kind == CNN:
                planes = np.zeros(768, np.float32)
                planes[places] = 1
                pictures, at = _conv(planes.reshape(12, 8, 8), w, 0, FILTERS)
                pictures, at = _conv(pictures, w, at, FILTERS)
                x = pictures.reshape(1, 64 * FILTERS)
            else:
                x, at = _gru(places, w, 0)
            x, at = _linear(x, w, at, 32)
            x = _relu(x)
    return float(np.tanh(_linear(x, w, at, 1)[0][0, 0]))


@njit
def captures_first(state, moves, count):
    """Best captures first, so the search can skip more: the biggest piece taken, by the smallest one."""
    worth = np.empty(count, np.int64)
    for i in range(count):
        start, end = moves[i] % 64, moves[i] // 64 % 64
        worth[i] = (-10 * state[end] - state[start] if state[end] else 0) + 100 * (moves[i] // 4096 == 5)
    order = np.argsort(-worth, kind="mergesort")
    moves[:count] = moves[:count][order]


@njit
def settle(kind, w, state, low, high, depth):
    """The value once the exchanges are over: the player may stop, or go on taking."""
    value = evaluate(kind, w, state)
    if value >= high or depth == 0:
        return value
    low = max(low, value)
    moves = np.empty(MOST_MOVES, np.int64)
    count = legal_moves(state, moves, True)
    captures_first(state, moves, count)
    after = np.empty(SIZE, np.int8)
    for i in range(count):
        play(state, moves[i], after)
        value = max(value, -settle(kind, w, after, -high, -low, depth - 1))
        low = max(low, value)
        if low >= high:
            break
    return value


@njit
def search(kind, w, state, depth, low, high, exchanges):
    """The value of a position after looking depth moves ahead. exchanges: how many captures in a row to follow after that."""
    if state[QUIET] >= 100 or too_few(state):
        return 0.0
    moves = np.empty(MOST_MOVES, np.int64)
    if depth == 0:
        if in_check(state) and legal_moves(state, moves) == 0:
            return -1.0
        return settle(kind, w, state, low, high, exchanges)
    count = legal_moves(state, moves)
    if count == 0:
        return -1.0 if in_check(state) else 0.0
    captures_first(state, moves, count)
    after = np.empty(SIZE, np.int8)
    best = -2.0
    for i in range(count):
        play(state, moves[i], after)
        best = max(best, -0.999 * search(kind, w, after, depth - 1, -high / 0.999, -low / 0.999, exchanges))  # the sooner the better
        low = max(low, best)
        if low >= high:
            break
    return best


@njit
def think(kind, w, state, history, played, depth, exchanges, moves, values, exact=False):
    """The value of every legal move, looking depth moves ahead (1: only its own). Returns how many there are.

    Without exact, only the best value is right: the others stop being computed as soon as they cannot beat it.
    """
    count = legal_moves(state, moves)
    captures_first(state, moves, count)
    after = np.empty(SIZE, np.int8)
    best = -2.0
    for i in range(count):
        play(state, moves[i], after)
        if seen(history, played + 1, after):
            values[i] = 0.0  # going round in circles is worth a draw
        else:
            values[i] = -search(kind, w, after, depth - 1, -2.0, 2.0 if exact else -best, exchanges)
        best = max(best, values[i])
    return count
