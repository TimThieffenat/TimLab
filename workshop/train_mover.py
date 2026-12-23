"""Teaches a sliding block to carry another one from A to B, by evolution, starting from what it learned on the Parkour courses.

    python train_mover.py parkour.npy [seed]

parkour.npy holds the weights learned on the courses, in one row. This is EvolutionStrategy, in NeuroTrain. Each generation plays the six rooms,
stretched at random so that nothing can be learned by heart, and half of the attempts begin in the middle of the route.
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
from numba import njit, prange
from numba.typed import List

from brain import NeuralNetwork  # finds NeuroTrain, so it comes before the next ones
from Evolution import EvolutionStrategy
from games.blocks import DECISIONS_PER_SECOND, MIRROR, OUTPUTS, SEEN, SIGNS
from games.blocks import carry
from games.mover import DATA, FIXED, NAMES, PUT, TAKE, build, dropped, end_of, observe, play
from train_parkour import HIDDEN, export, half, think

LIMIT = 30 * DECISIONS_PER_SECOND
KEPT = Path(__file__).resolve().parent / "history" / "mover"
PAIRS = HIDDEN // 2
LENGTHS = np.array([len(room["route"]) for room in DATA["rooms"]])


@njit
def run(net, slider, start_boxes, legs, begin, limit):
    """One attempt. Returns its grade, the legs done at the end, and the decisions it took.

    The grade is how far along the route it is, averaged over the whole attempt: being fast counts, losing ground costs."""
    sliders, boxes = np.zeros((1, 8)), start_boxes.copy()
    sliders[0] = slider
    s = sliders[0]
    falling = np.zeros(len(boxes) - FIXED)
    held = -1
    before = np.zeros(3)
    for n in range(begin):  # the legs before this one are done
        block = int(legs[n, 4])
        end_of(legs[n], boxes, before)
        if legs[n, 3] == TAKE:
            held = block
        elif legs[n, 3] == PUT:
            held = -1
            o = boxes[FIXED + block]
            for k in range(3):
                size = 0.8
                o[k] = legs[n, k] - (size / 2 if k != 1 else 0.0)
                o[k + 3] = o[k] + size
            before[0] += -1.0 if before[0] > 0 else 1.0  # beside the block, not inside
        s[0], s[1], s[2] = before[0], before[1], before[2]
    if held >= 0:
        s[7], falling[held] = FIXED + held, -1.0
        carry(s, boxes, FIXED + held)
    seen, hidden, out, action = np.zeros(SEEN), np.zeros(HIDDEN), np.zeros(OUTPUTS), np.zeros((1, 4))
    goal, after = np.zeros(5), np.zeros(2)
    at, total, length = begin, 0.0, 1.0
    last = -1
    for step in range(limit):
        way = observe(s, boxes, falling, legs, at, goal, after, seen)
        far = np.sqrt((goal[0] - s[0]) ** 2 + (goal[1] - s[1]) ** 2 + (goal[2] - s[2]) ** 2)
        if at != last:
            last, length = at, max(far, 1.0)
        lost = dropped(s, legs, at)
        if lost < 0:
            total += at + 0.8 * max(0.0, 1 - far / length)
        elif legs[at, 3] == PUT:
            # Letting go near the right place is worth a little more than holding on for ever: without this, it never lets go.
            gap = np.sqrt((goal[0] - legs[at, 0]) ** 2 + (goal[1] - legs[at, 1]) ** 2 + (goal[2] - legs[at, 2]) ** 2)
            total += at + 0.8 * max(0.0, 1 - gap / length) + 0.3
        else:
            total += at + 0.8 * max(0.0, 1 - far / length) - 0.5
        think(net, seen, hidden, out)
        at = play(out, way, sliders, boxes, falling, legs, at, goal, action)
        if at == len(legs):
            return (total + (at + 1) * (limit - step - 1)) / limit, at, step + 1
    return total / limit, at, limit


@njit(parallel=True)
def trials(nets, sliders, boxes, legs, begins, limit):
    many = len(begins)
    grades, ends, steps = np.zeros((len(nets), many)), np.zeros((len(nets), many)), np.zeros((len(nets), many))
    for i in prange(len(nets) * many):
        n, r = i // many, i % many
        grades[n, r], ends[n, r], steps[n, r] = run(nets[n], sliders[r], boxes[r], legs[r], begins[r], limit)
    return grades, ends, steps


def draw(rooms, rng, middle=0.5, amount=1.0):
    """These rooms, stretched at random. middle: share of the attempts that begin on any leg."""
    sliders, boxes, legs, begins = List(), List(), List(), []
    for n in rooms:
        room = DATA["rooms"][n]
        x, y, z = rng.uniform([0.85, 0.8, 0.85], [1.2, 1.04, 1.2]) ** amount
        slider, box, leg = build(room, stretch=(x * (rng.choice([-1, 1]) if amount else 1), y, z))
        slider[[0, 2]] += amount * rng.uniform(-0.4, 0.4, 2)
        sliders.append(slider), boxes.append(box), legs.append(leg)
        begins.append(rng.integers(len(leg)) if rng.random() < middle else 0)
    return sliders, boxes, legs, np.array(begins)


def whole(genomes):
    """As in train_parkour.py, with the loose blocks and the button to hold them."""
    genomes = np.atleast_2d(genomes)
    first = genomes[:, :(SEEN + 1) * PAIRS].reshape(-1, SEEN + 1, PAIRS).transpose(0, 2, 1)
    second = genomes[:, (SEEN + 1) * PAIRS:].reshape(-1, PAIRS + 1, OUTPUTS).transpose(0, 2, 1).copy()
    second[:, 1, -1] = 0  # no favorite side
    other = first[:, :, np.r_[MIRROR, SEEN]] * np.r_[SIGNS, 1]
    turned = second[:, :, :-1] * np.array([1, -1, 1, 1])[:, None]
    end = np.concatenate([second[:, :, :-1], turned, second[:, :, -1:]], 2)
    return np.concatenate([part.reshape(len(genomes), -1) for part in (first, other, end)], 1)


def genome_of(net):
    """The other way around: what to evolve, from a whole network."""
    first = net[:(SEEN + 1) * PAIRS].reshape(PAIRS, SEEN + 1)
    end = net[(SEEN + 1) * HIDDEN:].reshape(OUTPUTS, HIDDEN + 1)
    return np.concatenate([first.T.ravel(), end[:, np.r_[:PAIRS, HIDDEN]].T.ravel()])


def measure(net, attempts=50):
    """For each room, stretched, always the same: share finished in time, average leg reached, seconds. Then the true rooms."""
    rooms = np.repeat(np.arange(len(NAMES)), attempts)
    _, ends, steps = trials(net[None], *draw(rooms, np.random.default_rng(5), middle=0), LIMIT)
    ends, steps = ends.reshape(-1, attempts), steps.reshape(-1, attempts) / DECISIONS_PER_SECOND
    full = LENGTHS[:, None]
    _, real, _ = trials(net[None], *draw(range(len(NAMES)), np.random.default_rng(0), middle=0, amount=0), LIMIT)
    return (ends == full).mean(1), ends.mean(1), steps.mean(1), real[0] == full[:, 0]


def train(origin, seed=0, generations=1800, basics=600, pairs=64, log=20):
    """Basics first, with large steps, two attempts per room and the rank in each room, so that all rooms count the same.
    Then smaller steps, more attempts and the average grade: the rank rewards risks that pay only sometimes."""
    rng = np.random.default_rng(seed)
    evolution = EvolutionStrategy(half, pairs, 0.1, 0.04, weight_decay=0.002, seed=seed)
    evolution.center.data = genome_of(np.load(origin))
    evolution._draw()
    KEPT.mkdir(parents=True, exist_ok=True)
    begun = time.time()
    for generation in range(generations + 1):
        if generation == basics:
            evolution.spread, evolution.optimizer.lr = 0.06, 0.015
        if generation % log == 0:
            net = whole(evolution.center.data)[0]
            won, legs, seconds, real = measure(net)
            print(f"{seed} {generation:5} | won {won.mean():.2f}: " + " ".join(f"{name} {w:.2f}" for name, w in zip(NAMES, won))
                  + f" | {seconds.mean():.1f} s | true rooms {real.sum()} | {time.time() - begun:.0f}s", flush=True)
            np.savez(KEPT / f"mover-{seed}-{generation:05}.npz", weights=net, won=won, legs=legs, seconds=seconds, real=real)
        rooms = np.repeat(np.arange(len(NAMES)), 2 if generation < basics else 5)
        grades = trials(whole(evolution.genomes), *draw(rooms, rng), LIMIT)[0]
        if generation < basics:
            evolution.step(grades.argsort(0).argsort(0).mean(1))
        else:
            evolution.step((grades / LENGTHS[rooms]).mean(1))


def record(net, stretches=((1, 1, 1), (-1.1, 0.9, 0.9))):
    """Attempts in every room, for tests/mover.test.js: it replays them, and must find the same numbers."""
    games = []
    for n, room in enumerate(DATA["rooms"]):
        for stretch in stretches:
            slider, boxes, legs = build(room, stretch=stretch)
            sliders, falling = slider[None].copy(), np.zeros(len(boxes) - FIXED)
            goal, after, action = np.zeros(5), np.zeros(2), np.zeros((1, 4))
            seen, hidden, out = np.zeros(SEEN), np.zeros(HIDDEN), np.zeros(OUTPUTS)
            at, outs, views, ats = 0, [], [], []
            while at < len(legs) and len(outs) < LIMIT:
                way = observe(sliders[0], boxes, falling, legs, at, goal, after, seen)
                if len(outs) % 10 == 0:
                    views.append(seen.tolist())
                think(net, seen, hidden, out)
                out = np.round(out, 2)
                outs.append(out.tolist())
                at = play(out, way, sliders, boxes, falling, legs, at, goal, action)
                ats.append(at)
            games.append({"room": n, "stretch": stretch, "outs": outs, "views": views, "ats": ats, "slider": sliders[0].tolist(), "boxes": boxes[FIXED:].tolist()})
    return games


def publish(stages, seed):
    """Writes for the website the rooms, the networks of these generations, the curve, and the games of the test."""
    site = Path(__file__).resolve().parent.parent / "site"
    timeline = []
    for generation in stages:
        net = np.round(np.load(KEPT / f"mover-{seed}-{generation:05}.npz")["weights"], 3)
        won, _, _, real = measure(net, attempts=200)
        print(generation, dict(zip(NAMES, won.round(2))), "true rooms", real.sum())
        timeline.append({"generations": generation, "won": [round(100 * share) for share in won], "real": real.astype(int).tolist(), "model": export(net)})
    files = [np.load(file) for file in sorted(KEPT.glob(f"mover-{seed}-*.npz")) if int(file.stem[-5:]) <= stages[-1]]
    history = [{"generation": 20 * n, "won": [round(100 * float(share)) for share in file["won"]]} for n, file in enumerate(files)]
    for path, content in (
        ("src/data/mover-rooms.json", DATA), ("src/data/timelines/mover.json", timeline),
        ("src/data/history/mover.json", history), ("tests/mover-games.json", record(net)),
    ):  # fmt: skip
        (site / path).write_text(json.dumps(content), encoding="utf-8")


if __name__ == "__main__":
    train(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 0)
