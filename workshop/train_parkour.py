"""Teaches a sliding block to jump from platform to platform, by evolution, and writes its networks for the website.

    python train_parkour.py 0                      # one training, until it hardly gets better (generation 300 or so)
    python train_parkour.py 1                      # the same from other random numbers, to keep the best
    python train_parkour.py 22 block-0-00220       # goes on from a kept network, more carefully

There is no gradient here: at each generation, slightly different copies of the network all try the same courses, and the
weights move toward the copies that did best. This is EvolutionStrategy, in NeuroTrain. Courses start with small holes, and
get harder each time the block does well. The puzzles and the cat and mouse start from these weights: that is why the
network already sees loose blocks and has a button to hold them, always at 0 here.
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
from numba import njit, prange

from brain import Linear, NeuralNetwork, Tensor  # finds NeuroTrain, so it comes before the next ones
from Core.activation import tanh
from Evolution import EvolutionStrategy
from Export.model_io import model_to_dict
from games.blocks import DECISIONS_PER_SECOND, MIRROR, OUTPUTS, SEEN, SIGNS, advance, aim, look
from games.parkour import COURSES, blocks, lost, make, touched

HIDDEN = 32
KEPT = Path(__file__).resolve().parent / "history" / "parkour"  # everything along the way, to pick the stages from
DATA = Path(__file__).resolve().parent.parent / "site" / "src" / "data"
NETWORKS, HISTORY = DATA / "timelines" / "parkour.json", DATA / "history" / "parkour.json"
FALL = 6  # what a fall costs, on top of the platforms it will not reach
UNUSED = [4, 7, 8, 37, 38, 39, 40, 41]  # inputs that stay at 0 on these courses


@njit
def think(net, seen, hidden, out):
    at = 0
    for values, result in ((seen, hidden), (hidden, out)):
        for j in range(len(result)):
            total = net[at + len(values)]
            for i in range(len(values)):
                total += net[at + i] * values[i]
            result[j] = np.tanh(total)
            at += len(values) + 1


@njit
def run(net, course, boxes, begin, limit):
    """One attempt. Returns its reward, the checkpoints reached, the decisions it took, and if it fell."""
    sliders, falling = np.zeros((1, 8)), np.zeros(0)
    s = sliders[0]
    s[0], s[2], s[6], s[7] = begin[0], begin[1], 1.0, -1.0
    seen, hidden, out, actions = np.zeros(SEEN), np.zeros(HIDDEN), np.zeros(OUTPUTS), np.zeros((1, 4))
    goal, after = np.zeros(5), np.zeros(2)
    target, total, last = 1, 0.0, len(course) - 1
    for step in range(limit):
        goal[:3] = course[target, :3]
        after[0], after[1] = course[min(target + 1, last), 0], course[min(target + 1, last), 2]
        dx, dz = look(s, boxes, len(boxes), falling, goal, after, seen)
        think(net, seen, hidden, out)
        aim(out, dx, dz, actions[0])
        before = np.sqrt((goal[0] - s[0]) ** 2 + (goal[2] - s[2]) ** 2)
        advance(sliders, boxes, len(boxes), falling, actions)
        total += before - np.sqrt((goal[0] - s[0]) ** 2 + (goal[2] - s[2]) ** 2)
        if lost(s, course, target):
            return total - FALL, target - 1, step + 1, True
        if touched(s, course, target):
            target += 1
            total += 2
            if target > last:
                return total + (limit - step) * 0.2, last, step + 1, False
    return total, target - 1, limit, False


@njit(parallel=True)
def trials(nets, courses, boxes, begins, limit):
    many = len(courses)
    result = np.zeros((4, len(nets), many))
    for i in prange(len(nets) * many):
        n, c = i // many, i % many
        result[0, n, c], result[1, n, c], result[2, n, c], result[3, n, c] = run(nets[n], courses[c], boxes[c], begins[c], limit)
    return result


def draw(levels, rng):
    courses = np.stack([make(level, rng) for level in levels])
    return courses, np.stack([blocks(course) for course in courses]), rng.uniform(-0.8, 0.8, (len(levels), 2))


def half():
    """What evolves: the first half of the hidden neurons, and what they do. The other half is their mirror image."""
    return NeuralNetwork([Linear(SEEN, HIDDEN // 2), Linear(HIDDEN // 2, OUTPUTS)])


def whole(genomes):
    """The whole network of each genome. The second half of its neurons sees left as right, and pushes the other way."""
    pairs = HIDDEN // 2
    genomes = np.atleast_2d(genomes)
    first = genomes[:, :(SEEN + 1) * pairs].reshape(-1, SEEN + 1, pairs).transpose(0, 2, 1).copy()
    second = genomes[:, (SEEN + 1) * pairs:].reshape(-1, pairs + 1, OUTPUTS).transpose(0, 2, 1).copy()
    first[:, :, UNUSED] = 0
    second[:, 3] = 0  # nothing to hold
    second[:, 1, -1] = 0  # no favorite side
    other = first[:, :, np.r_[MIRROR, SEEN]] * np.r_[SIGNS, 1]
    turned = second[:, :, :-1] * np.array([1, -1, 1, 1])[:, None]
    end = np.concatenate([second[:, :, :-1], turned, second[:, :, -1:]], 2)
    return np.concatenate([first.reshape(len(genomes), -1), other.reshape(len(genomes), -1), end.reshape(len(genomes), -1)], 1)


def train(seed=0, generations=1500, pairs=64, spread=0.1, rate=0.04, many=8, limit=400, log=20, level=0.2, begin=None, first=0, ranks=True):
    """ranks: each course counts the same, whatever its reward. That is quick to learn from, but it pushes the block to take
    risks, since finishing a little faster is worth as much as not falling. So the end of the training uses the rewards."""
    rng = np.random.default_rng(seed)
    evolution = EvolutionStrategy(half, pairs, spread, rate, weight_decay=0.002, seed=seed)
    if begin is not None:
        evolution.center.data[:] = begin
        evolution._draw()
    KEPT.mkdir(parents=True, exist_ok=True)
    begun = time.time()
    for generation in range(first, generations + 1):
        if generation % log == 0:
            net = whole(evolution.center.data)
            _, reached, steps, fell = trials(net, *draw([level] * 64, np.random.default_rng(1)), limit)
            jumps, end, seconds = measure(net[0])
            print(f"{seed} {generation:5} level {level:.2f} reached {reached.mean():5.2f} fell {fell.mean():.2f} | hard courses: "
                  f"{jumps:5.2f} finished {end:.2f} in {seconds:5.2f} s | {time.time() - begun:.0f}s", flush=True)
            np.savez(KEPT / f"block-{seed}-{generation:05}.npz", weights=net[0], genome=evolution.center.data, level=level, jumps=jumps, finished=end, seconds=seconds)
            if reached.mean() > 11:
                level = min(1.0, level + 0.1)
        # Easy and hard courses together: it must not forget how to go fast on a flat floor.
        courses = draw(level * np.linspace(0, 1, many), rng)
        rewards = trials(whole(evolution.genomes), *courses, limit)[0]
        evolution.step(rewards.argsort(0).argsort(0).mean(1) if ranks else rewards.mean(1))


def measure(net, level=1.0, attempts=200):
    """On the hardest courses, always the same: average jumps out of 16, share finished, and seconds to finish."""
    _, reached, steps, _ = trials(net[None], *draw([level] * attempts, np.random.default_rng(3)), 800)
    end = reached[0] == 16
    return float(reached.mean()), float(end.mean()), float(steps[0][end].mean() / DECISIONS_PER_SECOND) if end.any() else 0.0


def genome(net):
    """What evolves, back from a whole network."""
    pairs = HIDDEN // 2
    first, second = net[:(SEEN + 1) * HIDDEN].reshape(HIDDEN, SEEN + 1), net[(SEEN + 1) * HIDDEN:].reshape(OUTPUTS, HIDDEN + 1)
    return np.r_[first[:pairs].T.ravel(), np.c_[second[:, :pairs], second[:, -1]].T.ravel()]


def export(net):
    model, at = NeuralNetwork(), 0
    for size, out in ((SEEN, HIDDEN), (HIDDEN, OUTPUTS)):
        block = net[at:at + (size + 1) * out].reshape(out, size + 1)
        at += block.size
        layer = Linear(size, out)
        layer.weight, layer.bias = Tensor(block[:, :-1].T), Tensor(block[:, -1])
        model.add(layer).add(tanh)
    return model_to_dict(model)


def publish(stages, line):
    """Writes the networks of the website, at these generations, and the curve. line: the trainings that led to the last
    network, each with its last generation, such as {0: 220, 22: 380}."""
    kept, begin = {}, -1
    for seed, end in line.items():
        for file in sorted(KEPT.glob(f"block-{seed}-*.npz")):
            generation = int(file.stem.split("-")[-1])
            if begin < generation <= end:
                kept[generation] = np.round(np.load(file)["weights"], 3)
        begin = end
    history = []
    for generation, net in kept.items():
        jumps, end, seconds = measure(net, attempts=1000)
        history.append({"generation": generation, "jumps": round(jumps, 2), "finished": round(100 * end, 1), "seconds": round(seconds, 2)})
        print(history[-1])
    rows = {row["generation"]: row for row in history}
    timeline = [{"generations": g, "finished": round(rows[g]["finished"]), "model": export(kept[g])} for g in stages]
    for path, content in ((NETWORKS, timeline), (HISTORY, history)):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(content), encoding="utf-8")


if __name__ == "__main__":
    seed = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    if len(sys.argv) > 2:
        begin = genome(np.load(KEPT / f"{sys.argv[2]}.npz")["weights"])
        train(seed, spread=0.08, rate=0.02, many=32, level=1.0, begin=begin, first=int(sys.argv[2][-5:]), ranks=False)
    else:
        train(seed)
