"""Teaches cats and mice against each other, with the evolution strategy of NeuroTrain, starting from an earlier network.

    python train_chase.py train weights.npy 0 0.npy    # one training: the weights it starts from, its seed, its file
    python train_chase.py publish 0.npy 1.npy          # compares trainings, and writes the best one for the website

weights.npy holds what the sliding block learned on the courses, then with loose blocks. Every cat and every mouse starts
from it, already able to go to a checkpoint and to jump. Then three cats and three mice learn together, each one against
all the others, those of today and those of earlier generations, so that nobody forgets how to beat an old trick.
The website shows the networks of the turning points: whenever the share of rounds won by the cats has moved a lot.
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
from games.chase import FLIPPED, HANDS, INPUTS, MIRRORED, OUTPUTS, ROOMS, ROUND, SIDE, SIGHT, TURNED, play, random_room, room, start

HIDDEN = 64
PAIRS = HIDDEN // 2
LINES = 3  # cats, and as many mice
COPIES = 128  # networks tried at each generation
OPPONENTS = 16  # rounds that rate a copy, each against another opponent
OLD = 0.5  # share of the opponents taken from earlier generations
KEEP = 5  # generations between two networks kept as future opponents
GENERATIONS = 300
SPREAD, RATE = 0.15, 0.06  # smaller, the mice never found how to dodge
DECAY = 0.002
TURN = 0.15  # the cats win that much more, or less, often than at the last turning point: a new one
PANTHEON = 10  # networks kept between two members of the pantheon, which measures the progress of the other side
SITE = ROOT.parent / "site"
BOXES = np.array([room(name) for name in ROOMS])


def half():
    """What evolves: half of the hidden neurons. The other half is their mirror image, as in train_parkour.py."""
    return NeuralNetwork([Linear(INPUTS, PAIRS), Linear(PAIRS, OUTPUTS)])


def whole(genomes):
    genomes = np.atleast_2d(genomes)
    first = genomes[:, : (INPUTS + 1) * PAIRS].reshape(-1, INPUTS + 1, PAIRS).transpose(0, 2, 1)
    second = genomes[:, (INPUTS + 1) * PAIRS :].reshape(-1, PAIRS + 1, OUTPUTS).transpose(0, 2, 1).copy()
    second[:, TURNED < 0, -1] = 0  # no favorite side
    other = first[:, :, np.r_[MIRRORED, INPUTS]] * np.r_[FLIPPED, 1]
    turned = second[:, :, :-1] * TURNED[:, None]
    end = np.concatenate([second[:, :, :-1], turned, second[:, :, -1:]], 2)
    return np.concatenate([part.reshape(len(genomes), -1) for part in (first, other, end)], 1)


def genome_of(net):
    """What to evolve, from a network of Mover that does not see the other one yet: these inputs start without effect.
    Mover has one input more, the order to drop a block, which nobody gives here."""
    first = np.delete(net[: (SIGHT + 2) * PAIRS].reshape(PAIRS, SIGHT + 2), HANDS, 1)
    first = np.concatenate([first[:, :SIGHT], np.zeros((PAIRS, INPUTS - SIGHT)), first[:, SIGHT:]], 1)
    end = net[(SIGHT + 2) * HIDDEN :].reshape(OUTPUTS, HIDDEN + 1)
    return np.concatenate([first.T.ravel(), end[:, np.r_[:PAIRS, HIDDEN]].T.ravel()])


@njit
def one(rooms, seed, cat, mouse):
    """A round. Half of the seeds give one of the rooms, the others a random one."""
    np.random.seed(seed)
    fixed = seed % (2 * len(rooms))
    boxes = rooms[fixed].copy() if fixed < len(rooms) else random_room()
    return play(boxes, start(boxes), cat, mouse, HIDDEN)


@njit(parallel=True)
def rate(rooms, player, copies, others, seeds):
    """The grade of each copy in each round. All copies play the same rounds."""
    many = len(seeds)
    grades = np.zeros((len(copies), many))
    for i in prange(len(copies) * many):
        n, k = i // many, i % many
        if player == 0:
            when, closest = one(rooms, seeds[k], copies[n], others[k])
            # A catch, better when it is fast. Otherwise, having come close is worth a little.
            grades[n, k] = 2 - when / ROUND if when else 0.3 * (1 - closest / SIDE)
        else:
            when, closest = one(rooms, seeds[k], others[k], copies[n])
            grades[n, k] = when / ROUND if when else 1.5
    return grades


@njit(parallel=True)
def duels(rooms, cats, mice, rounds, first):
    """The share of rounds won by each cat against each mouse."""
    won = np.zeros((len(cats), len(mice)))
    for i in prange(len(cats) * len(mice)):
        c, m = i // len(mice), i % len(mice)
        for k in range(rounds):
            won[c, m] += one(rooms, first + k, cats[c], mice[m])[0] > 0
    return won / rounds


def train(origin, seed, save, generations=GENERATIONS):
    """Returns the whole networks kept along the way: [side][generation / KEEP][line].
    Every 25 generations, everything goes to the file `save`, and the same command goes on from there."""
    rng = np.random.default_rng(seed)
    league = [[EvolutionStrategy(half, COPIES // 2, SPREAD, RATE, DECAY, 100 * seed + 10 * side + n) for n in range(LINES)] for side in range(2)]
    for learner in league[0] + league[1]:
        learner.center.data = genome_of(origin)
        learner._draw()
    kept, first, begun = [[], []], 0, time.time()
    if save.exists():
        rng, league, kept, first = pickle.loads(save.read_bytes())
    for generation in range(first, generations + 1):
        if generation % 25 == 0:
            draft = save.with_suffix(".new")
            draft.write_bytes(pickle.dumps((rng, league, kept, generation)))
            draft.replace(save)
        today = [np.concatenate([whole(learner.center.data) for learner in side]) for side in league]
        if generation % KEEP == 0:
            for side in range(2):
                kept[side].append(today[side])
        if generation % 25 == 0:
            won = 100 * duels(BOXES, *today, 100, 5_000_000)
            print(f"Training {seed}, generation {generation}: cats win {won.mean():.0f}% of the rounds, by cat {won.mean(1).round()}, by mouse {won.mean(0).round()}, {time.time() - begun:.0f} s", flush=True)
        if generation == generations:
            return np.array(kept)
        grades = []
        for side in range(2):
            for learner in league[side]:
                picks = rng.integers(LINES, size=OPPONENTS)
                old = rng.random(OPPONENTS) < OLD
                when = rng.integers(len(kept[1 - side]), size=OPPONENTS)
                others = np.array([kept[1 - side][w][p] if o else today[1 - side][p] for p, o, w in zip(picks, old, when)])
                seeds = rng.integers(1_000_000_000, size=OPPONENTS)
                seeds = seeds - seeds % (2 * len(ROOMS)) + np.arange(OPPONENTS) % (2 * len(ROOMS))  # each room as often
                grades.append(rate(BOXES, side, whole(learner.genomes), others, seeds))
        # Smaller and smaller steps, to end on a fine adjustment.
        progress = generation / generations
        for learner, grade in zip(league[0] + league[1], grades):
            learner.optimizer.lr = RATE * (1 - 0.85 * progress)
            learner.spread = SPREAD * (1 - 0.5 * progress)
            learner.step(grade.mean(1))


def best(trainings):
    """The training whose last cats and mice do best against those of all the trainings."""
    cats, mice = (np.concatenate([kept[side][-1] for kept in trainings]) for side in range(2))
    won = duels(BOXES, cats, mice, 200, 7_000_000)
    notes = [(won[k : k + LINES].mean(), 1 - won[:, k : k + LINES].mean()) for k in range(0, len(cats), LINES)]
    for n, (cat, mouse) in enumerate(notes):
        print(f"Training {n}: its cats win {100 * cat:.0f}% of the rounds, its mice {100 * mouse:.0f}%")
    return trainings[max(range(len(notes)), key=lambda n: sum(notes[n]))]


def turning_points(shares):
    """The measures where the share of rounds won has moved by TURN since the last turning point, plus the first and the last one."""
    # The median of three measures: a jump that does not last is not a turning point.
    steady = [float(np.median(shares[max(0, n - 1) : n + 2])) for n in range(len(shares))]
    points = [0]
    for n in range(1, len(shares)):
        if abs(steady[n] - steady[points[-1]]) >= TURN:
            points.append(n)
    return points if points[-1] == len(shares) - 1 else [*points, len(shares) - 1]


def publish(trainings):
    """Writes what the website shows, with the weights rounded, and prints what each side did at each turning point."""
    cats, mice = np.round(best(trainings), 3)
    pantheon = [np.concatenate(side[::PANTHEON]) for side in (cats, mice)]
    history = []
    for n in range(len(cats)):
        now = duels(BOXES, cats[n], mice[n], 200, 9_000_000).mean()
        cat = duels(BOXES, cats[n], pantheon[1], 24, 9_000_000).mean(1)
        mouse = 1 - duels(BOXES, pantheon[0], mice[n], 24, 9_000_000).mean(0)
        history.append({"generation": n * KEEP, "now": round(100 * now, 1), "cat": np.round(100 * cat, 1).tolist(), "mouse": np.round(100 * mouse, 1).tolist()})
    points = turning_points([row["now"] / 100 for row in history])
    for n in points:
        history[n]["turn"] = True
    write(SITE / "src" / "data" / "history" / "chase.json", history)
    catches = duels(BOXES, np.concatenate(cats[points]), np.concatenate(mice[points]), 200, 8_000_000)
    write(SITE / "src" / "data" / "timelines" / "chase.json", {
        "stages": [n * KEEP for n in points], "lines": LINES, "catches": np.round(100 * catches).astype(int).tolist(),
        "cat": cats[points].tolist(), "mouse": mice[points].tolist(),
    })  # fmt: skip
    for a, b in zip([None, *points], points):
        print(f"\nGeneration {b * KEEP}: cats win {history[b]['now']}%")
        if a is not None:  # each side is changed alone, before then after the other one
            before, cat, mouse, after = (100 * duels(BOXES, cats[c], mice[m], 200, 9_000_000).mean() for c, m in ((a, a), (b, a), (a, b), (b, b)))
            print(f"  {(cat - before + after - mouse) / 2:+.0f} from the cats, {(mouse - before + after - cat) / 2:+.0f} from the mice")


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["train", weights, seed, path] if seed.isdigit():
            np.save(path, train(np.load(weights), int(seed), Path(path).with_suffix(".pkl")).astype(np.float32))
        case ["publish", *paths] if paths:
            publish([np.load(path).astype(float) for path in paths])
        case _:
            sys.exit("Usage: python train_chase.py train <weights> <seed> <file>, or publish <files>")
