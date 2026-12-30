"""Teaches cats and mice against each other, with the evolution strategy of NeuroTrain, starting from an earlier network.

    python train_chase.py train weights.npy 0 0.npy    # one training: the weights it starts from, its seed, its file
    python train_chase.py publish 0.npy 1.npy          # compares trainings, one per size, and writes them for the website

weights.npy holds what the sliding block learned on the courses, then with loose blocks. Every cat and every mouse starts
from it, already able to go to a checkpoint and to jump. Then three cats and three mice learn together, each one against
all the others, those of today and those of earlier generations, so that nobody forgets how to beat an old trick.
The website shows the networks of the turning points: whenever the share of rounds won by the cats has moved a lot.
"""

import json
import pickle
import sys
import time
from functools import partial
from pathlib import Path

import numpy as np
from numba import njit, prange

from brain import ROOT, Linear, NeuralNetwork  # finds NeuroTrain, so it comes before the next one
from Evolution import EvolutionStrategy
from games.chase import (
    FLIPPED, HANDS, INPUTS, MIRRORED, OUTPUTS, ROOMS, ROUND, SHAPES, SIDE, SIGHT, TURNED, layers, play, random_room, room, start,
)  # fmt: skip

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


def half(shape):
    """What evolves: half of the neurons of each hidden layer. The other half is their mirror image, as in train_parkour.py."""
    sizes = [size for size in shape if size]
    return NeuralNetwork([Linear(entries, size // 2) for entries, size in zip([INPUTS, *sizes], sizes)] + [Linear(sizes[-1] // 2, OUTPUTS)])


def whole(genomes, shape):
    genomes, at, parts, entries = np.atleast_2d(genomes), 0, [], INPUTS
    for size in [size for size in shape if size]:
        part = genomes[:, at : at + (entries + 1) * size // 2].reshape(-1, entries + 1, size // 2).transpose(0, 2, 1)
        at += (entries + 1) * size // 2
        # A mirror flips what is seen. In the next layer, it swaps the two halves.
        mirror = part[:, :, np.r_[MIRRORED, INPUTS]] * np.r_[FLIPPED, 1] if len(parts) == 0 else part[:, :, np.r_[entries // 2 : entries, : entries // 2, entries]]
        parts += [part, mirror]
        entries = size
    end = genomes[:, at:].reshape(-1, entries // 2 + 1, OUTPUTS).transpose(0, 2, 1).copy()
    end[:, TURNED < 0, -1] = 0  # no favorite side
    parts.append(np.concatenate([end[:, :, :-1], end[:, :, :-1] * TURNED[:, None], end[:, :, -1:]], 2))
    return np.concatenate([part.reshape(len(genomes), -1) for part in parts], 1)


def shape_of(net):
    """The hidden layers of a network of Mover, which has three inputs less."""
    return next(shape for shape in SHAPES if len(net) == (SIGHT + 2) * shape[0] + (shape[0] + 1) * shape[1] + ((shape[1] or shape[0]) + 1) * OUTPUTS)


def genome_of(net, mouse=False):
    """What to evolve, from a network of Mover that does not see the other one yet: these inputs start without effect.
    Mover has one input more, the order to drop a block, which nobody gives here. A mouse has no target: it starts as if there was
    one a few meters ahead, so it runs straight away from the cat, and what it sees there instead starts without effect too."""
    size, second = shape_of(net)
    first = np.delete(net[: (SIGHT + 2) * size // 2].reshape(size // 2, SIGHT + 2), HANDS, 1)
    first = np.concatenate([first[:, :SIGHT], np.zeros((size // 2, INPUTS - SIGHT)), first[:, SIGHT:]], 1)
    if mouse:
        first[:, -1] += first[:, 5] + first[:, 9]
        first[:, [5, 6, 9, 10]] = 0
    parts, at = [first], (SIGHT + 2) * size
    if second:
        parts.append(net[at : at + (size + 1) * second // 2].reshape(second // 2, size + 1))
        at, size = at + (size + 1) * second, second
    parts.append(net[at:].reshape(OUTPUTS, size + 1)[:, np.r_[: size // 2, size]])
    return np.concatenate([part.T.ravel() for part in parts])


@njit
def one(rooms, seed, cat, mouse):
    """A round. Half of the seeds give one of the rooms, the others a random one."""
    np.random.seed(seed)
    fixed = seed % (2 * len(rooms))
    boxes = rooms[fixed].copy() if fixed < len(rooms) else random_room()
    return play(boxes, start(boxes), cat, mouse)


@njit(parallel=True)
def rate(rooms, player, copies, others, seeds):
    """The grade of each copy in each round. All copies play the same rounds."""
    many = len(seeds)
    grades = np.zeros((len(copies), many))
    for i in prange(len(copies) * many):
        n, k = i // many, i % many
        if player == 0:
            when, closest, _ = one(rooms, seeds[k], copies[n], others[k])
            # A catch, better when it is fast. Otherwise, having come close is worth a little.
            grades[n, k] = 2 - when / ROUND if when else 0.3 * (1 - closest / SIDE)
        else:
            when, closest, _ = one(rooms, seeds[k], others[k], copies[n])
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


@njit(parallel=True)
def carrying(rooms, cats, mice, rounds, first):
    """The share of the time that the mice hold a block."""
    held = np.zeros(rounds)
    for k in prange(rounds):
        held[k] = one(rooms, first + k, cats[k % len(cats)], mice[k // len(cats) % len(mice)])[2]
    return held.mean()


def train(origin, seed, save, generations=GENERATIONS):
    """Returns the whole networks kept along the way: [side][generation / KEEP][line].
    Every 25 generations, everything goes to the file `save`, and the same command goes on from there."""
    rng, shape = np.random.default_rng(seed), shape_of(origin)
    league = [[EvolutionStrategy(partial(half, shape), COPIES // 2, SPREAD, RATE, DECAY, 100 * seed + 10 * side + n) for n in range(LINES)] for side in range(2)]
    for side in range(2):
        for learner in league[side]:
            learner.center.data = genome_of(origin, side == 1)
            learner._draw()
    kept, first, begun = [[], []], 0, time.time()
    if save.exists():
        rng, league, kept, first = pickle.loads(save.read_bytes())
    for generation in range(first, generations + 1):
        if generation % 25 == 0:
            draft = save.with_suffix(".new")
            draft.write_bytes(pickle.dumps((rng, league, kept, generation)))
            draft.replace(save)
        today = [np.concatenate([whole(learner.center.data, shape) for learner in side]) for side in league]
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
                grades.append(rate(BOXES, side, whole(learner.genomes, shape), others, seeds))
        # Smaller and smaller steps, to end on a fine adjustment.
        progress = generation / generations
        for learner, grade in zip(league[0] + league[1], grades):
            learner.optimizer.lr = RATE * (1 - 0.85 * progress)
            learner.spread = SPREAD * (1 - 0.5 * progress)
            learner.step(grade.mean(1))


def best(trainings):
    """The number of the training whose last cats and mice do best against those of all the trainings."""
    # Pair by pair: they may not have the same number of neurons.
    won = np.array([[duels(BOXES, ours[0][-1], theirs[1][-1], 600, 7_000_000).mean() for theirs in trainings] for ours in trainings])
    print("Cats of each training against the mice of each one, in %:\n", (100 * won).round())
    notes = list(zip(won.mean(1), 1 - won.mean(0)))
    for n, (cat, mouse) in enumerate(notes):
        print(f"Training {n}, {size_of(trainings[n])}: its cats win {100 * cat:.0f}% of the rounds, its mice {100 * mouse:.0f}%")
    return max(range(len(notes)), key=lambda n: sum(notes[n]))


def size_of(training):
    return "x".join(str(size) for size in layers(training[0][0][0]) if size)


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
    """Writes what the website shows, with the weights rounded, and prints what each side did at each turning point.
    The trainings have networks of different sizes: the best one plays first, the others can be chosen."""
    trainings = [np.round(training, 3) for training in trainings]
    names, chosen = [size_of(training) for training in trainings], best(trainings)
    shares = [[round(100 * duels(BOXES, *side, 200, 9_000_000).mean(), 1) for side in zip(*training)] for training in trainings]
    stages = [turning_points([share / 100 for share in training]) for training in shares]
    cats, mice = trainings[chosen]
    pantheon = [np.concatenate(side[::PANTHEON]) for side in (cats, mice)]
    history = []
    for n, now in enumerate(shares[chosen]):
        cat = duels(BOXES, cats[n], pantheon[1], 24, 9_000_000).mean(1)
        mouse = 1 - duels(BOXES, pantheon[0], mice[n], 24, 9_000_000).mean(0)
        history.append({"generation": n * KEEP, "now": now, "cat": np.round(100 * cat, 1).tolist(), "mouse": np.round(100 * mouse, 1).tolist(), "carried": round(100 * carrying(BOXES, cats[n], mice[n], 900, 9_000_000), 1),
                        "sizes": {name: share[n] for name, share in zip(names, shares)}})
    # The same measures in the older versions of the game, which do not change anymore.
    for row, older in zip(history, json.loads((SITE / "src" / "data" / "history" / "chase-before.json").read_text(encoding="utf-8"))):
        row["before"] = older
    for n in stages[chosen]:
        history[n]["turn"] = True
    write(SITE / "src" / "data" / "history" / "chase.json", history)
    timelines = SITE / "src" / "data" / "timelines"
    for n, ((cat, mouse), points) in enumerate(zip(trainings, stages)):
        catches = duels(BOXES, np.concatenate(cat[points]), np.concatenate(mouse[points]), 200, 9_000_000)  # the same rounds as the curve
        timeline = {
            "stages": [p * KEEP for p in points], "lines": LINES, "layers": [size for size in layers(cat[0, 0]) if size], "catches": np.round(100 * catches).astype(int).tolist(),
            "cat": cat[points].tolist(), "mouse": mouse[points].tolist(),
        }  # fmt: skip
        if n == chosen:
            write(timelines / "chase.json", {"sizes": {name: [p * KEEP for p in points] for name, points in zip(names, stages)}, **timeline})
        else:
            write(timelines / "chase-sizes" / f"{names[n]}.json", timeline)
    for name, share, points, (cats, mice) in zip(names, shares, stages, trainings):
        for a, b in zip([None, *points], points):
            print(f"\n{name}, generation {b * KEEP}: cats win {share[b]}%")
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
