"""Trains the random forest of Hoot, the owl that guesses animals, with NeuroTrain, and sends it to the website.

    python train_hoot.py        8 forests of 16 trees, several at once: the best one is kept (about a minute)

The animals and the questions are in games/animals.py. The forest learns from 60 made-up visitors for each animal, who are
sometimes wrong or not sure. In site/src/data/: hoot/ gets the animals, the questions and the trees, history/hoot.json
how often it guesses right with 1 to 16 trees. In site/tests/: games that the website must play in the same way.
"""

import json
import os
from concurrent.futures import ProcessPoolExecutor

for library in ("OPENBLAS", "MKL", "OMP"):
    os.environ.setdefault(f"{library}_NUM_THREADS", "1")  # one core for each training

import numpy as np  # noqa: E402

from brain import ROOT, Tensor  # noqa: E402
from games.animals import ANIMALS, QUESTIONS, TABLE  # noqa: E402

from Tree.random_forest import RandomForestClassifier  # noqa: E402  from NeuroTrain, which brain makes importable

SITE = ROOT.parent / "site"
TREES = 16
VISITORS = 60  # for each animal, in the training
WRONG = UNSURE = 0.05  # share of the answers
SEEN = 50  # questions that each tree may use, drawn at random
LEAF = 20  # visitors that a leaf holds at least
SURE = 0.5  # it guesses once an animal has this share of the votes
MOST = 25  # or after this many questions


# Families of questions where one answer often settles another: size, body, water.
FAMILIES = [
    ["size0", "size1", "size2", "size3"],
    ["fur", "feathers", "insect", "fish", "legs", "four", "eight", "hooves", "scales", "rope", "soft", "flat", "beak", "bill", "webbed", "catlike", "rodent", "hands"],
    ["water", "sea", "river", "desert"],
]


def settled():
    """settled[answer][question]: the questions of the same family that nobody would ask anymore after this answer, 0 or 1.

    No animal bigger than a cat fits in a hand: once the visitor said yes to the first, the second is never asked.
    """
    names = [name for name, *_ in QUESTIONS]
    family = np.zeros((len(names), len(names)), bool)
    for group in FAMILIES:
        members = [names.index(name) for name in group]
        family[np.ix_(members, members)] = True
    same = np.zeros((2, *family.shape), bool)
    for answer in (0, 1):
        for question in range(len(names)):
            left = TABLE[np.isin(TABLE[:, question], (answer, 0.5))]
            same[answer, question] = (left == 0).all(axis=0) | (left == 1).all(axis=0)
    return same & family


SETTLED = settled()


def useless(known):
    """For each game, the questions already asked or settled by an answer."""
    return ~np.isnan(known) | ((known == 0) @ SETTLED[0]) | ((known == 1) @ SETTLED[1])


def visitors(animals, rng, wrong=WRONG, unsure=UNSURE):
    """What visitors who think of these animals answer to every question: 1 yes, 0 no, 0.5 not sure."""
    truth = TABLE[animals]
    answers = truth.copy()
    depends = truth == 0.5
    answers[depends] = rng.integers(0, 3, depends.sum()) / 2
    luck = rng.random(truth.shape)
    answers[~depends & (luck < unsure)] = 0.5
    slip = ~depends & (luck > 1 - wrong)
    answers[slip] = 1 - truth[slip]
    return answers


def grow(seed):
    """A trained forest, each tree as lists with one value for each node, a node being just before its left branch.

    question: -1 for a leaf. up_to: the answers up to this one go left. right: where the right branch starts.
    share: the part of the visitors that went left. gain: how much the question tells, in bits, times that node's worth.
    votes: for a leaf, [animal, share of the visitors] pairs.
    """
    rng = np.random.default_rng(seed)
    animals = np.repeat(np.arange(len(ANIMALS)), VISITORS)
    forest = RandomForestClassifier(TREES, max_features=SEEN, min_samples_leaf=LEAF, random_state=seed)
    forest.fit(Tensor(visitors(animals, rng)), Tensor(animals))
    return [flatten(tree.root, seen) for tree, seen in zip(forest.trees, forest.feature_indices_per_tree)]


def bits(counts):
    parts = counts[counts > 0] / counts.sum()
    return -np.sum(parts * np.log2(parts))


def flatten(root, seen):
    tree = {name: [] for name in ("question", "up_to", "right", "share", "gain", "votes")}

    def add(node):
        here = len(tree["question"])
        total = node.value.sum()
        values = {"question": -1, "up_to": 0, "right": 0, "share": 0, "gain": 0, "votes": 0}
        if node.is_leaf:
            values["votes"] = [[int(animal), round(node.value[animal] / total, 4)] for animal in np.flatnonzero(node.value)]
        else:
            left = node.left.value.sum() / total
            gain = bits(node.value) - left * bits(node.left.value) - (1 - left) * bits(node.right.value)
            values |= {"question": int(seen[node.feature_index]), "up_to": node.threshold, "share": round(left, 4), "gain": round(gain, 4)}
        for name, value in values.items():
            tree[name].append(value)
        if not node.is_leaf:
            add(node.left)
            tree["right"][here] = len(tree["question"])
            add(node.right)

    add(root)
    return tree


