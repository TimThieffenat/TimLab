"""Every shape of legs turns with what it sees, and is the same network in all its forms."""

import unittest

import numpy as np

from legs import MIRRORS, SIGNED, TURNED, Legs, adopt, genome, half, layers, neurons, think, whole
from games.mover import MORE, OUTPUTS, SEEN


def run(net, seen):
    out = np.zeros(OUTPUTS)
    think(net, seen, np.zeros(neurons(net, len(seen))), out)
    return out


class LegsTest(unittest.TestCase):
    def test_shapes(self):
        rng = np.random.default_rng(0)
        for deep, wide, many in ((1, 64, SEEN), (1, 128, SEEN), (2, 32, SEEN), (2, 64, SEEN), (1, 32, SEEN + MORE)):
            legs = Legs(deep, wide, many)
            for value in legs.parameters:
                value.data[:] = rng.normal(0, 0.2, value.data.shape)
            net = legs.net()
            assert layers(net, many) == (deep, wide)
            assert sum(value.data.size for value in half(deep, wide, many)().parameters()) == len(genome(net, many))
            assert np.allclose(whole(genome(net, many), deep, wide, many)[0], net)
            seen = rng.normal(0, 1, many)
            assert np.allclose(run(net, seen), legs(seen[None]).data[0])
            assert np.allclose(run(net, seen[MIRRORS[:many]] * SIGNED[:many]), run(net, seen) * TURNED)
            other = Legs(deep, wide, many)
            other.load(net)
            assert np.allclose(other.net(), net)
            parkour = {1: (75 + 4) * wide + 4, 2: (wide + 80) * wide + 4}[deep]
            assert layers(adopt(rng.normal(0, 1, parkour))) == (deep, wide)


if __name__ == "__main__":
    unittest.main()
