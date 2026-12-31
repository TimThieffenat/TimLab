"""The networks that move the blocks: one or two hidden layers, whose second half is the mirror image of the first.

What they see and do is written in games/mover.py. All the weights are in one row: layer after layer, neuron after neuron, each
with its weights and then its bias. The length of the row says how many neurons there are.
"""

import numpy as np
from numba import njit

from brain import Linear, NeuralNetwork, Tensor  # finds NeuroTrain, so it comes before the next one
from Core.activation import tanh
from games.blocks import MIRROR, SIGNS
from games.mover import MORE, OUTPUTS, SEEN

MIRROR = np.r_[MIRROR, 42:46, [46 + 2 * ((16 - ray) % 16) + n for ray in range(16) for n in (0, 1)]]
SIGNS = np.r_[SIGNS, 1, -1, 1, 1, np.ones(32)]
MIRRORS, SIGNED = np.r_[MIRROR, SEEN:SEEN + MORE], np.r_[SIGNS, 1, -1, 1, 1, -1, np.ones(6)]  # with what watch() adds
TURNED = np.array([1, -1, 1, 1, 1, -1, 1])


@njit
def layers(net, seen=SEEN, outputs=OUTPUTS):
    """How many hidden layers, and how many neurons in each."""
    if (len(net) - outputs) % (seen + 1 + outputs) == 0:
        return 1, (len(net) - outputs) // (seen + 1 + outputs)
    wide = int(round(np.sqrt((seen + 2 + outputs) ** 2 / 4 + len(net) - outputs) - (seen + 2 + outputs) / 2))
    if (wide + seen + 2 + outputs) * wide + outputs != len(net):
        raise ValueError("no such network")
    return 2, wide


@njit
def neurons(net, seen=SEEN):
    deep, wide = layers(net, seen)
    return deep * wide


@njit
def layer(net, at, values, result):
    for j in range(len(result)):
        total = net[at + len(values)]
        for i in range(len(values)):
            total += net[at + i] * values[i]
        result[j] = np.tanh(total)
        at += len(values) + 1
    return at


@njit
def think(net, seen, hidden, out):
    """hidden: neurons(net) values, to write in."""
    deep, wide = layers(net, len(seen))
    at = layer(net, 0, seen, hidden[:wide])
    if deep == 2:
        at = layer(net, at, hidden[:wide], hidden[wide:])
    layer(net, at, hidden[-wide:], out)


def matrices(net, seen=SEEN, outputs=OUTPUTS):
    """One row per neuron for each layer, the bias at the end."""
    deep, wide = layers(net, seen, outputs)
    found, at = [], 0
    for before, after in zip([seen] + [wide] * deep, [wide] * deep + [outputs]):
        found.append(net[at:at + (before + 1) * after].reshape(after, before + 1))
        at += (before + 1) * after
    return found


def adopt(net):
    """A network of Parkour as legs: it sees no block in its hands and does nothing with them yet."""
    try:
        first, *middle, last = matrices(net, 74, 4)
    except ValueError:
        return net
    first = np.insert(first, [42] * (SEEN - 74), 0, axis=1)
    return np.concatenate([part.ravel() for part in (first, *middle, last)] + [np.zeros((OUTPUTS - 4) * last.shape[1])])


# What evolves: half of the neurons


def half(deep, wide, seen=SEEN):
    sizes = [Linear(seen, wide // 2), Linear(wide, wide // 2)][:deep]
    return lambda: NeuralNetwork([*sizes, Linear(wide // 2, OUTPUTS)])


def whole(genomes, deep, wide, seen=SEEN):
    genomes, pairs = np.atleast_2d(genomes), wide // 2
    parts, at = [], 0
    for before, after in zip([seen, wide][:deep] + [pairs], [pairs] * deep + [OUTPUTS]):
        parts.append(genomes[:, at:at + (before + 1) * after].reshape(-1, before + 1, after).transpose(0, 2, 1))
        at += (before + 1) * after
    first, *middle, end = parts
    rows = [first, first[:, :, np.r_[MIRRORS[:seen], seen]] * np.r_[SIGNED[:seen], 1]]
    for part in middle:
        rows += [part, part[:, :, np.r_[pairs:wide, :pairs, wide]]]
    end = end.copy()
    end[:, TURNED < 0, -1] = 0  # no favorite side
    rows.append(np.concatenate([end[:, :, :-1], end[:, :, :-1] * TURNED[:, None], end[:, :, -1:]], 2))
    return np.concatenate([part.reshape(len(genomes), -1) for part in rows], 1)


def genome(net, seen=SEEN):
    *hidden, end = matrices(net, seen)
    pairs = len(hidden[0]) // 2
    return np.concatenate([part[:pairs].T.ravel() for part in hidden] + [np.c_[end[:, :pairs], end[:, -1]].T.ravel()])


# The same network, to learn from examples


class Legs:
    def __init__(self, deep, wide, seen=SEEN):
        self.seen = seen
        self.pairs = pairs = wide // 2
        self.deep, self.wide = deep, wide
        self.first, self.end = Linear(seen, pairs), Linear(pairs, OUTPUTS)
        self.same, self.other = (Linear(pairs, pairs), Linear(pairs, pairs)) if deep == 2 else (None, None)
        self.parts = [part for part in (self.first, self.same, self.other, self.end) if part]
        self.parameters = [value for part in self.parts for value in (part.weight, part.bias)]

    def __call__(self, x):
        a, b = tanh(self.first(Tensor(x))), tanh(self.first(Tensor(x[:, MIRRORS[:self.seen]] * SIGNED[:self.seen])))
        if self.deep == 2:
            a, b = tanh(self.same(a) + self.other(b)), tanh(self.same(b) + self.other(a))
        return tanh(self.end(a) + self.end(b) * TURNED)

    def net(self):
        parts = [self.first.weight.data, self.first.bias.data]
        if self.deep == 2:
            parts += [self.same.weight.data, self.other.weight.data, self.same.bias.data + self.other.bias.data]
        parts += [self.end.weight.data, self.end.bias.data.ravel() * (1 + TURNED)]  # counted once for each half
        return whole(np.concatenate([part.ravel() for part in parts]), self.deep, self.wide, self.seen)[0]

    def load(self, net):
        first, *middle, end = matrices(net, self.seen)
        n = self.pairs
        self.set(self.first, first[:n])
        for part in middle:
            self.set(self.same, part[:n, np.r_[:n, 2 * n]])
            self.set(self.other, np.c_[part[:n, n:2 * n], np.zeros(n)])
        self.set(self.end, np.c_[end[:, :n], end[:, -1] / 2])

    @staticmethod
    def set(part, rows):
        part.weight.data[:] = rows[:, :-1].T
        part.bias.data[:] = rows[:, -1].reshape(part.bias.data.shape)
