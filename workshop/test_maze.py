"""Checks the maze rules: python -m unittest"""

import random
import unittest

from games.maze import Maze, draw_maze, neighbor


class MazeTest(unittest.TestCase):
    def test_walls_cost_a_step_and_the_exit_ends_the_game(self):
        maze = Maze(2, [{1}, {2, 3}, set(), {0}])
        self.assertLess(maze.step(2), 0)  # a wall
        self.assertEqual((maze.square, maze.steps), (0, 1))
        self.assertLess(maze.step(1), 0)
        self.assertFalse(maze.done)
        self.assertEqual(maze.step(2), 1)
        self.assertTrue(maze.done)
        maze.reset()
        self.assertEqual((maze.square, maze.steps), (0, 0))

    def test_every_square_leads_to_the_exit_and_walls_have_two_sides(self):
        for seed in range(20):
            maze = draw_maze(9, random.Random(seed))
            distances = maze.distances()  # fails if a square is cut off
            self.assertEqual(distances[maze.exit], 0)
            for square, sides in enumerate(maze.open):
                for move in sides:
                    other = neighbor(9, square, move)
                    self.assertIn((move + 2) % 4, maze.open[other])
                    self.assertLessEqual(abs(distances[square] - distances[other]), 1)

    def test_mazes_have_more_than_one_way(self):
        maze = draw_maze(12, random.Random(0))
        passages = sum(map(len, maze.open)) // 2
        self.assertGreater(passages, 12 * 12 - 1)  # a maze with a single way has exactly that many


if __name__ == "__main__":
    unittest.main()
