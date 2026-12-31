"""What the runner of Bullseye is, a GRU with a memory, and how its runs are counted. train_bullseye_copy.py teaches it.

It is also my first try, by evolution: 192 copies, each a little different, run the same courses, and the network moves toward
those with the best time, penalties included. They learn to run and to jump, never to shoot.

    python3 train_bullseye.py <seed> <generations> [start.npz] [mistakes.npy]
"""

import sys
import time

import numpy as np
from numba import njit, prange

from brain import Linear, NeuralNetwork, ROOT
from Evolution.strategy import EvolutionStrategy
from games.bullseye import BEGUN, DONE, FALLS, MISSED, OFF, OVER, S, SPEED, STEP, STEPS, penalties
from games.bullseye_senses import ACTIONS, HOLD, HOPS, MIRROR, OUT_SIGNS, SEEN, SIGNS, WAYS, act, feel, truth_targets
from train_bullseye_eye import ground, pool
from train_highway import GATES, think

HISTORY = ROOT / "history" / "bullseye"
MEMORY = 32
NONE = np.zeros((1, SEEN))


@njit
def truth(player, marks, boxes, targets, seen):
    seen[:] = 0
    first = (WAYS - HOPS) // 2
    for n in range(WAYS):
        way, hop = ground(player, boxes, (n + 0.5) / WAYS * 2 - 1)
        seen[n] = way
        if first <= n < first + HOPS:
            seen[WAYS + n - first] = hop
    truth_targets(player, marks, boxes, targets, seen)
    feel(player, seen)


@njit
def result(player, marks, long, limit):
    """Seconds, penalties included: time, red ones missed, green ones hit, seconds lost off the middle, share of the course, falls.
    What is left of a course that is not finished counts as very slow, and its red targets as missed."""
    missed, wrong, wide = penalties(marks)
    left = 0.0
    if not player[DONE]:
        missed += ((marks[:, 0] == 1) & (marks[:, OFF] < 0) & (marks[:, OVER] == 0)).sum()
        left = (long - player[S]) / SPEED * 3
    spent = player[STEPS] * STEP + left
    return np.array([spent + MISSED * (missed + wrong) + wide, spent, missed, wrong, wide, player[S] / long if not player[DONE] else 1.0, player[FALLS]])


@njit
def run(gates, out, boxes, legs, targets, marks, long, limit, noise, seed, guide, mistakes):
    np.random.seed(seed)
    player = np.zeros(18)
    player[2], player[S], player[12], player[BEGUN] = -1, 1, 1, 1
    seen, memory, action = np.zeros(SEEN), np.zeros(gates.shape[2]), np.zeros(ACTIONS)
    start, aimed = np.random.randint(len(mistakes)), 0.0
    for step in range(limit):
        truth(player, marks, boxes, targets, seen)
        red = WAYS + HOPS
        if seen[red]:
            aimed += max(0.0, 1 - 2 * np.sqrt(seen[red + 1] ** 2 + seen[red + 2] ** 2))
        if len(mistakes) > 1:
            seen += mistakes[(start + step) % len(mistakes)]
        elif noise:
            for n in range(SEEN - 5):
                seen[n] += noise * np.random.normal()
        think(gates, out, seen, memory, action)
        act(player, marks, boxes, legs, targets, long, action)
        if player[DONE]:
            break
    outcome = result(player, marks, long, limit)
    outcome[0] -= guide * aimed  # seconds given back for looking at the red targets, less than the time it takes
    return outcome


@njit(parallel=True)
def trials(gates, outs, picks, draws, courses, limit, noise, big=1.0, guide=0.0, mistakes=NONE):
    boxes, legs, targets, counts, longs, marks = courses
    many = len(picks)
    results = np.zeros((len(gates), many, 7))
    for i in prange(len(gates) * many):
        n, m = i // many, i % many
        k = picks[m]
        b, l, t = counts[k, 0], counts[k, 1], counts[k, 2]
        larger = targets[k, :t].copy()
        larger[:, 5] *= big
        results[n, m] = run(gates[n], outs[n], boxes[k, :b], legs[k, :l], larger, marks[k, draws[m], :t].copy(), longs[k], limit, noise, i, guide, mistakes)
    return results


