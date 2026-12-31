"""Trains a network by evolution, with the strategy of NeuroTrain. train.py uses it for the games that have an EVOLUTION.

One network moves toward the best of its slightly different copies, generation after generation. All the copies of a
generation play the same games. The game must have a compiled version, games/<name>_fast.py, with two functions:

    rate(genomes, neurons, options, games, past)    the grade of each copy. past: the network every few generations until now
    measure(weights, neurons, options, seeds)       what the website shows of a network

and, if some weights depend on others, such as those of a left that mirrors a right, two more:

    genes(options)                                  how many numbers evolution tunes, None for every weight
    shape(numbers)                                  all the weights of the network, from these numbers
"""

import importlib
import random
import time

import numpy as np

from brain import Linear, NeuralNetwork, load_game, new_model

from Evolution.genomes import from_genome  # from NeuroTrain, which brain makes importable
from Evolution.strategy import EvolutionStrategy


def flat(parts):
    return np.concatenate([part.ravel() for part in parts])


def evolve(name, neurons, options, seed):
    """Trains a network once. Returns the same as train() in train.py, games being generations."""
    module, fast = load_game(name), importlib.import_module(f"games.{name}_fast")
    use = module.EVOLUTION
    shape = getattr(fast, "shape", lambda weights: weights)

    def network():
        return new_model(module.Game(random.Random(0).random, **options), neurons)

    def tuned():
        # NeuroTrain evolves networks, so free numbers are the weights of a single neuron.
        count = fast.genes(options) if hasattr(fast, "genes") else None
        return NeuralNetwork().add(Linear(count - 1, 1)) if count else network()

    label = "-".join(map(str, [name, *options.values(), neurons, f"try {seed + 1}"]))
    strategy = EvolutionStrategy(tuned, pairs=use["pairs"], seed=seed, spread=use["spread"], lr=use["rate"])
    if use.get("blank"):  # every weight starts at zero, with no luck of the draw. Only without a hidden layer
        strategy.center.data[:] = 0
        strategy._draw()
    last = max(module.CHECKPOINTS)
    saved, history, past = {}, [], []
    start = time.time()
    for generation in range(last + 1):
        weights = shape(strategy.center.data)
        if generation % 5 == 0:
            past.append(weights.copy())
        if generation % max(1, last // 100) == 0:
            marks = fast.measure(weights, neurons, options, range(2_000_000, 2_000_050))
            history.append({"games": generation} | {key: value and round(value, 2) for key, value in marks.items()})
        if generation in module.CHECKPOINTS:
            marks = fast.measure(weights, neurons, options, range(1_000_000, 1_000_300))
            saved[generation] = ([part.data for part in from_genome(network(), weights).parameters()], marks)
            print(f"{label}: {generation:4d} generations, {marks}, {time.time() - start:.0f} s", flush=True)
        if generation == last:
            return saved, history
        # Smaller and smaller moves, to settle.
        strategy.optimizer.lr = use["rate"] * (1 - 0.9 * generation / last)
        strategy.spread = use["spread"] * (1 - 0.7 * generation / last)
        first = 10_000_000 * (seed + 1) + generation * use["games"]
        games = range(first, first + use["games"])
        strategy.step(fast.rate([shape(copy) for copy in strategy.genomes], neurons, options, games, past))


def grade(name, parts, neurons, options):
    """How good a network is, to compare trainings: its grade as in training, on games no training uses."""
    fast = importlib.import_module(f"games.{name}_fast")
    return fast.rate([flat(parts)], neurons, options, range(3_000_000, 3_000_300), [])[0]
