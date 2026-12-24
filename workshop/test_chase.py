"""Tests of the rules of Cat and Mouse. record() also writes the rounds that the website must replay exactly."""

import json
import unittest

import numpy as np
from brain import ROOT
from numba import njit

from games.blocks import advance, aim
from games.chase import (
    CUBES, FIXED, FLIPPED, INPUTS, MIRRORED, OUTPUTS, ROOMS, RUN, SIDE, SIGHT, TURNED, caught, observe, random_room, room, shelter, start, think, tire, weigh,
)  # fmt: skip
from train_chase import HIDDEN, genome_of, whole


@njit
def seed_numba(seed):
    np.random.seed(seed)


def simple(seen):
    """Straight to the checkpoint, and a jump in front of any step: enough to use the whole room."""
    return np.array([1.0, -seen[1], 1.0 if seen[11] > 0.85 and seen[12] > 0.05 else -1.0, -1.0, 0.0, 0.0, 0.0])


def replay(boxes, sliders, players, rounds=400):
    falling, goal, seen, actions = np.zeros(CUBES), np.zeros(3), np.zeros((2, INPUTS)), np.zeros((2, OUTPUTS))
    for clock in range(rounds):
        if clock % RUN == 0:
            shelter(sliders, boxes, goal)
        outs = []
        for n in range(2):
            dx, dz = observe(sliders, boxes, falling, n, goal, seen[n])
            outs.append(players[n](seen[n]))
            aim(outs[n], dx, dz, actions[n])
        weigh(actions[0])
        yield seen.copy(), outs
        advance(sliders, boxes, FIXED, falling, actions)
        tire(sliders[0])
        if caught(sliders):
            return


def record():
    rng, games = np.random.default_rng(4), []
    noisy = lambda seen: np.round(simple(seen) + rng.normal(0, 0.8, OUTPUTS), 3)
    for n in range(8):
        seed_numba(n)
        name = list(ROOMS)[n % len(ROOMS)]
        boxes = room(name)
        sliders = start(boxes)
        game = {"room": name, "starts": sliders[:, [0, 2]].tolist(), "outputs": [], "seen": []}
        for t, (seen, outs) in enumerate(replay(boxes, sliders, [noisy, noisy])):
            game["outputs"].append([out.tolist() for out in outs])
            if t % 10 == 0:
                game["seen"].append((seen + 0.0).tolist())
        games.append({**game, "end": sliders.tolist(), "caught": bool(caught(sliders))})
    (ROOT.parent / "site" / "tests" / "chase-games.json").write_text(json.dumps(games), encoding="utf-8")


class ChaseTest(unittest.TestCase):
    def test_the_rooms_fit_and_nothing_overlaps(self):
        for name in ROOMS:
            boxes = room(name)
            real = boxes[boxes[:, 0] > -90]
            self.assertTrue((real[5:, [0, 2]] >= 0).all() and (real[5:, [3, 5]] <= SIDE).all())
            for i in range(len(real)):
                for j in range(i):
                    self.assertFalse(((real[i, 3:] > real[j, :3] + 1e-6) & (real[i, :3] < real[j, 3:] - 1e-6)).all(), (name, i, j))

    def test_nobody_leaves_the_room(self):
        rng = np.random.default_rng(0)
        for n in range(30):
            seed_numba(n)
            boxes = random_room()
            sliders = start(boxes)
            wild = [lambda seen: rng.normal(0, 1, OUTPUTS)] * 2
            for _ in replay(boxes, sliders, wild):
                self.assertTrue((sliders[:, [0, 2]] > 0.29).all() and (sliders[:, [0, 2]] < SIDE - 0.29).all() and (sliders[:, 1] > -1e-6).all())

    def test_the_cat_only_catches_what_it_touches(self):
        sliders = np.zeros((2, 11))
        sliders[1, 0] = 0.64
        self.assertTrue(caught(sliders))
        sliders[1, 1] = 0.8  # on a step, out of reach
        self.assertFalse(caught(sliders))

    def test_an_earlier_network_starts_unchanged(self):
        """In a mirror, a cat sees left as right and pushes the other way, and the new inputs change nothing yet."""
        rng = np.random.default_rng(0)
        genome = genome_of(rng.normal(size=(SIGHT + 2) * HIDDEN + (HIDDEN + 1) * OUTPUTS))
        net, seen, hidden, out = whole(genome)[0], rng.normal(size=INPUTS), np.zeros(HIDDEN), np.zeros((3, OUTPUTS))
        think(net, seen, hidden, out[0])
        think(net, seen[MIRRORED] * FLIPPED, hidden, out[1])
        think(net, np.r_[seen[:SIGHT], rng.normal(size=4)], hidden, out[2])
        np.testing.assert_allclose(out[1], out[0] * TURNED)
        np.testing.assert_allclose(out[2], out[0])


if __name__ == "__main__":
    record()
    unittest.main()
