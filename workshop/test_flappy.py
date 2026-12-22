"""Checks the Flappy rules: python -m unittest"""

import random
import unittest

import numpy as np

from games.flappy import BIRD, EDGE, FLAP, HEIGHT, Flock


class FlappyTest(unittest.TestCase):
    def test_a_bird_that_never_flaps_hits_the_ground_and_one_that_always_does_hits_a_gate(self):
        flock = Flock(lambda: 0.0, 2)  # openings as low as they get
        while not flock.done:
            flock.step(np.array([False, True]))
        self.assertLess(flock.y[0], BIRD)
        self.assertAlmostEqual(flock.y[1], HEIGHT - BIRD)
        self.assertEqual(flock.score.tolist(), [0, 0])

    def test_gates_stay_between_the_ground_and_the_ceiling(self):
        flock = Flock(random.Random(0).random)
        while flock.passed < 60:
            flock.y[:] = flock.next_gate()[1]  # carried through every opening
            flock.speed[:] = 0
            flock.step(np.array([False]))
            for _, middle, _, size in flock.gates:
                self.assertGreaterEqual(middle - size / 2, EDGE - 1e-9)
                self.assertLessEqual(middle + size / 2, HEIGHT - EDGE + 1e-9)
        self.assertTrue(flock.alive[0])
        self.assertEqual(flock.score[0], 60)

    def test_the_dead_do_not_move_or_score(self):
        flock = Flock(random.Random(0).random, 2)
        flock.alive[0] = False
        flock.step(np.array([True, True]))
        self.assertEqual(flock.y[0], HEIGHT / 2)
        self.assertAlmostEqual(flock.y[1], HEIGHT / 2 + FLAP)


if __name__ == "__main__":
    unittest.main()
