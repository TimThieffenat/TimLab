"""Hoot: the table of animals makes sense, and the page reads the trees like NeuroTrain does."""

import unittest

import numpy as np

import train_hoot
from brain import Tensor
from games.animals import ANIMALS, NAMES, QUESTIONS, TABLE

from Tree.random_forest import RandomForestClassifier


class HootTest(unittest.TestCase):
    def test_no_two_animals_have_the_same_answers(self):
        self.assertEqual(TABLE.shape, (len(ANIMALS), len(QUESTIONS)))
        for n, row in enumerate(TABLE):
            for other in range(n):
                self.assertTrue(np.any(np.abs(row - TABLE[other]) == 1), f"{NAMES[n]} and {NAMES[other]}")

    def test_known_answers(self):
        column = [name for name, *_ in QUESTIONS].index
        self.assertEqual(TABLE[NAMES.index("whale"), column("fish")], 0)
        self.assertEqual(TABLE[NAMES.index("whale"), column("size3")], 1)
        self.assertEqual(TABLE[NAMES.index("ant"), column("size0")], 1)
        self.assertEqual(TABLE[NAMES.index("cat"), column("size1")], 0)
        self.assertEqual(TABLE[NAMES.index("bat"), column("fur")], 1)

    def test_with_every_answer_the_votes_are_those_of_neurotrain(self):
        animals = np.repeat(np.arange(len(ANIMALS)), 6)
        answers = train_hoot.visitors(animals, np.random.default_rng(0))
        forest = RandomForestClassifier(3, max_features=20, min_samples_leaf=5, random_state=0).fit(Tensor(answers), Tensor(animals))
        trees = [train_hoot.flatten(tree.root, seen) for tree, seen in zip(forest.trees, forest.feature_indices_per_tree)]
        votes, _ = train_hoot.Reader(trees).read(answers[::7])
        np.testing.assert_allclose(votes, forest.predict_proba(Tensor(answers[::7])).numpy(), atol=1e-3)


    def test_never_asks_what_an_answer_settled(self):
        column = [name for name, *_ in QUESTIONS].index
        known = np.full((2, len(QUESTIONS)), np.nan)
        known[:, column("size1")] = [1, 0]  # bigger than a cat, or not
        self.assertEqual(train_hoot.useless(known)[:, column("size0")].tolist(), [True, False])


if __name__ == "__main__":
    unittest.main()
