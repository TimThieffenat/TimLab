"""Checks that the compiled Snake plays exactly like games/snake.py: python -m unittest"""

import random
import unittest

import numpy as np

from brain import best_action, new_model
from evolve import flat
from games import snake, snake_fast


class SnakeFastTest(unittest.TestCase):
    def test_it_sees_the_same_with_a_snake_of_any_length(self):
        rng = random.Random(0)
        for size, vision in ((6, 0), (6, 2), (8, 0), (8, 3), (12, 5)):
            game, lengths = snake.Game(rng.random, size, vision), []
            while not game.done:
                view = game.observe()
                body = np.array([y * size + x for x, y in game.body])
                food = game.food[1] * size + game.food[0]
                args = (body, len(body), game.direction, food, game.hunger, size, vision)
                self.assertEqual(snake_fast.observe(*args).tolist(), view)
                lengths.append(len(body))
                # Eats when it is safe, otherwise takes the longest way out: that makes long snakes.
                apple, out = view[3:6], view[6:9]
                choice = apple if any(apple) else out
                game.step(rng.choice([i for i in range(3) if choice[i] == max(choice)]))
            self.assertGreater(max(lengths), size)

    def test_a_network_plays_the_same_whole_games(self):
        for neurons in ("8", "6x5"):
            layers = np.array([*map(int, neurons.split("x")), 3])
            for seed in range(20):
                np.random.seed(seed)
                model = new_model(snake.Game(lambda: 0), neurons)
                game, moves = snake.Game(np.random.RandomState(seed).random_sample, 8, 3), 0
                while not game.done:
                    game.step(best_action(model, game.observe()))
                    moves += 1
                weights = flat([part.data for part in model.parameters()])
                played = snake_fast.play(weights, layers, 8, 3, seed)
                self.assertEqual(played, (game.score, game.food is None, moves))


if __name__ == "__main__":
    unittest.main()
