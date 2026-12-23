"""Evolves flocks of birds that learn Flappy, with the genetic algorithm of NeuroTrain, and sends the best to the website.

    python train_flappy.py        one training
    python train_flappy.py 24     24 trainings, several at once: the best one is kept

Each bird is a small network. The birds that fly the farthest are the parents of the next generation.
In site/src/data/: timelines/flappy.json gets the whole flock at each of the STAGES, history/flappy.json the scores of
every generation. In site/tests/: a recorded flight, which the website must replay exactly.
"""

import json
import multiprocessing
import os
import random
import sys
import tempfile
import time
from pathlib import Path

import numpy as np

from brain import ROOT, Linear, NeuralNetwork, relu, save_model
from games.flappy import ACTIONS, INPUTS, Flock

from Evolution.genetic import GeneticAlgorithm  # from NeuroTrain, which brain makes importable

SITE = ROOT.parent / "site"
BIRDS = 100
NEURONS = 4
STAGES = [0, 10, 20, 50, 100, 200]  # generations shown on the website
COURSES = 3  # flights that rate a generation, always with new gates: luck on one course is not enough
MUTATION = 0.2, 0.02  # size of the random changes, at the start and at the end: big ones explore, small ones polish
LAST_GATE = 100  # a flight ends there
EXAM = 12  # flights that rate a stage, the same for every training


def new_brain():
    return NeuralNetwork().add(Linear(INPUTS, NEURONS)).add(relu).add(Linear(NEURONS, ACTIONS))


def decide(genomes, seen):
    """The choice of every bird at once: true to flap. Each row of genomes holds the weights of new_brain()."""
    ends = np.cumsum([INPUTS * NEURONS, NEURONS, NEURONS * ACTIONS])
    first, bias, second, last = np.split(genomes, ends, axis=1)
    hidden = np.maximum(0, np.einsum("bi,bin->bn", seen, first.reshape(-1, INPUTS, NEURONS)) + bias)
    out = np.einsum("bn,bna->ba", hidden, second.reshape(-1, NEURONS, ACTIONS)) + last
    return out[:, 1] > out[:, 0]


def fly(genomes, course):
    """Returns how many steps each bird flew, and how many gates it passed."""
    flock = Flock(random.Random(course).random, len(genomes))
    steps = np.zeros(len(genomes))
    while not flock.done and flock.passed < LAST_GATE:
        flock.step(decide(genomes, flock.observe()))
        steps += flock.alive
    return steps, flock.score


def snapshot(evolution):
    """The whole flock for the website, best bird first, with the gates each one passes. The model is the best bird, as a file of NeuroTrain."""
    genomes = np.round(evolution.genomes, 3)
    gates = np.mean([fly(genomes, f"exam {n}")[1] for n in range(EXAM)], axis=0)
    order = np.argsort(-gates, kind="stable")
    champion = int(order[0])
    evolution.genomes = np.where(np.arange(BIRDS)[:, None] == champion, genomes, evolution.genomes)
    with tempfile.TemporaryDirectory() as folder:
        model = json.loads(save_model(evolution.model(champion), Path(folder) / "model.json").read_text("utf-8"))
    return {
        "generation": evolution.generation, "gates": np.round(gates[order], 1).tolist(),
        "model": model, "genomes": genomes[order].tolist(),
    }  # fmt: skip


def train(seed):
    evolution = GeneticAlgorithm(new_brain, population=BIRDS, mutation_rate=0.1, seed=seed)
    stages, history = [], []
    begun = time.time()
    while True:
        generation = evolution.generation
        if generation in STAGES:
            stages.append(snapshot(evolution))
        flights = [fly(evolution.genomes, f"{seed} {generation} {n}") for n in range(COURSES)]
        gates = np.mean([score for _, score in flights], axis=0)
        history.append({"generation": generation, "average": round(float(gates.mean()), 2), "best": round(float(gates.max()), 2)})
        if generation == STAGES[-1]:
            break
        start, end = MUTATION
        evolution.mutation_size = start + (end - start) * generation / STAGES[-1]
        evolution.step(np.mean([steps for steps, _ in flights], axis=0))
    print(f"training {seed}: {[(round(float(np.mean(s['gates'])), 1), s['gates'][0]) for s in stages]}, {time.time() - begun:.0f} s", flush=True)
    return stages, history


def record(stage):
    """A flight of the five best birds, with what they saw every 25 steps."""
    rng = random.Random(1)
    draws, flaps, checks = [], [], []

    def draw():
        draws.append(rng.random())
        return draws[-1]

    genomes = np.array(stage["genomes"][:5])
    flock = Flock(draw, len(genomes))
    while not flock.done and flock.passed < 40:
        chosen = decide(genomes, flock.observe())
        flock.step(chosen)
        flaps.append("".join(str(int(flap)) for flap in chosen))
        if flock.steps % 25 == 0 or flock.done:
            checks.append({"step": flock.steps, "y": flock.y.tolist(), "score": flock.score.tolist(), "seen": flock.observe().tolist()})
    return {"draws": draws, "flaps": flaps, "checks": checks}


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content), encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) > 2 or not all(value.isdigit() and int(value) for value in sys.argv[1:]):
        sys.exit("Usage: python train_flappy.py [number of trainings]")
    trainings = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    with multiprocessing.Pool(min(trainings, os.cpu_count() or 1)) as pool:
        results = pool.map(train, range(trainings), chunksize=1)
    # The best training is the one whose last flock flies the farthest, on average and for its best bird.
    stages, history = max(results, key=lambda result: np.mean(result[0][-1]["gates"]) + result[0][-1]["gates"][0])
    write(SITE / "src" / "data" / "timelines" / "flappy.json", stages)
    write(SITE / "src" / "data" / "history" / "flappy.json", history)
    flight = record(stages[-1])
    write(SITE / "tests" / "flappy-games.json", flight)
    print(f"Kept: {np.mean(stages[-1]['gates']):.1f} gates on average, {stages[-1]['gates'][0]} for the best. Test flight: {len(flight['flaps'])} steps.")
