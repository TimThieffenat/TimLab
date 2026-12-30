"""Tests of the rules of Cat and Mouse. record() also writes the rounds that the website must replay exactly."""

import json
import unittest

import numpy as np
from brain import ROOT
from numba import njit

from games.blocks import advance, aim
from games.chase import (
    CUBES, FIXED, FLIPPED, INPUTS, MIRRORED, OUTPUTS, ROOMS, SHAPES, SIDE, WAIT, SIGHT, TURNED, caught, observe, random_room, room, shove, start, swing, think, tire, weigh,
)  # fmt: skip
from train_chase import genome_of, whole


@njit
def seed_numba(seed):
    np.random.seed(seed)


def simple(seen):
    """Straight to the checkpoint, and a jump in front of any step: enough to use the whole room."""
    return np.array([1.0, -seen[1], 1.0 if seen[11] > 0.85 and seen[12] > 0.05 else -1.0, -1.0, 0.0, 0.0, 0.0])


def grabby(seen):
    """To the closest loose block, then across the room with that block behind."""
    push = [seen[9], seen[10]] if seen[4] else [seen[37], seen[38]]
    return np.array([*push, simple(seen)[2], 1.0, -1.0, 0.0, -0.5])


def replay(boxes, sliders, players, rounds=400):
    falling, seen, actions = np.zeros(CUBES), np.zeros((2, INPUTS)), np.zeros((2, OUTPUTS))
    for clock in range(rounds):
        outs = []
        for n in range(2):
            dx, dz = observe(sliders, boxes, falling, n, clock, seen[n])
            outs.append(players[n](seen[n]))
            aim(outs[n], dx, dz, actions[n])
        if clock < WAIT:
            actions[0] = 0
        weigh(actions[0])
        yield seen.copy(), outs
        swing(sliders, actions)
        advance(sliders, boxes, FIXED, falling, actions)
        tire(sliders[0])
        shove(sliders, boxes)
        if caught(sliders):
            return


def record():
    rng, games = np.random.default_rng(4), []
    noisy = lambda plan, noise: lambda seen: np.round(plan(seen) + rng.normal(0, noise, OUTPUTS), 3)
    for n in range(8):
        seed_numba(n)
        name = list(ROOMS)[n % len(ROOMS)]
        boxes = room(name)
        sliders = start(boxes)
        game = {"room": name, "starts": sliders[:, [0, 2]].tolist(), "outputs": [], "seen": []}
        for t, (seen, outs) in enumerate(replay(boxes, sliders, [noisy(simple, 0.8), noisy(simple if n < 4 else grabby, 0.8 if n < 4 else 0.3)])):
            game["outputs"].append([out.tolist() for out in outs])
            if t % 10 == 0:
                game["seen"].append((seen + 0.0).tolist())
        sliders[:, 7] = np.where(sliders[:, 7] < 0, -1, sliders[:, 7] - FIXED)  # the website has no missing blocks before the loose ones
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

    def test_a_held_block_shuts_a_nook(self):
        """The mouse holds a block behind it, not too high, not too low, and a cat that pushes and jumps never gets it."""
        name = "Tower"
        boxes = room(name)
        x, z = ROOMS[name]["nooks"][0]
        rows = np.zeros((2, 11))
        rows[:, 6], rows[:, 7], rows[:, 9] = 1, -1, 0.6
        rows[0, [0, 2]], rows[1, [0, 2]] = (x + 4, z), (x + 0.3, z)
        held = FIXED
        rows[1, 7:] = held, 0.8, 0.3, 0
        boxes[held] = [x + 0.7, 0.3, z - 0.4, x + 1.5, 1.1, z + 0.4]
        falling, actions = np.array([-1.0, 0, 0, 0]), np.zeros((2, OUTPUTS))
        for clock in range(400):
            side = 1 if clock // 20 % 2 else -1
            actions[0], actions[1] = [-1, side, clock % 3 - 1, -1, 0, 0, 0], [-1, 0, -1, 1, 1, 0, -0.5]
            weigh(actions[0])
            swing(rows, actions)
            advance(rows, boxes, FIXED, falling, actions)
            shove(rows, boxes)
            self.assertFalse(caught(rows))

    def test_an_earlier_network_starts_unchanged(self):
        """In a mirror, a cat sees left as right and pushes the other way, and the new inputs change nothing yet."""
        rng = np.random.default_rng(0)
        for shape in SHAPES:
            sizes = [SIGHT + 1, *[size for size in shape if size], OUTPUTS]
            net = whole(genome_of(rng.normal(0, 0.3, size=sum((a + 1) * b for a, b in zip(sizes, sizes[1:])))), shape)[0]
            seen, out = rng.normal(size=INPUTS), np.zeros((3, OUTPUTS))
            think(net, seen, out[0])
            think(net, seen[MIRRORED] * FLIPPED, out[1])
            think(net, np.r_[seen[:SIGHT], rng.normal(size=4)], out[2])
            np.testing.assert_allclose(out[1], out[0] * TURNED, atol=1e-12)
            np.testing.assert_allclose(out[2], out[0], atol=1e-12)


if __name__ == "__main__":
    record()
    unittest.main()
