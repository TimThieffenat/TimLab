"""Checks the Racer rules: python -m unittest"""

import random
import unittest

import numpy as np

from brain import best_action, new_model
from evolve import flat
from games import racer_fast
from games.racer import FEWEST, MOST, PATIENCE, RAYS, RESPITE, SIZE, Game, Track


def drive(game):
    """A careful driver that knows the track: aims at the exit of its tile and brakes before bends."""
    track, i = game.track, game.reached
    exits = [
        (x + 0.5 + dx / 2, y + 0.5 + dy / 2)
        for (x, y), (dx, dy) in zip(track.tiles[i:i + 2], track.exits[i:i + 2])
    ]
    (tx, ty), (nx, ny) = exits[0], exits[-1]
    distance = ((tx - game.x) ** 2 + (ty - game.y) ** 2) ** 0.5
    blend = max(0, 1 - distance / 0.45)  # starts looking at the next exit before reaching this one
    dx, dy = tx + (nx - tx) * blend - game.x, ty + (ny - ty) * blend - game.y
    side = game.heading[0] * dy - game.heading[1] * dx
    steer = 2 if side > 0.05 else 1 if side < -0.05 else 0
    limits = [0.085 + max(0, k - 1 + distance) * 0.045 for k in range(4) if track.bend(i + k)]
    return steer + (3 if game.speed > min(limits, default=1) else 0)


class RacerTest(unittest.TestCase):
    def test_tracks_have_5_to_30_bends_and_never_cross_themselves(self):
        for seed in range(100):
            track = Track(random.Random(seed).random)
            bends = sum(track.bend(i) != 0 for i in range(len(track.tiles)))
            self.assertTrue(FEWEST <= bends <= MOST)
            self.assertEqual(len(set(track.tiles)), len(track.tiles))
            self.assertTrue(all(0 <= v < SIZE for tile in track.tiles for v in tile))

    def test_a_careful_driver_finishes_every_track(self):
        for seed in range(50):
            game = Game(random.Random(seed).random)
            total = 0
            while not game.done:
                total += game.step(drive(game))
                self.assertTrue(all(-1 <= v <= 1 for v in game.observe()))
            self.assertTrue(game.finished, seed)
            self.assertEqual((game.score, total), (100, game.track.length))

    def test_the_rays_find_the_edges_of_the_road(self):
        for rays in RAYS:
            game = Game(random.Random(0).random, rays=rays)
            sight = game.sight()
            self.assertEqual((len(sight), len(game.observe())), (rays - 1, rays))  # none right behind the car
            left, front, right = (sight[rays * n // 4 - 1] for n in (1, 2, 3))
            self.assertAlmostEqual(left, right)  # the car starts in the middle of the road
            self.assertGreater(front, 1 / 3)

    def test_flat_out_leaves_the_road(self):
        game = Game(random.Random(0).random)
        while not game.done:
            reward = game.step(0)
        self.assertEqual((reward, game.finished), (-1.0, False))

    def test_a_forgiving_game_ends_after_too_long_on_the_grass(self):
        game = Game(random.Random(0).random, forgiving=True)
        while not game.lost:
            game.step(0)
        self.assertFalse(game.done)
        while not game.done:
            game.step(0)
        self.assertEqual((game.lost, game.finished), (RESPITE + 1, False))

    def test_the_car_only_moves_when_asked_to(self):
        game = Game(random.Random(0).random, forgiving=True)
        start = game.x, game.y
        for action in (6, 7, 10):
            game.step(action)
        self.assertEqual((game.x, game.y), start)
        for action in [0] * 5 + [6] * 5 + [9] * 40:
            game.step(action)
        self.assertNotEqual((game.x, game.y), start)
        self.assertEqual(game.speed, 0)

    def test_going_round_in_circles_ends(self):
        game = Game(random.Random(0).random)
        while not game.done:
            game.step(4)
        self.assertFalse(game.finished)
        self.assertLessEqual(game.steps, PATIENCE * 3)

    def test_the_same_track_can_be_driven_again(self):
        first = Game(random.Random(0).random)
        again = Game(None, first.track)
        self.assertEqual(first.observe(), again.observe())

    def test_the_compiled_game_drives_the_same(self):
        rng = np.random.default_rng(0)
        for seed in range(60):
            game = Game(random.Random(seed).random, rays=12)
            model = new_model(game, "0")
            weights = racer_fast.shape(rng.normal(size=racer_fast.genes({"rays": 12})))
            for part, values in zip(model.parameters(), (weights[:24].reshape(12, 2), weights[24:])):
                part.data = values
            self.assertEqual(flat([part.data for part in model.parameters()]).tolist(), weights.tolist())
            while not game.done:
                game.step(best_action(model, game.observe(), game))
            self.assertEqual(racer_fast.drive(weights, np.array(game.oval), *racer_fast.track(seed)), (game.reached, game.finished, game.steps))

    def test_the_wheel_turns_the_other_way_in_a_mirror(self):
        rng = np.random.default_rng(0)
        weights = racer_fast.shape(rng.normal(size=racer_fast.genes({"rays": 12})))
        seen = rng.random(12)
        there, back = (weights[:24].reshape(12, 2).T @ side + weights[24:] for side in (seen, [*seen[10::-1], seen[11]]))
        self.assertAlmostEqual(there[0], -back[0])
        self.assertAlmostEqual(there[1], back[1])


if __name__ == "__main__":
    unittest.main()
