"""The driver of Highway: a GRU, a network with a memory, that evolves. 192 copies, each a little different, drive on the same
roads, and the network moves toward those that went the furthest. No camera here, it would be far too slow: truth() gives the
best a camera could tell, then highway_together.py records the mistakes of the CNN, and they are replayed.

    python3 train_highway.py <seed> <generations> [start.npz] [mistakes.npy]
"""

import sys
import time

import numpy as np
from numba import njit, prange

from brain import Linear, NeuralNetwork, ROOT
from Evolution.strategy import EvolutionStrategy
from games.highway import (
    ACTIONS, KM_PER_TILE, MIRROR, OUT_SIGNS, SEEN, SIGNS, STEPS_PER_SECOND, VEHICLES, advance, begin, beside, feel, truth,
)

HISTORY = ROOT / "history" / "highway"
MEMORY = 32
NONE = np.zeros((1, 8))
GATES = 3  # update, reset, new: in the order of the GRU of NeuroTrain


@njit(fastmath=True)
def think(gates, out, seen, memory, action):
    """One moment of the network: the memory changes, then the last layer reads it. Weights are kept [gate, from, to]."""
    size, inputs = len(memory), len(seen)
    sums = np.zeros((3, size))
    for g in range(3):
        total = sums[g]
        for j in range(size):
            total[j] = gates[g, inputs + size, j]
        for i in range(inputs + size):
            value = seen[i] if i < inputs else memory[i - inputs]
            if g == 2 and i >= inputs:
                value *= sums[1, i - inputs]
            for j in range(size):
                total[j] += gates[g, i, j] * value
        for j in range(size):
            total[j] = np.tanh(total[j]) if g == 2 else 1 / (1 + np.exp(-total[j]))
    for j in range(size):
        memory[j] += sums[0, j] * (sums[2, j] - memory[j])
    for k in range(len(action)):
        total_k = out[k, size]
        for j in range(size):
            total_k += out[k, j] * memory[j]
        action[k] = np.tanh(total_k)


@njit
def run(gates, out, seed, limit, noise, forget, first, mistakes):
    """One run, until a crash. Returns the tiles driven, the vehicles passed, the steps it lasted and the jumps."""
    np.random.seed(seed)
    car, traffic, road = np.zeros(8), np.zeros((VEHICLES, 8)), np.zeros(4)
    begin(car, traffic, road, seed + 1, first)
    seen, memory, action, blur = np.zeros(SEEN), np.zeros(gates.shape[2]), np.zeros(ACTIONS), np.zeros(8)
    jumps, start = 0, np.random.randint(len(mistakes))
    for step in range(limit):
        truth(car, traffic, seen)
        feel(car, seen)
        beside(car, traffic, seen)
        if len(mistakes) > 1:  # those the CNN really made, one after the other as they came (highway_together.py)
            for n in range(8):
                seen[n] = min(1.0, max(0.0, seen[n] + mistakes[(start + step) % len(mistakes), n]))
        else:  # until they are known: small ones that last a little, and a lane missed now and then
            for n in range(8):
                blur[n] = 0.7 * blur[n] + 0.7 * noise * np.random.normal()
                seen[n] = min(1.0, max(0.0, seen[n] + blur[n]))
            if np.random.random() < 3 * noise:
                seen[np.random.randint(4)] = 0
        if forget:
            memory[:] = 0
        think(gates, out, seen, memory, action)
        up = car[1]
        advance(car, traffic, road, action)
        jumps += up == 0 and car[1] > 0
        if road[3]:
            return car[2] - first, road[2], step + 1, jumps
    return car[2] - first, road[2], limit, jumps


@njit(parallel=True)
def trials(gates, outs, seeds, firsts, limit, noise, forget=False, mistakes=NONE):
    many = len(seeds)
    result = np.zeros((4, len(gates), many))
    for i in prange(len(gates) * many):
        n, c = i // many, i % many
        result[0, n, c], result[1, n, c], result[2, n, c], result[3, n, c] = run(gates[n], outs[n], seeds[c], limit, noise, forget, firsts[c], mistakes)
    return result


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


def train(seed=0, generations=400, pairs=96, spread=0.08, rate=0.03, many=8, log=20, memory=MEMORY, start=None, mistakes=NONE, noise=0.03, haste=2.0):
    """Each network gets the same roads as the others of its generation. The runs get longer as it learns: 30 seconds
    reward speed above all, 100 seconds leave no room for a mistake. haste: with 0, only the distance counts, and it drives as
    slowly as it is allowed to. Above, the distance counts more when the average speed is high."""
    rng = np.random.default_rng(seed)
    evolution = EvolutionStrategy(lambda: half(memory), pairs, spread, rate, weight_decay=0.002, seed=seed)
    if start is not None:
        evolution.center.data[:] = start
        evolution._draw()
    HISTORY.mkdir(parents=True, exist_ok=True)
    begun = time.time()
    for generation in range(generations + 1):
        share = generation / generations
        if generation % log == 0:
            net = whole(evolution.center.data, memory)
            show(f"{seed} {generation:4}", net, f"{time.time() - begun:.0f}s", noise=noise, mistakes=mistakes)
            np.savez(HISTORY / f"driver-{seed}-{generation:04}.npz", genome=evolution.center.data)
        evolution.optimizer.lr = rate * (1 - 0.85 * share)
        seeds = rng.integers(1, 2**31 - 2, many)
        tiles, _, steps, _ = trials(*whole(evolution.genomes, memory), seeds, rng.uniform(0, 3000, many), int(600 + 1400 * share), noise, False, mistakes)
        score = tiles * (tiles / steps) ** haste
        evolution.step(score.argsort(0).argsort(0).mean(1))


def show(name, net, end="", limit=6000, noise=0.05, mistakes=NONE):
    seeds = np.arange(1000, 1200)
    tiles, passed, steps, jumps = trials(*net, seeds, np.zeros(200), limit, noise, False, mistakes)[:, 0]
    amnesia = trials(*net, seeds, np.zeros(200), limit, noise, True, mistakes)[0, 0]
    kmh = tiles.sum() * KM_PER_TILE / (steps.sum() / STEPS_PER_SECOND / 3600)
    print(f"{name} km {tiles.mean() * KM_PER_TILE:5.2f} median {np.median(tiles) * KM_PER_TILE:5.2f} seconds {steps.mean() / 20:5.1f} km/h {kmh:4.0f} "
          f"passed {passed.mean():5.1f} jumps {jumps.mean():4.1f} | no memory {amnesia.mean() * KM_PER_TILE:5.2f} | {end}", flush=True)


if __name__ == "__main__":
    more = {}
    if len(sys.argv) > 3:
        more["start"] = np.load(sys.argv[3])["genome"]
    if len(sys.argv) > 4:
        more["mistakes"] = np.load(sys.argv[4])
    train(int(sys.argv[1]), int(sys.argv[2]), **more)
