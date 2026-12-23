"""python -m pytest test_walker.py"""

import math

import numpy as np

import train_walker as T
from games.walker import Walker, build, calm


def alone(net, body, legs, count, draws, limit):
    """The same attempt with the rules of the game, one walker at a time."""
    walker, action = Walker(body, legs, count, iter(draws).__next__), np.zeros(2 * count)
    cut = T.HIDDEN * (7 + 3 * count + 1)
    first, second = net[:cut].reshape(T.HIDDEN, -1), net[cut:].reshape(2 * count, -1)
    while not walker.done and walker.steps < limit:
        values = walker.observe()
        for layer in (first, second):
            out = []
            for row in layer:
                total = row[-1]
                for weight, value in zip(row, values):
                    total += weight * value
                out.append(math.tanh(total))
            values = out
        walker.step(values)
    return walker.distance, walker.steps


def test_walkers_that_move_together_match_the_game_to_the_last_bit():
    rng = np.random.default_rng(0)
    for body, legs, count in (("person", "human", 2), ("animal", "spider", 4), ("worm", "bird", 8)):
        # More attempts than lanes, so that some take over the column of others.
        nets = rng.normal(0, 0.3, (T.LANES + 9, T.HIDDEN * (8 + 3 * count) + 2 * count * (T.HIDDEN + 1)))
        draws = rng.random((len(nets), 2 * count))
        _, distances, steps = T.walk(nets, *build(body, legs, count), count, calm(draws), 90, False)
        assert len(set(steps)) > 1
        expected = [alone(net, body, legs, count, d, 90) for net, d in zip(nets, draws)]
        assert list(zip(distances, steps)) == expected
