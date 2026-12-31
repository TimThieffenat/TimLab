"""Gives the AIs of the website their exam again, for the "Results" part of the pages that need more than one score.

    python results.py             all of them, about three minutes
    python results.py digits      only one of them

To run after each training. In site/src/data/results/<project>.json:

    digits, rocket, hoot    the answers. For each stage, a table with one row per right answer and one column per answer given
    pong                    the % of games that each AI wins against each other one
    racer                   the steps that each AI needs on each track, null if it never arrives

The website computes every score from them, and site/tests/results.test.js checks that they match the AIs on the website.
The scores of the other games are already in the files that their training writes.
"""

import itertools
import json
import random
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from brain import ROOT, Tensor

from Export.model_io import model_from_dict  # from NeuroTrain, which brain makes importable

DATA = ROOT.parent / "site" / "src" / "data"


def networks(project):
    files = sorted((DATA / project).glob("*.json"))
    return [(stage["seen"], model_from_dict(stage["model"])) for stage in (json.loads(file.read_text("utf-8")) for file in files)]


def count(right, given, size):
    table = np.zeros((size, size), dtype=int)
    np.add.at(table, (right, given), 1)
    return table


def digits():
    """The 10,000 digits of the exam of MNIST."""
    from train_digits import FILES, load

    images, labels = load(FILES[2]), load(FILES[3])
    return [
        {"seen": seen, "table": count(labels, np.concatenate([network.predict(Tensor(images[n : n + 500])).numpy() for n in range(0, len(images), 500)]).argmax(axis=1), 10).tolist()}
        for seen, network in networks("digits")
    ]


def rocket():
    """The same long sound as live() in train_rocket.py: 1,000 words by people never heard. For each word, the first order heard, or none."""
    from train_rocket import RATE, download, hear, load, stream

    download()
    (_, _, exam), noises = load()
    sound, words = stream(exam, noises, 1000, np.random.default_rng(7))
    stages = []
    for seen, network in networks("rocket"):
        heard, used, given = hear(network, sound), set(), []
        for _, start, end in words:
            found = [n for n, (_, at) in enumerate(heard) if n not in used and start < at < end + 0.4 * RATE]
            used.update(found)
            given.append(heard[found[0]][0] if found else 3)
        stages.append({"seen": seen, "table": count([answer for answer, _, _ in words], given, 4).tolist()})
    return stages


def hoot():
    """The same made-up visitors as the exams of train_hoot.py and train_hoot_boost.py: 8 for each animal, wrong 1 time in 20."""
    from games.animals import ANIMALS
    from train_hoot import Reader, visitors
    from train_hoot_boost import load

    names = list(ANIMALS)
    # The groups of games/animals.py, by their first animal: mammals, birds, reptiles and amphibians, fish, and without bones, in the sea and on land.
    firsts = [names.index(name) for name in ("dog", "chicken", "snake", "goldfish", "octopus", "bee")]
    group = np.searchsorted(firsts, np.arange(len(names)), side="right") - 1
    forest = json.loads((DATA / "hoot" / "forest.json").read_text("utf-8"))
    right = np.repeat(np.arange(len(names)), 8)
    answers = visitors(right, np.random.default_rng(2000))
    stages = []
    for seen, reader in [*((trees, Reader(forest[:trees])) for trees in (1, 4, 16)), ("XGBoost", load())]:
        given, _ = reader.play(answers)
        mistakes = count(right, given, len(names)) * (1 - np.eye(len(names), dtype=int))
        most = np.unravel_index(mistakes.argmax(), mistakes.shape)
        stages.append({
            "seen": seen,
            "table": count(group[right], group[given], len(firsts)).tolist(),
            "found": np.bincount(group[right], given == right).astype(int).tolist(),  # the very animal, for each group
            "mistake": [int(most[0]), int(most[1]), int(mistakes[most])],  # the most common one: the animal, the guess, how many times
        })
    return stages


def quick(model):
    """What a network answers, without the slower tensors of NeuroTrain."""
    layers = [(np.array(layer["weight"]), np.array(layer["bias"])) for layer in model["layers"] if layer["type"] == "Linear"]

    def answer(seen):
        for n, (weight, bias) in enumerate(layers):
            seen = np.dot(np.maximum(seen, 0) if n else seen, weight) + bias
        return seen

    return answer


def files(project):
    return [json.loads(file.read_text("utf-8")) for file in sorted((DATA / project).glob("*.json"))]


GAMES = 100  # on each side, for two AIs


def duel(pair):
    """Games won by the left one, a draw being half a win."""
    from games.pong import Game

    left, right = map(quick, pair)
    won = 0
    for seed in range(GAMES):
        game = Game(random.Random(seed).random)
        while not game.done:
            game.step([int(left(game.observe(0)).argmax()), int(right(game.observe(1)).argmax())])
        won += (game.score[0] > game.score[1]) + (game.score[0] == game.score[1]) / 2
    return won


def pong():
    stages = files("pong")
    pairs = list(itertools.permutations(range(len(stages)), 2))
    with ProcessPoolExecutor() as pool:
        won = dict(zip(pairs, pool.map(duel, [(stages[a]["model"], stages[b]["model"]) for a, b in pairs])))
    # Each one plays on both sides.
    wins = [[None if a == b else round(100 * (won[a, b] + GAMES - won[b, a]) / (2 * GAMES), 1) for b in range(len(stages))] for a in range(len(stages))]
    return {"games": [stage["games"] for stage in stages], "wins": wins}


TRACKS = 100


def race(model):
    from games.racer import Game

    answers = quick(model)
    lines = len(model["layers"][0]["weight"])  # one input for each, except the one right behind the car, and the speed
    steps = []
    for seed in range(TRACKS):
        game = Game(random.Random(5_000_000 + seed).random, forgiving=True, rays=lines)  # the rules of the website
        while not game.done and game.steps < 1800:  # a minute and a half, as on the website
            game.step(game.choose(answers(game.observe())))
        steps.append(game.steps if game.finished else None)
    return steps


def racer():
    """Tracks that no training uses."""
    with ProcessPoolExecutor() as pool:
        steps = pool.map(race, [stage["model"] for stage in files("racer")])
        return [{"games": stage["games"], "score": stage["score"], "steps": one} for stage, one in zip(files("racer"), steps)]


if __name__ == "__main__":
    exams = {"digits": digits, "rocket": rocket, "hoot": hoot, "pong": pong, "racer": racer}
    if not set(sys.argv[1:]) <= set(exams):
        sys.exit(f"Usage: python results.py [{'] ['.join(exams)}]")
    for project in sys.argv[1:] or exams:
        path = DATA / "results" / f"{project}.json"
        path.parent.mkdir(exist_ok=True)
        path.write_text(json.dumps(exams[project](), separators=(",", ":")), encoding="utf-8")
        print(path)
