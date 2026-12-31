"""Teaches the bird to fly around the room of the Sandbox page, by evolution, from nothing.

    python train_aquarium.py [seed]

With EvolutionStrategy, in NeuroTrain. Each flight takes place in another room, with boxes at random, some of which move
like the other characters.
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
from games.aquarium import BIRD_INPUTS, BIRD_OUTPUTS, BIRD_STEP, SIDE, SPOT, bird_hits, bird_look, bird_step, touches

SITE = Path(__file__).resolve().parent.parent / "site"
HISTORY = Path(__file__).resolve().parent / "history" / "aquarium"
HIDDEN = 24
GENERATIONS = 300
PAIRS = 64
ROOMS = 8  # per generation, the same for every copy
SPREAD, RATE = 0.1, 0.05
MOVING = 3  # boxes of a room that move


@njit
def room():
    """Boxes at random: blocks on the ground, floating ones, then the ones that move with their speeds."""
    count = np.random.randint(2, 9)
    boxes, speeds = np.zeros((count + MOVING, 6)), np.zeros((MOVING, 2))
    for n in range(count + MOVING):
        moves = n >= count
        wide, deep = (0.6, 0.6) if moves else (np.random.uniform(0.5, 3), np.random.uniform(0.5, 3))
        x, z = np.random.uniform(0, SIDE - wide), np.random.uniform(0, SIDE - deep)
        low = 1.3 if not moves and np.random.random() < 0.35 else 0.0
        high = 0.6 if moves else 1.6 if low else (0.8, 1.6, 0.35)[np.random.randint(0, 3)]
        boxes[n] = np.array([x, low, z, x + wide, high, z + deep])
        if moves:
            speeds[n - count] = np.random.uniform(-1.5, 1.5), np.random.uniform(-1.5, 1.5)
    return boxes, speeds


@njit
def move(boxes, speeds, time):
    for n in range(MOVING):
        o = boxes[len(boxes) - MOVING + n]
        for axis, k in ((0, 0), (2, 1)):
            by = speeds[n, k] * time
            if o[axis] + by < 0 or o[axis + 3] + by > SIDE:
                speeds[n, k] *= -1
                by = -by
            o[axis] += by
            o[axis + 3] += by


@njit
def free(boxes, half, low, high):
    """A spot at random, at least a little away from every box."""
    for _ in range(1000):
        x, z = np.random.uniform(half, SIDE - half), np.random.uniform(half, SIDE - half)
        if not touches(boxes, x, z, half, low, high):
            return x, z
    return SIDE / 2, SIDE / 2


@njit
def think(net, seen, hidden, action):
    """Two tanh layers. For each neuron, its weights then its bias."""
    at = 0
    for values, out in ((seen, hidden), (hidden, action)):
        size = len(values)
        for j in range(len(out)):
            total = net[at + size]
            for i in range(size):
                total += net[at + i] * values[i]
            out[j] = np.tanh(total)
            at += size + 1


@njit
def fly(net, hiddens, seed, limit):
    """One flight. Returns its reward, the spots it reached, and 1 if it hit something."""
    np.random.seed(seed)
    boxes, speeds = room()
    seen, hidden, action = np.zeros(BIRD_INPUTS), np.zeros(hiddens), np.zeros(BIRD_OUTPUTS)
    y = np.random.uniform(1.8, 2.8)
    x, z = free(boxes, 0.5, y - 0.6, y + 0.6)
    turned = np.random.uniform(0, 6.28)
    b = np.array([x, y, z, 0.5, 0.0, np.cos(turned), np.sin(turned), 0.0])
    spot = np.zeros(3)
    reward, reached, new = 0.0, 0, True
    for _ in range(limit):
        if new:
            spot[1] = np.random.uniform(1.4, 3.0)
            spot[0], spot[2] = free(boxes, 0.6, spot[1] - 0.6, spot[1] + 0.6)
            new = False
        before = np.sqrt((spot[0] - b[0]) ** 2 + (spot[1] - b[1]) ** 2 + (spot[2] - b[2]) ** 2)
        bird_look(b, boxes, spot, seen)
        think(net, seen, hidden, action)
        bird_step(b, action)
        move(boxes, speeds, BIRD_STEP)
        if bird_hits(b, boxes):
            return reward - 3, reached, 1
        after = np.sqrt((spot[0] - b[0]) ** 2 + (spot[1] - b[1]) ** 2 + (spot[2] - b[2]) ** 2)
        reward += before - after + 0.02 - 0.01 * action[1] ** 2
        if after < SPOT:
            reward, reached, new = reward + 1, reached + 1, True
    return reward, reached, 0


@njit(parallel=True)
def fly_all(nets, hiddens, seeds, limit):
    results = np.zeros((len(nets), len(seeds), 3))
    for job in prange(len(nets) * len(seeds)):
        n, k = job // len(seeds), job % len(seeds)
        results[n, k, 0], results[n, k, 1], results[n, k, 2] = fly(nets[n], hiddens, seeds[k], limit)
    return results


def play(nets, seeds, seconds):
    return fly_all(nets, HIDDEN, seeds, round(seconds / BIRD_STEP))


def export(net):
    model, at = NeuralNetwork(), 0
    for entries, neurons in ((BIRD_INPUTS, HIDDEN), (HIDDEN, BIRD_OUTPUTS)):
        block = net[at:at + (entries + 1) * neurons].reshape(neurons, entries + 1)
        at += block.size
        layer = Linear(entries, neurons)
        layer.weight, layer.bias = Tensor(block[:, :-1].T), Tensor(block[:, -1])
        model.add(layer).add(tanh)
    return model_to_dict(model)


def measure(net, rooms=400):
    """Over rooms never used by the training: spots reached per minute, and flights of 30 s that end in a crash, in %."""
    results = play(net[None], np.arange(rooms) + 1_000_000, 30)[0]
    return {"spots": round(float(results[:, 1].mean() * 2), 2), "hits": round(float(results[:, 2].mean() * 100), 1)}


def train(seed=0):
    # NeuroTrain only needs the number of weights: here, one row per neuron.
    evolution = EvolutionStrategy(
        lambda: NeuralNetwork([Linear(BIRD_INPUTS, HIDDEN), Linear(HIDDEN, BIRD_OUTPUTS)]), PAIRS, SPREAD, RATE, seed=seed)
    rng = np.random.default_rng(seed)
    best, history, begun = (-1e9, None), [], time.time()
    for generation in range(GENERATIONS + 1):
        if generation % 25 == 0:
            result = measure(evolution.center.data)
            history.append({"generation": generation, **result})
            print(seed, history[-1], f"{time.time() - begun:.0f} s", flush=True)
            mark = result["spots"] - result["hits"] / 5
            if mark > best[0]:
                best = (mark, np.round(evolution.center.data, 3))
        seconds = 8 if generation < GENERATIONS / 5 else 20
        rewards = play(evolution.genomes, rng.integers(0, 1_000_000, ROOMS), seconds)[:, :, 0].mean(1)
        evolution.optimizer.lr = RATE * (1 - 0.8 * generation / GENERATIONS)
        evolution.step(rewards)
    return best[1], history


def record():
    """Short moves replayed by the tests of the website: the two versions of the rules must agree exactly."""
    rng = np.random.default_rng(3)
    boxes = np.array([[2, 0, 2, 4, 0.8, 5], [6, 1.3, 1, 8, 1.6, 4], [7, 0, 7, 7.6, 0.6, 7.6]], float)
    bird, spot = np.array([5.0, 2.0, 6.0, 0.5, 0.0, 1.0, 0.0, 0.0]), np.array([9.0, 2.5, 3.0])
    moves = []
    for _ in range(30):
        action = rng.uniform(-1, 1, 3).round(3)
        seen = np.zeros(BIRD_INPUTS)
        bird_look(bird, boxes, spot, seen)
        bird_step(bird, action)
        moves.append({"action": action.tolist(), "seen": seen.tolist(), "after": bird.tolist(), "hits": bool(bird_hits(bird, boxes))})
    return {"boxes": boxes.tolist(), "spot": spot.tolist(), "bird": moves}


if __name__ == "__main__":
    net, history = train(int(sys.argv[1]) if len(sys.argv) > 1 else 0)
    HISTORY.mkdir(parents=True, exist_ok=True)
    (HISTORY / "bird.json").write_text(json.dumps(history), encoding="utf-8")
    kept = SITE / "src" / "data" / "aquarium.json"  # the legs of the cube that walks there are in it too
    kept.write_text(json.dumps(json.loads(kept.read_text(encoding="utf-8")) | {"bird": export(net)}), encoding="utf-8")
    (SITE / "tests" / "aquarium-games.json").write_text(json.dumps(record()), encoding="utf-8")
