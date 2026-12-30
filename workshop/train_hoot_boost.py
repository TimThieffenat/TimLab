"""Trains the second brain of Hoot, an XGBoost of NeuroTrain, and sends it to the website.

    python train_hoot_boost.py        about five minutes, after train_hoot.py

A forest votes, and its trees never meet. Here each tree corrects what the ones before still get wrong. In every round,
each animal gets one small tree, which adds points to it or takes some away. It learns from unfinished games, since it
has to guess before all the questions are asked. In site/src/data/: hoot/boost.json gets the trees and the scores of the
exam, the same as in train_hoot.py. In site/tests/: games that the website must play in the same way.
"""

import json
from concurrent.futures import ProcessPoolExecutor

from trainings import SITE, write  # first: it gives one core to each process

import numpy as np

from brain import Tensor
from games.animals import ANIMALS, QUESTIONS, TABLE
from train_hoot import MOST, UNSURE, WRONG, Player, exam, useless, visitors

from Tree.xgboost import XGBoostClassifier  # from NeuroTrain, which brain makes importable

ROUNDS = 30
DEPTH = 4
RATE = 0.3  # share of each tree added to the points
CALM = 1  # keeps the points of a leaf small when few visitors reach it (lambda)
WEIGHT = 3  # what a branch needs to exist, in visitors the model still hesitates about
VISITORS = 300  # for each animal
LED = 0.6  # share of the training games with well-chosen questions, the others are at random
SURE = 0.97


def rates():
    """How often a visitor says no, not sure and yes, for each animal and each question."""
    depends = TABLE == 0.5
    no = np.where(depends, 1 / 3, np.where(TABLE == 0, 1 - WRONG - UNSURE, WRONG))
    unsure = np.where(depends, 1 / 3, UNSURE)
    return np.stack([no, unsure, 1 - no - unsure])


RATES = rates()


def doubt(shares):
    return -np.sum(shares * np.log2(shares), axis=0)


def tells(chances):
    """What each question should teach, in bits, given the chances of each animal."""
    return doubt(np.stack([chances @ rate for rate in RATES])) - chances @ doubt(RATES)


def softmax(points):
    powers = np.exp(points - points.max(axis=1, keepdims=True))
    return powers / powers.sum(axis=1, keepdims=True)


def said(known):
    """What the trees see: one column for each yes, then one for each no."""
    return np.concatenate([known == 1, known == 0], axis=1).astype(np.float32)


def unfinished(seed):
    """Games stopped at a random question. Returns the answers, NaN when not asked, and the animals."""
    rng = np.random.default_rng(seed)
    animals = np.repeat(np.arange(len(ANIMALS)), VISITORS)
    answers = visitors(animals, rng)
    known = np.full(answers.shape, np.nan)
    stop = rng.integers(1, MOST + 1, len(animals))
    led = rng.random(len(animals)) < LED
    points = np.zeros((len(animals), len(ANIMALS)))
    for turn in range(MOST):
        on = np.flatnonzero(turn < stop)
        luck = rng.random((len(on), len(QUESTIONS)))
        chances = 0.9 * softmax(points[on]) + 0.1 / len(ANIMALS)
        worth = np.where(led[on, None], tells(chances) + 0.08 * luck, luck)
        worth[useless(known[on])] = -1
        asked = worth.argmax(axis=1)
        known[on, asked] = answers[on, asked]
        points[on] += np.log(RATES[(2 * answers[on, asked]).astype(int), :, asked])
    return known, animals


def flatten(root):
    """[column or -1 for a leaf, points of the leaf in thousandths], a node being just before its left branch: not said."""
    nodes = []

    def add(node):
        nodes.append([-1, round(1000 * RATE * node.value)] if node.is_leaf else [node.feature_index, 0])
        if not node.is_leaf:
            add(node.left)
            add(node.right)

    add(root)
    return nodes


def grow(seed=0):
    """trees[round][animal], each as flatten() gives them."""
    known, animals = unfinished(seed)
    model = XGBoostClassifier(ROUNDS, RATE, DEPTH, l2_regularization=CALM, min_child_weight=WEIGHT, verbose=True)
    model.fit(Tensor(said(known)), Tensor(animals))
    return [[flatten(tree.root) for tree in turn] for turn in zip(*model.boosters_)]


class Reader(Player):
    """Reads the trees of every round."""

    sure = SURE

    def __init__(self, trees):
        flat = [node for turn in trees for tree in turn for node in tree]
        self.column, self.points = np.array(flat).T
        self.yes = np.arange(len(flat))  # where each branch leads, a leaf leading to itself
        self.no = np.arange(len(flat))
        self.foots = []

        def walk(node):  # returns the node after this branch
            if self.column[node] < 0:
                return node + 1
            self.no[node] = node + 1
            self.yes[node] = walk(node + 1)
            return walk(self.yes[node])

        node = 0
        while node < len(flat):
            self.foots.append(node)
            node = walk(node)
        self.foots = np.array(self.foots)

    def read(self, known):
        """Returns the chances of each animal, and what each question should teach."""
        seen = said(known).astype(bool)
        at = np.repeat(self.foots[None], len(known), axis=0)
        for _ in range(DEPTH):
            at = np.where(np.take_along_axis(seen, np.maximum(self.column[at], 0), axis=1), self.yes[at], self.no[at])
        chances = softmax(self.points[at].reshape(len(known), -1, len(ANIMALS)).sum(axis=1) / 1000)
        told = tells(chances)
        told[useless(known)] = 0
        return chances, told


def load():
    """The Reader of the trees on the website."""
    data = json.loads((SITE / "src/data/hoot/boost.json").read_text("utf-8"))
    trees = []
    for columns, points in zip(data["columns"], data["points"]):
        leaves = iter(points)
        trees.append([[column, next(leaves) if column < 0 else 0] for column in columns])
    return Reader([trees])


def score(job):
    """The exam of train_hoot.py: 8 new visitors for each animal."""
    trees, wrong = job
    right, asked = exam(Reader(trees), 2000, times=8, wrong=wrong)
    return round(100 * right, 1), round(asked, 1)


def main():
    trees = grow()
    with ProcessPoolExecutor() as pool:
        right, asked = zip(*pool.map(score, [(trees, wrong) for wrong in (0, 0.05, 0.1)]))
    print("Right:", right, "Questions:", asked)
    write(SITE / "src/data/hoot/boost.json", {
        "sure": SURE, "wrong": WRONG, "unsure": UNSURE, "right": right, "asked": asked,
        "columns": [[column for column, _ in tree] for turn in trees for tree in turn],
        "points": [[points for column, points in tree if column < 0] for turn in trees for tree in turn],
    })

    animals = np.random.default_rng(5).integers(0, len(ANIMALS), 24)
    answers = visitors(animals, np.random.default_rng(6))
    write(SITE / "tests/hoot-boost-games.json", Reader(trees).record(answers))


if __name__ == "__main__":
    main()