class Reader:
    """Plays many games at once with a few trees.

    A visitor starts at the foot of each tree. Where a question is not asked yet, they go both ways at once, in the same
    shares as in the training. The next question is the one that tells the trees the most.
    """

    def __init__(self, trees):
        starts = np.cumsum([0] + [len(tree["question"]) for tree in trees])
        self.foots = starts[:-1]
        whole = {name: np.concatenate([tree[name] for tree in trees]) for name in ("question", "up_to", "share", "gain")}
        self.question, self.up_to, self.share, self.gain = whole.values()
        self.right = np.concatenate([np.array(tree["right"]) + start for tree, start in zip(trees, starts)])
        self.leaves = np.flatnonzero(self.question < 0)
        self.votes = np.zeros((len(self.leaves), len(ANIMALS)))
        for row, pairs in enumerate(votes for tree in trees for votes in tree["votes"] if votes):
            for animal, share in pairs:
                self.votes[row, animal] = share
        depth = np.zeros(len(self.question), int)
        for node in np.flatnonzero(self.question >= 0):
            depth[[node + 1, self.right[node]]] = depth[node] + 1
        self.levels = [np.flatnonzero((self.question >= 0) & (depth == level)) for level in range(depth.max())]
        self.asked_at = [np.flatnonzero(self.question == n) for n in range(len(QUESTIONS))]

    def read(self, known):
        """known: one row for each game, NaN for what is not asked yet. Returns the votes, and what each question tells."""
        here = np.zeros((len(self.question), len(known)))
        here[self.foots] = 1 / len(self.foots)
        for nodes in self.levels:
            answers = known[:, self.question[nodes]].T
            left = np.where(np.isnan(answers), self.share[nodes, None], answers <= self.up_to[nodes, None])
            here[nodes + 1] = here[nodes] * left
            here[self.right[nodes]] = here[nodes] * (1 - left)
        told = np.stack([self.gain[nodes] @ here[nodes] for nodes in self.asked_at], axis=1)
        told[useless(known)] = 0
        return here[self.leaves].T @ self.votes, told

    def play(self, answers):
        """Returns the guess of each game, and the questions asked, in order, -1 after the last one."""
        known = np.full(answers.shape, np.nan)
        asked = np.full((len(answers), MOST), -1)
        for turn in range(MOST):
            votes, told = self.read(known)
            going = np.flatnonzero((votes.max(axis=1) < SURE) & (told.max(axis=1) > 1e-9))
            if not len(going):
                break
            asked[going, turn] = told[going].argmax(axis=1)
            known[going, asked[going, turn]] = answers[going, asked[going, turn]]
        return self.read(known)[0].argmax(axis=1), asked


def exam(trees, seed, times=3, **slips):
    """Share of good guesses with new visitors, and questions they get."""
    animals = np.repeat(np.arange(len(ANIMALS)), times)
    guesses, asked = Reader(trees).play(visitors(animals, np.random.default_rng(seed), **slips))
    return float(np.mean(guesses == animals)), float((asked >= 0).sum(axis=1).mean())


def train(seed):
    trees = grow(seed)
    return trees, exam(trees, 1000)[0]


def curve(job):
    trees, count = job
    results = [exam(trees[:count], 2000, times=8, wrong=wrong, unsure=UNSURE) for wrong in (0, 0.05, 0.1)]
    return {"trees": count, "right": [round(100 * right, 1) for right, _ in results], "asked": [round(asked, 1) for _, asked in results]}


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main():
    with ProcessPoolExecutor() as pool:
        tries = list(pool.map(train, range(8)))
        print("Right with new visitors:", ", ".join(f"{score:.1%}" for _, score in tries))
        trees, _ = max(tries, key=lambda one: one[1])
        history = list(pool.map(curve, [(trees, count) for count in range(1, TREES + 1)]))
    for row in history:
        print(row)

    french = lambda text: text.replace(" ?", "\u00a0?")  # noqa: E731
    write(SITE / "src/data/hoot/animals.json", {
        "animals": [[english, other] for english, other, _ in ANIMALS.values()],
        "questions": [[english, french(other)] for _, english, other, _, _ in QUESTIONS],
        "table": ["".join({0: "n", 1: "y"}.get(value, "?") for value in row) for row in TABLE],
        "settled": [[np.flatnonzero(SETTLED[answer, n]).tolist() for answer in (0, 1)] for n in range(len(QUESTIONS))],
        "sure": SURE,
        "most": MOST,
    })
    write(SITE / "src/data/hoot/forest.json", trees)
    write(SITE / "src/data/history/hoot.json", history)

    animals = np.random.default_rng(5).integers(0, len(ANIMALS), 12)
    answers = visitors(animals, np.random.default_rng(6))
    games = []
    for count in (1, 4, 16):
        reader = Reader(trees[:count])
        guesses, asked = reader.play(answers)
        full = reader.read(answers)[0]
        for n in range(len(animals)):
            games.append({"trees": count, "answers": answers[n].tolist(), "asked": asked[n][asked[n] >= 0].tolist(),
                          "guess": int(guesses[n]), "votes": np.round(full[n], 6).tolist()})
    write(SITE / "tests/hoot-games.json", games)


if __name__ == "__main__":
    main()
