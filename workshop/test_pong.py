"""Checks the Pong rules: python -m unittest"""

import random
import unittest

import numpy as np

from games import pong_fast
from games.pong import MAX_SPEED, MAX_STEPS, PADDLE, SIZE, WIN, Game


def follow(view):
    """Follows the ball. view is what observe() returns."""
    ball = view[1] * (SIZE - 1) / 2
    paddle = view[4] * (SIZE - PADDLE) / 2
    return 1 if ball < paddle - 0.4 else 2 if ball > paddle + 0.4 else 0


class PongTest(unittest.TestCase):
    def test_games_end_and_stay_on_the_field(self):
        for seed in range(50):
            rng = random.Random(seed)
            game = Game(rng.random)
            totals = [0, 0]
            while not game.done:
                right = follow(game.observe(1)) if seed % 2 else rng.randrange(3)
                rewards = game.step([rng.randrange(3), right])
                self.assertEqual(sum(rewards), 0)
                totals = [t + r for t, r in zip(totals, rewards)]
                self.assertTrue(all(0 <= p <= SIZE - PADDLE for p in game.paddles))
                self.assertTrue(0 <= game.x <= SIZE - 1 and 0 <= game.y <= SIZE - 1)
                self.assertLessEqual(abs(game.vx), MAX_SPEED)
                self.assertTrue(all(-1 <= v <= 1 for p in (0, 1) for v in game.observe(p)))
            self.assertEqual(totals[0], game.score[0] - game.score[1])
            self.assertTrue(max(game.score) == WIN or game.steps == MAX_STEPS)

    def test_missing_the_ball_gives_the_point_to_the_other_player(self):
        game = Game(lambda: 0.5)  # serves straight to the right
        game.paddles[1] = 0
        while not any(rewards := game.step([0, 0])):
            pass
        self.assertEqual((rewards, game.score), ([1.0, -1.0], [1, 0]))

    def test_the_edge_of_a_paddle_sends_the_ball_back_at_an_angle_and_faster(self):
        game = Game(lambda: 0.5)
        game.paddles[1] = 5  # the ball arrives below the middle of the paddle
        while game.vx > 0:
            game.step([0, 0])
        self.assertLess(game.vx, -0.5)
        self.assertGreater(game.vy, 0)

    def test_both_players_see_the_same_thing_from_their_side(self):
        left, right = Game(lambda: 0.75), Game(lambda: 0.75)
        right.vx = -right.vx
        for _ in range(10):
            left.step([1, 2])
            right.step([2, 1])
            self.assertEqual(left.observe(0), right.observe(1))

    def test_a_perfect_rally_still_ends(self):
        game = Game(lambda: 0.5)  # flat ball between two centered paddles
        while not game.done:
            game.step([0, 0])
        self.assertEqual((game.steps, game.score), (MAX_STEPS, [0, 0]))

    def test_the_compiled_game_plays_the_same(self):
        rng = np.random.default_rng(0)
        for seed in range(30):
            left, right = rng.normal(size=21), pong_fast.CHASER if seed % 2 else rng.normal(size=21)
            game = Game(np.random.RandomState(seed).random_sample)
            while not game.done:
                game.step([pong_fast.choose(left, np.array(game.observe(0))), pong_fast.choose(right, np.array(game.observe(1)))])
            self.assertEqual(pong_fast.play(left, right, seed), (*game.score, game.steps))


if __name__ == "__main__":
    unittest.main()
