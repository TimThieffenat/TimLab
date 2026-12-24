"""Every shape of legs turns with what it sees, and is the same network in all its forms."""

import unittest

import numpy as np

from legs import MIRROR, SIGNS, TURNED, Legs, adopt, genome, half, layers, neurons, think, whole
from games.mover import OUTPUTS, SEEN


def run(net, seen):
    out = np.zeros(OUTPUTS)
    think(net, seen, np.zeros(neurons(net)), out)
    return out


class LegsTest(unittest.TestCase):
    def test_shapes(self):
        rng = np.random.default_rng(0)
        for deep, wide in ((1, 64), (1, 128), (2, 32), (2, 64)):
            legs = Legs(deep, wide)
            for value in legs.parameters:
                value.data[:] = rng.normal(0, 0.2, value.data.shape)
            net = legs.net()
            assert layers(net) == (deep, wide)
            assert sum(value.data.size for value in half(deep, wide)().parameters()) == len(genome(net))
            assert np.allclose(whole(genome(net), deep, wide)[0], net)
            seen = rng.normal(0, 1, SEEN)
            assert np.allclose(run(net, seen), legs(seen[None]).data[0])
            assert np.allclose(run(net, seen[MIRROR] * SIGNS), run(net, seen) * TURNED)
            other = Legs(deep, wide)
            other.load(net)
            assert np.allclose(other.net(), net)
            parkour = {1: (75 + 4) * wide + 4, 2: (wide + 80) * wide + 4}[deep]
            assert layers(adopt(rng.normal(0, 1, parkour))) == (deep, wide)


if __name__ == "__main__":
    unittest.main()
