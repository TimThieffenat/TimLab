"""Teaches a network to fly a fighter plane and to win duels, with the evolution strategy of NeuroTrain.

    python train_dogfight.py train 0 0.npy        # one training: its seed, its file
    python train_dogfight.py publish 0.npy 1.npy  # keeps the best training and writes it for the website

The network first meets a drone that circles and never shoots: enough to learn to stay in the air, to turn toward a plane and
to pull the trigger at the right time. Then it meets itself, its own earlier generations and a scripted pilot, more and more.
"""

import json
import pickle
import sys
import time
from pathlib import Path

import numpy as np
from numba import njit, prange

from brain import ROOT, Linear, NeuralNetwork  # finds NeuroTrain, so it comes before the next one
from Evolution import EvolutionStrategy
from games.dogfight import CLIMBER, SKIMMER, ACE, CRASH, DRONE, HEALTH_FULL, HIDDEN, INPUTS, LEFT, NETWORK, OUTPUTS, ROUND, SHOT, play

COPIES = 128  # networks tried at each generation
ROUNDS = 12  # rounds that rate a copy, each against another opponent
SCHOOL = 60  # generations against the drone alone
KEEP = 5  # generations between two networks kept as future opponents
GENERATIONS = 800  # then three times 200 more, with `more`
STAGES = [0, 25, 100, 200, 400, 600, 800, 1000, 1200, 1400]  # generations shown on the website
SPREAD, RATE = 0.1, 0.04
WASTE = 0.004  # what each round that touches nothing costs
SITE = ROOT.parent / "site"


def make():
    return NeuralNetwork([Linear(INPUTS, HIDDEN), Linear(HIDDEN, OUTPUTS)])


@njit
def grade_of(cost, winner, why, steps, behind, missed, health, rival):
    """Staying in the air and in the zone comes first, then holding the rival in the sight, then touching it without wasting
    rounds, then winning, fast if possible."""
    grade = steps / ROUND if why == CRASH or why == LEFT else 1.0
    if winner != 0 and (why == CRASH or why == LEFT):
        grade -= 3.0
    grade += 2 * behind + 0.2 * (HEALTH_FULL - rival) - 0.1 * (HEALTH_FULL - health) - cost * missed
    if winner == 0 and why == SHOT:
        grade += 3 + (1 - steps / ROUND)
    return grade


@njit(parallel=True)
def rate(copies, kinds, others, seeds, cost):
    """The grade of each copy in each round. All copies play the same rounds. cost: what a round that touches nothing costs."""
    many = len(seeds)
    grades = np.zeros((len(copies), many))
    for i in prange(len(copies) * many):
        n, k = i // many, i % many
        grades[n, k] = grade_of(cost, *play(seeds[k], np.array([NETWORK, kinds[k]]), (copies[n], others[k])))
    return grades


@njit(parallel=True)
def duels(ours, kind, theirs, rounds, first):
    """For each of `ours` against each of `theirs`: rounds won, lost, and ended by a crash or by leaving, as shares."""
    table = np.zeros((len(ours), len(theirs), 3))
    for i in prange(len(ours) * len(theirs)):
        a, b = i // len(theirs), i % len(theirs)
        for k in range(rounds):
            winner, why, _, _, _, _, _ = play(first + k, np.array([NETWORK, kind]), (ours[a], theirs[b]))
            table[a, b, 0] += winner == 0
            table[a, b, 1] += winner == 1
            table[a, b, 2] += winner == 1 and why != SHOT
    return table / rounds


