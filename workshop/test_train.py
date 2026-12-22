"""Checks what training relies on: python -m unittest"""

import unittest

from brain import new_model, observe_all, step_all, win_rates
from games import pong, snake


class TrainTest(unittest.TestCase):
    def test_one_and_two_player_games_look_the_same_to_training(self):
        for Game, players in ((snake.Game, 1), (pong.Game, 2)):
            game = Game(lambda: 0.5)
            self.assertEqual(len(observe_all(game)), players)
            self.assertEqual(len(step_all(game, [0] * players)), players)

    def test_a_network_has_the_hidden_layers_asked_for(self):
        shapes = [p.numpy().shape for p in new_model(snake.Game(lambda: 0.5), "8x4").parameters()]
        self.assertEqual(shapes, [(18, 8), (8,), (8, 4), (4,), (4, 3), (3,)])

    def test_win_rates_share_every_game(self):
        models = [new_model(pong.Game(lambda: 0.5), "4") for _ in range(3)]
        self.assertAlmostEqual(sum(win_rates(pong.Game, models, games=2)), 150, delta=0.2)

    def test_a_snake_that_locks_itself_in_has_no_way_out(self):
        game = snake.Game(lambda: 0.99, size=6)
        game.body = [(1, 0), (1, 1), (0, 1), (0, 2), (0, 3), (0, 4)]  # the corner on its left is a dead end
        game.direction = 0
        view = game.observe()
        self.assertEqual(view[:3], [1.0, 0.0, 0.0])  # wall ahead
        self.assertGreater(view[7], 0)
        self.assertEqual((view[5], view[8]), (0.0, 0.0))

    def test_a_short_sight_hides_the_apple_path(self):
        far = snake.Game(lambda: 0, vision=1)  # apple in the top left corner
        self.assertEqual(far.observe()[3:6], [0.0, 0.0, 0.0])
        self.assertEqual(max(snake.Game(lambda: 0).observe()[3:6]), 1.0)


if __name__ == "__main__":
    unittest.main()