def half(memory=MEMORY):
    """What evolves: the first half of the memory, and what it does. The other half is its mirror image."""
    return NeuralNetwork([Linear(SEEN + memory, memory // 2) for _ in range(GATES)] + [Linear(memory // 2, ACTIONS)])


def whole(genomes, memory=MEMORY):
    genomes = np.atleast_2d(genomes)
    many, pairs, wide = len(genomes), memory // 2, SEEN + memory
    size = (wide + 1) * pairs
    gates = np.zeros((many, GATES, memory, wide + 1))
    twin = np.r_[MIRROR, np.arange(pairs, memory) + SEEN, np.arange(pairs) + SEEN, wide]
    signs = np.r_[SIGNS, np.ones(memory + 1)]
    for g in range(GATES):
        first = genomes[:, g * size : (g + 1) * size].reshape(many, wide + 1, pairs).transpose(0, 2, 1)
        gates[:, g, :pairs] = first
        gates[:, g, pairs:] = first[:, :, twin] * signs
    last = genomes[:, GATES * size :].reshape(many, pairs + 1, ACTIONS).transpose(0, 2, 1)
    outs = np.concatenate([last[:, :, :-1], last[:, :, :-1] * OUT_SIGNS[:, None], last[:, :, -1:]], 2)
    outs[:, OUT_SIGNS < 0, -1] = 0  # no favorite side
    return np.ascontiguousarray(gates.transpose(0, 1, 3, 2)), outs


def train(seed=0, generations=600, pairs=96, spread=0.08, rate=0.03, many=8, log=20, start=None, mistakes=NONE, noise=0.02, easy=4.0):
    rng = np.random.default_rng(seed)
    courses, test = pool(5_000_000 * (seed + 1), 600), pool(800_000, 100)
    evolution = EvolutionStrategy(half, pairs, spread, rate, weight_decay=0.002, seed=seed)
    if start is not None:
        evolution.center.data[:] = start
        evolution._draw()
    HISTORY.mkdir(parents=True, exist_ok=True)
    begun = time.time()
    for generation in range(generations + 1):
        share = generation / generations
        if generation % log == 0:
            marks = trials(*whole(evolution.center.data), np.arange(100), np.zeros(100, int), test, 1200, noise, 1.0, 0.0, mistakes)[0]
            print(f"{seed} {generation:4}", *(f"{name} {value:.2f}" for name, value in zip(("total", "time", "missed", "wrong", "wide", "way", "falls"), marks.mean(0))),
                  f"finished {(marks[:, 5] == 1).mean():.2f} {time.time() - begun:.0f}s", flush=True)
            np.savez(HISTORY / f"runner-{seed}-{generation:04}.npz", genome=evolution.center.data)
        evolution.optimizer.lr = rate * (1 - 0.85 * share)
        limit = int(300 + 900 * min(1, 2 * share))  # short runs first: most networks get stuck early
        big = max(1.0, easy * (1 - share / 0.6) + share / 0.6)  # huge targets first: by chance, none would ever be hit
        score = -trials(*whole(evolution.genomes), rng.integers(0, 600, many), rng.integers(0, 3, many), courses, limit, noise, big, 0.045 * max(0.0, 1 - share / 0.7), mistakes)[:, :, 0]
        evolution.step(score.argsort(0).argsort(0).mean(1))


if __name__ == "__main__":
    more = {}
    if len(sys.argv) > 3:
        more["start"] = np.load(sys.argv[3])["genome"]
    if len(sys.argv) > 4:
        more["mistakes"] = np.load(sys.argv[4])
    train(int(sys.argv[1]), int(sys.argv[2]), **more)