def train(seed, save, generations=GENERATIONS, start=None):
    """Returns the network of every KEEP generations. Every 25 generations, everything goes to the file `save`, and the same
    command goes on from there."""
    rng = np.random.default_rng(seed)
    learner = EvolutionStrategy(make, COPIES // 2, SPREAD, RATE, 0.0, seed)
    kept, first, begun = [], 0, time.time()
    if start is not None:  # a few more generations for a trained network: small steps, and no school
        learner.center.data[:] = start
    if save.exists():
        rng, learner, kept, first = pickle.loads(save.read_bytes())
    for generation in range(first, generations + 1):
        now = learner.center.data.copy()
        if generation % 25 == 0:
            draft = save.with_suffix(".new")
            draft.write_bytes(pickle.dumps((rng, learner, kept, generation)))
            draft.replace(save)
        if generation % KEEP == 0:
            kept.append(now)
        if generation % 25 == 0:
            one = now[None]
            drone, ace = duels(one, DRONE, one, 100, 5_000_000)[0, 0], duels(one, ACE, one, 100, 5_000_000)[0, 0]
            print(f"Training {seed}, generation {generation}: beats the drone {100 * drone[0]:.0f}%, the scripted pilot {100 * ace[0]:.0f}% (loses {100 * ace[1]:.0f}%), "
                  f"crashes or leaves {100 * drone[2]:.0f}%, {time.time() - begun:.0f} s", flush=True)  # fmt: skip
        if generation == generations:
            return np.array(kept)
        # Who it meets: the drone at school, then less and less of it.
        after = 1.0 if start is not None else max(0.0, min(1.0, (generation - SCHOOL) / SCHOOL))
        draw = rng.random(ROUNDS)
        kinds = np.where(draw < 1 - 0.8 * after, DRONE, np.where(draw < 1 - 0.55 * after, ACE, NETWORK))
        if start is not None:  # the extra generations also meet a rival that stays low, and one that stays high
            kinds[draw > 0.62] = CLIMBER
            kinds[draw > 0.75] = SKIMMER
        others = np.array([kept[rng.integers(len(kept))] if rng.random() < 0.5 else now for _ in range(ROUNDS)])
        progress = 1.0 if start is not None else generation / generations
        learner.optimizer.lr = RATE * (1 - 0.8 * progress)
        learner.spread = SPREAD * (1 - 0.5 * progress)
        learner.step(rate(learner.genomes, kinds, others, rng.integers(1, 1_000_000_000, size=ROUNDS), WASTE).mean(1))


def publish(trainings):
    """Writes what the website shows: the stages of the best training, and how each one does against the others."""
    last = np.array([training[-1] for training in trainings])
    won = duels(last, NETWORK, last, 200, 7_000_000)
    ace = duels(last, ACE, last[:1], 200, 7_000_000)[:, 0]
    for n in range(len(trainings)):
        print(f"Training {n}: wins {100 * won[n, :, 0].mean():.0f}% against the others, {100 * ace[n, 0]:.0f}% against the scripted pilot")
    alone = np.array([duels(last[n : n + 1], NETWORK, last[n : n + 1], 200, 8_000_000)[0, 0, :2].sum() for n in range(len(last))])
    for n in range(len(trainings)):
        print(f"Training {n}: {100 * alone[n]:.0f}% of its duels against itself have a winner")
    # A pilot that never fights is not chosen: half of the choice is how often its own duels have a winner.
    chosen = int(np.argmax(won[:, :, 0].mean(1) - won[:, :, 1].mean(1) + ace[:, 0] - ace[:, 1] + 2 * alone))
    stages = [stage for stage in STAGES if stage // KEEP < len(trainings[chosen])]
    nets = np.round(np.array([trainings[chosen][stage // KEEP] for stage in stages]), 3)
    table = duels(nets, NETWORK, nets, 200, 9_000_000)
    share = lambda values: np.round(100 * values).astype(int).tolist()  # noqa: E731
    write(SITE / "src" / "data" / "timelines" / "dogfight.json", {"stages": stages, "layers": [HIDDEN], "wins": share(table[:, :, 0]), "models": nets.tolist()})
    # The curve: every 25 generations, against the drone, the scripted pilot and the last network.
    along = np.round(trainings[chosen][::25 // KEEP], 3)
    pilot, drone, last = (duels(along, kind, along[-1:], 200, 9_000_000)[:, 0] for kind in (ACE, DRONE, NETWORK))
    history = [{"generation": 25 * n, "pilot": round(100 * pilot[n, 0], 1), "drone": round(100 * drone[n, 0], 1), "last": round(100 * last[n, 0], 1), "lost": round(100 * (drone[n, 2] + pilot[n, 2]) / 2, 1)} for n in range(len(along))]
    write(SITE / "src" / "data" / "history" / "dogfight.json", history)
    for row in history:
        print(row)


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["train", seed, path] if seed.isdigit():
            np.save(path, train(int(seed), Path(path).with_suffix(".pkl")).astype(np.float32))
        case ["train", seed, path, generations] if seed.isdigit():
            np.save(path, train(int(seed), Path(path).with_suffix(".pkl"), int(generations)).astype(np.float32))
        case ["more", seed, before, path, generations] if seed.isdigit():
            old = np.load(before).astype(float)
            new = train(int(seed), Path(path).with_suffix(".pkl"), int(generations), old[-1])
            np.save(path, np.concatenate([old, new[1:]]).astype(np.float32))
        case ["publish", *paths] if paths:
            publish([np.load(path).astype(float) for path in paths])
        case _:
            sys.exit("Usage: python train_dogfight.py train <seed> <file>, or publish <files>")
