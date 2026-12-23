"""Trains a network by evolution, with the strategy of NeuroTrain. train.py uses it for the games that have an EVOLUTION.

One network moves toward the best of its slightly different copies, generation after generation. All the copies of a
generation play the same games. The game must have a compiled version, games/<name>_fast.py.
"""

import importlib
import random
import time

import numpy as np

from brain import load_game, new_model

from Evolution.strategy import EvolutionStrategy  # from NeuroTrain, which brain makes importable


def grade(play, weights, layers, options, boards, seeds):
    """The average grade of some games: the share of the board filled, then a big bonus for filling it all.

    Winning is worth more than all the apples together, and a little more when it is fast.
    """
    total = 0
    for i, seed in enumerate(seeds):
        size = boards[i % len(boards)]
        score, finished, moves = play(weights, layers, size, options.get("vision", 0), seed)
        total += score / (size * size - 3) + finished * (1.5 - 0.5 * moves / size**4)
    return total / len(seeds)


def measure(name, weights, neurons, options, seeds):
    """Plays games on the usual board. Returns the average score and the % of boards filled."""
    module, fast = load_game(name), importlib.import_module(f"games.{name}_fast")
    layers = np.array([*map(int, neurons.split("x")), module.Game.actions])
    played = [fast.play(weights, layers, module.Game.size, options.get("vision", 0), seed) for seed in seeds]
    return {
        "score": sum(score for score, _, _ in played) / len(played),
        "full": 100 * sum(finished for _, finished, _ in played) / len(played),
    }


def flat(parts):
    return np.concatenate([part.ravel() for part in parts])


def evolve(name, neurons, options, seed):
    """Trains a network once. Returns the same as train() in train.py, games being generations."""
    module, fast = load_game(name), importlib.import_module(f"games.{name}_fast")
    use = module.EVOLUTION
    boards = use["short_sight_boards" if options.get("vision") else "boards"]
    layers = np.array([*map(int, neurons.split("x")), module.Game.actions])
    label = "-".join(map(str, [name, *options.values(), neurons, f"try {seed + 1}"]))
    strategy = EvolutionStrategy(
        lambda: new_model(module.Game(random.Random(0).random), neurons), pairs=use["pairs"], seed=seed,
        spread=use["spread"], lr=use["rate"],
    )  # fmt: skip
    last = max(module.CHECKPOINTS)
    saved, history = {}, []
    start = time.time()
    for generation in range(last + 1):
        weights = strategy.center.data
        if generation % max(1, last // 100) == 0:
            marks = measure(name, weights, neurons, options, range(2_000_000, 2_000_050))
            history.append({"games": generation, "score": round(marks["score"], 2), "full": round(marks["full"], 1)})
        if generation in module.CHECKPOINTS:
            marks = measure(name, weights, neurons, options, range(1_000_000, 1_000_300))
            saved[generation] = ([part.data for part in strategy.model().parameters()], marks)
            print(
                f"{label}: {generation:4d} generations, {marks['score']:.1f} apples, "
                f"{marks['full']:.0f}% of boards filled, {time.time() - start:.0f} s", flush=True,
            )  # fmt: skip
        if generation == last:
            return saved, history
        # Smaller and smaller moves, to settle.
        strategy.optimizer.lr = use["rate"] * (1 - 0.9 * generation / last)
        strategy.spread = use["spread"] * (1 - 0.7 * generation / last)
        first = 10_000_000 * (seed + 1) + generation * use["games"]
        games = range(first, first + use["games"])
        strategy.step([grade(fast.play, copy, layers, options, boards, games) for copy in strategy.genomes])


def quality(name, parts, neurons, options):
    """How good a network is, to compare trainings: games finished, then average score. Games no training uses."""
    marks = measure(name, flat(parts), neurons, options, range(3_000_000, 3_000_300))
    return marks["full"], marks["score"]
