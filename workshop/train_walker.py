"""Teaches every kind of walker to walk, by evolution, and writes its networks for the website.

    python train_walker.py endless                    # to walk without ever falling: all of them, on every core
    python train_walker.py 100m                       # to be the first at 100 meters
    python train_walker.py 100m person-human-2        # only this one, in a few minutes
    python train_walker.py 100m 5 person-human-2      # trained 5 times from different random numbers, to keep the best
    python train_walker.py faster endless             # goes on from those networks, to walk faster: also with 100m
    python train_walker.py careful endless ball-human-4   # the same, for a shape that falls when it goes fast
    python train_walker.py 500m                       # no training: measures those of the 100 meters over 500

There is no gradient here, unlike train.py. At each generation, slightly different copies of the network all try to walk,
and the weights move toward the copies that did best: this is EvolutionStrategy, in NeuroTrain. The walks themselves are
compiled by Numba, because there are tens of thousands of them per walker.
"""

import json
import multiprocessing
import os
import sys
import time
from pathlib import Path

import numpy as np
from numba import njit  # no cache here: it would not notice a change in games/walker.py

from brain import Linear, NeuralNetwork, Tensor  # finds NeuroTrain, so it comes before the next ones
from Core.activation import tanh
from Evolution import EvolutionStrategy
from Export.model_io import model_to_dict
from games.walker import GOAL, RACE_LIMIT, STEPS_PER_SECOND, Walker, build, calm, inputs, shapes, start, turn
from games.walkers import advance, aim, look

SITE = Path(__file__).resolve().parent.parent / "site"
HISTORY = Path(__file__).resolve().parent / "history" / "walker"
NETWORKS = SITE / "src" / "data" / "timelines" / "walker"
LONGER = SITE / "src" / "data" / "walker" / "500m.json"
HIDDEN = 16
STAGES = [0, 25, 75, 150, 400]  # generations kept for the website
FASTER = 1000  # generations at the end of the second training, one more stage for the website
PAIRS = 64  # copies per generation, each with its opposite
SPREAD = 0.08  # how different the copies are
RATE = 0.04
SPEED = 1.2  # meters per second, a brisk walk: in the first endless training, going faster is worth less
CAREFUL = 4.0  # what a moment on its feet earns, for the shapes that fall when they go fast
ATTEMPTS = 20  # to measure a network
FAR = 10_000  # meters: a walker that gets there every time is taken for endless
LONG = 500  # meters of the long race, run by the networks trained over 100
LANES = 32  # walkers that move together on one core
ENDLESS = 180 * STEPS_PER_SECOND  # an endless walk is measured over three minutes


@njit(error_model="numpy")
def think(nets, seen, hidden, action, wide):
    """Two tanh layers. Each column of nets holds, for each neuron, its weights then its bias."""
    at = 0
    for values, out in ((seen, hidden), (hidden, action)):
        size = len(values)
        for j in range(len(out)):
            for w in range(wide):
                out[j, w] = nets[at + size, w]
            for i in range(size):
                for w in range(wide):
                    out[j, w] += nets[at + i, w] * values[i, w]
            for w in range(wide):
                out[j, w] = np.tanh(out[j, w])
            at += size + 1


@njit(error_model="numpy")
def walk(nets, x0, y0, inverse, rods, lengths, leg, count, draws, limit, race, goal=GOAL, fast=0.0):
    """One attempt per row of nets, from the start given by the same row of draws. Returns their rewards, the distances
    covered and their numbers of steps.

    LANES walkers move together, one per column. Each one that ends leaves its column to the next attempt.
    """
    attempts, points, size = len(nets), len(x0), nets.shape[1]
    first = points - 3 * count
    rewards, distances, taken = np.zeros(attempts), np.zeros(attempts), np.zeros(attempts, np.int64)
    grid = (points, LANES)
    x, y, vx, vy, ox, oy = np.zeros(grid), np.zeros(grid), np.zeros(grid), np.zeros(grid), np.zeros(grid), np.zeros(grid)
    down, before = np.zeros(grid), np.zeros(grid)
    beat, seen, hidden = np.zeros((2, LANES)), np.zeros((7 + 3 * count, LANES)), np.zeros((HIDDEN, LANES))
    action, last, goals = np.zeros((2 * count, LANES)), np.zeros((2 * count, LANES)), np.zeros((4 * count, LANES))
    weights, fallen, reached = np.zeros((size, LANES)), np.zeros(LANES), np.zeros(LANES)
    rows, who = np.zeros((12, LANES)), np.zeros(LANES, np.int64)
    busy = upcoming = 0
    while True:
        while busy < LANES and upcoming < attempts:
            sx, sy = x0.copy(), y0.copy()
            start(sx, sy, leg, count, draws[upcoming])
            x[:, busy], y[:, busy] = sx, sy
            vx[:, busy], vy[:, busy], down[:, busy], last[:, busy] = 0, 0, 0, 0
            beat[0, busy], beat[1, busy] = 1.0, 0.0
            weights[:, busy] = nets[upcoming]
            fallen[busy] = 0
            who[busy] = upcoming
            busy += 1
            upcoming += 1
        if not busy:
            return rewards / limit, distances, taken
        wide = min(LANES, (busy + 7) // 8 * 8)  # whole groups go faster
        look(x, y, vx, vy, down, lengths, leg, count, beat, seen, wide)
        think(weights, seen, hidden, action, wide)
        before[:] = x
        aim(leg, count, action, wide, goals)
        advance(x, y, vx, vy, ox, oy, down, fallen, reached, inverse, rods, lengths, leg, count, goals, rows, wide)
        for w in range(busy - 1, -1, -1):
            one = who[w]
            taken[one] += 1
            if not fallen[w]:
                turn(beat[:, w])
                speed = ((x[0, w] + x[1, w]) - (before[0, w] + before[1, w])) / 2 * STEPS_PER_SECOND
                tilt = (y[1, w] - y[0, w]) / lengths[0]
                jerk = 0.0
                for j in range(2 * count):
                    jerk += (action[j, w] - last[j, w]) ** 2
                    last[j, w] = action[j, w]
                if race:
                    gain = 0.3 + speed / 3 - 0.5 * tilt * tilt - 0.03 * jerk / count
                else:
                    # Feet that slide, and moments with every foot in the air, look wrong.
                    slide, held = 0.0, 0.0
                    for i in range(first, points):
                        if down[i, w]:
                            held = 1.0
                            slide += abs(x[i, w] - before[i, w]) * STEPS_PER_SECOND
                    pace = fast + speed / 3 if fast else 1.5 - abs(speed - SPEED) / SPEED
                    gain = pace - tilt * tilt - 0.15 * jerk / count
                    gain -= 0.1 * slide / count + 0.3 * (1 - held)
                rewards[one] += max(0.0, gain)  # never negative: falling at once would become a way out
                if taken[one] < limit and not (race and x[0, w] + x[1, w] >= 2 * goal):
                    continue
            distances[one] = reached[w] / 2
            busy -= 1
            for state in (x, y, vx, vy, down, beat, last, weights):
                state[:, w] = state[:, busy]
            fallen[w], who[w] = fallen[busy], who[busy]


def trials(nets, shape, count, draws, limit, race, fast=0.0):
    """Reward of each network, on the same start. fast is what a moment on its feet earns in the second training, 0 in the first one. In the second one, a race goes on
    after the goal: stopping there gave less to those who arrived early, so many walkers slowed down."""
    goal = np.inf if fast else GOAL
    return walk(nets, *shape, count, np.tile(draws, (len(nets), 1)), limit, race, goal, fast)[0]


def half(count):
    """What evolves: the first of each pair of hidden neurons, and the outputs of the first leg of each hip."""
    return NeuralNetwork([Linear(inputs(count), HIDDEN // 2), Linear(HIDDEN, count)])


def mirror(count):
    """Where each weight of the whole network comes from in the half that evolves, and its sign.

    Without this, walkers learn to limp. Hidden neurons go in pairs: the second one sees the left leg where the first sees
    the right one, half a beat later, and acts on the other leg. So both legs of a hip make the same moves, in turn.
    """
    size, pairs = inputs(count), HIDDEN // 2
    seen = np.arange(size + 1)  # the last one is the bias
    seen[7:-1] = (seen[7:-1].reshape(-1, 2, 3)[:, ::-1]).ravel()
    signs = np.ones(size + 1)
    signs[5:7] = -1  # half a beat later is the opposite side of the round
    # NeuroTrain goes through the weights input by input, then the biases. Here, one row per neuron.
    first = np.arange((size + 1) * pairs).reshape(size + 1, pairs).T
    second = first.size + np.arange((HIDDEN + 1) * count).reshape(HIDDEN + 1, count).T.reshape(-1, 2, HIDDEN + 1)
    other = np.r_[pairs:HIDDEN, 0:pairs, HIDDEN]
    index = np.r_[first.ravel(), first[:, seen].ravel(), np.stack([second, second[:, :, other]], 1).ravel()]
    return index, np.r_[np.ones(first.size), np.tile(signs, pairs), np.ones(2 * second.size)]


def measure(net, shape, count, race, goal=GOAL):
    """Over attempts that are always the same: the average distance, in three minutes at most, or for a race the average
    distance, the goal at most, and the average time of the arrivals. No time if it often falls."""
    draws = calm(np.random.default_rng(1).random((ATTEMPTS, 2 * count)))
    nets = np.tile(net, (ATTEMPTS, 1))
    tries = list(zip(*walk(nets, *shape, count, draws, RACE_LIMIT * goal // GOAL if race else ENDLESS, race, goal)[1:]))
    if not race:
        return {"distance": round(float(np.mean([d for d, _ in tries])), 1)}
    arrivals = [steps / STEPS_PER_SECOND for d, steps in tries if d >= goal]
    return {"distance": round(float(np.mean([min(d, goal) for d, _ in tries])), 1),
            "time": round(float(np.mean(arrivals)), 1) if len(arrivals) >= 0.9 * ATTEMPTS else None}


def endure(tries, shape, count):
    """Finds the fastest network that covers 10,000 meters at every attempt, from the fastest one to the slowest, and
    writes its average speed in its snapshot. tries holds each snapshot with its network."""
    draws = calm(np.random.default_rng(2).random((5, 2 * count)))
    for snapshot, net in sorted(tries, key=lambda t: -t[0]["distance"]):
        if snapshot["distance"] < 0.5 * ENDLESS / STEPS_PER_SECOND:
            return  # slower than half a meter per second
        _, reached, steps = walk(np.tile(net, (5, 1)), *shape, count, draws, 4 * FAR * STEPS_PER_SECOND, True, FAR)
        if min(reached) >= FAR:
            snapshot["speed"] = round(FAR * STEPS_PER_SECOND / float(np.mean(steps)), 2)
            return


def export(net, count):
    """The whole network, for the website."""
    model, at = NeuralNetwork(), 0
    for size, out in ((inputs(count), HIDDEN), (HIDDEN, 2 * count)):
        block = net[at:at + (size + 1) * out].reshape(out, size + 1)
        at += block.size
        layer = Linear(size, out)
        layer.weight, layer.bias = Tensor(block[:, :-1].T), Tensor(block[:, -1])
        model.add(layer).add(tanh)
    return model_to_dict(model)


def train(name, race, stages=STAGES, seed=0):
    """Returns the networks for the website, and the history: the mean reward of every generation, and the average
    distance every 25."""
    body, legs, count = name.split("-")
    count = int(count)
    shape = build(body, legs, count)
    rng = np.random.default_rng(seed)
    index, signs = mirror(count)
    evolution = EvolutionStrategy(lambda: half(count), PAIRS, SPREAD, RATE, weight_decay=0.005, seed=seed)
    saved, tries = [], []
    history = {"reward": [], "distance": []}
    begun = time.time()
    for generation in range(stages[-1] + 1):
        if generation in stages or generation % 25 == 0:
            kept = np.round(evolution.center.data, 3)[index] * signs
            result = measure(kept, shape, count, race)
            history["distance"].append([generation, result["distance"]])
            if generation in stages:
                saved.append({"generations": generation, **result, "model": export(kept, count)})
                tries.append((saved[-1], kept))
                print(f"{name:16} {generation:5} generations: {result}, {time.time() - begun:.0f} s", flush=True)
        # Longer attempts once it can stand: early ones fall at once anyway.
        limit = 150 if generation < 100 else 300 if generation < 250 or not race else 600
        rewards = trials(evolution.genomes[:, index] * signs, shape, count, rng.random(2 * count), limit, race)
        history["reward"].append(round(float(rewards.mean()), 3))
        evolution.optimizer.lr = RATE * (1 - 0.8 * generation / stages[-1])
        evolution.step(rewards)
    if not race:
        endure(tries, shape, count)
    return saved, history


def path(race, name):
    return NETWORKS / ("100m" if race else "") / f"{name}.json"


def load(snapshot):
    """The opposite of export(): one row per neuron, its weights then its bias."""
    layers = [layer for layer in snapshot["model"]["layers"] if "weight" in layer]
    return np.concatenate([np.vstack([layer["weight"], layer["bias"]]).T.ravel() for layer in layers])


def faster(name, race, seed=0, upright=1.0):
    """A second training that starts from the last network of the first one, with a reward that always grows with the
    speed. Returns the networks of the first one with the new one, and the history of the second training. The more
    upright counts, the more it costs to fall, compared with the speed."""
    body, legs, count = name.split("-")
    count = int(count)
    shape = build(body, legs, count)
    rng = np.random.default_rng(seed)
    index, signs = mirror(count)
    evolution = EvolutionStrategy(lambda: half(count), PAIRS, SPREAD, RATE, weight_decay=0.005, seed=seed)
    saved = [s for s in json.loads(path(race, name).read_text(encoding="utf-8")) if s["generations"] <= STAGES[-1]]
    evolution.center.data[index] = load(saved[-1]) * signs
    evolution._draw()
    history = {"reward": [], "distance": []}
    begun = time.time()
    for generation in range(STAGES[-1], FASTER + 1):
        if generation % 25 == 0:
            kept = np.round(evolution.center.data, 3)[index] * signs
            result = measure(kept, shape, count, race)
            history["distance"].append([generation, result["distance"]])
        # These shapes fall about once a minute: attempts of 20 seconds rarely show it.
        limit = 1800 if upright > 1 and generation >= (STAGES[-1] + FASTER) // 2 else 600
        rewards = trials(evolution.genomes[:, index] * signs, shape, count, rng.random(2 * count), limit, race, upright)
        history["reward"].append(round(float(rewards.mean()), 3))
        evolution.optimizer.lr = RATE * (1 - 0.8 * (generation - STAGES[-1]) / (FASTER - STAGES[-1]))
        evolution.step(rewards)
    saved.append({"generations": FASTER, **result, "model": export(kept, count)})
    if not race:
        endure([(saved[-1], kept)], shape, count)
    print(f"{name:16} {FASTER:5} generations: {result}, {saved[-1].get('speed')} m/s, {time.time() - begun:.0f} s", flush=True)
    return saved, history


def farther(name):
    """The networks of the 100 meters over 500 meters: the measures of each stage."""
    body, legs, count = name.split("-")
    results = []
    for snapshot in json.loads(path(True, name).read_text(encoding="utf-8")):
        results.append(measure(load(snapshot), build(body, legs, int(count)), int(count), True, LONG))
    return name, results


def score(timeline):
    """To compare trainings of one shape: the speed in m/s of its best walker, 0 if none arrives."""
    return max([stage.get("speed", 0) for stage in timeline] + [GOAL / stage["time"] for stage in timeline if stage.get("time")])


def make(job):
    mode, name, seed, second = job
    if second:
        return name, *faster(name, mode == "100m", seed, CAREFUL if second == "careful" else 1.0)
    return name, *train(name, mode == "100m", seed=seed)


def write(mode, name, timeline, history, second):
    for folder, content in ((NETWORKS, timeline), (HISTORY / "faster" if second else HISTORY, history)):
        folder = folder / ("100m" if mode == "100m" else "")
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{name}.json").write_text(json.dumps(content), encoding="utf-8")


def record(name, seed):
    """Two seconds of a walk, replayed by the tests of the website: the two versions of the rules must agree exactly."""
    body, legs, count = name.split("-")
    rng = np.random.default_rng(seed)
    draws = rng.random(2 * int(count)).round(4).tolist()
    walker = Walker(body, legs, int(count), iter(draws).__next__)
    actions, seen = [], []
    while not walker.done and walker.steps < 60:
        # Slow swings with some noise, beyond the limits of the joints at times.
        swing = np.sin(walker.steps / 5 + np.arange(2 * int(count)) * 2) * 0.8
        actions.append((swing + rng.normal(0, 0.2, 2 * int(count))).round(3).tolist())
        walker.step(actions[-1])
        seen.append(walker.observe())
    return {"walker": {"body": body, "legs": legs, "count": int(count)}, "draws": draws, "actions": actions,
            "seen": seen[::10] + seen[-1:], "distance": walker.distance, "fallen": walker.fallen}


if __name__ == "__main__":
    every = shapes()
    mode, *names = sys.argv[1:] or [""]
    second = mode if mode in ("faster", "careful") else None
    if second:
        mode, *names = names or [""]
    seeds = range(int(names.pop(0))) if names and names[0].isdigit() else range(1)
    names = names or every
    if mode not in ("endless", "100m", "500m") or (second and mode == "500m") or not seeds or set(names) - set(every):
        sys.exit(f"python train_walker.py [faster|careful] endless|100m|500m [trainings] [shape ...], with these shapes: {', '.join(every)}")
    jobs = [(mode, name, seed, second) for seed in seeds for name in names] if mode != "500m" else []
    best = {}
    with multiprocessing.Pool() as pool:
        for name, timeline, history in pool.imap_unordered(make, jobs):
            # A second training only competes with others like it: the networks of the first one stay as they are.
            result = score(timeline[-1:] if second else timeline), timeline[-1]["distance"]
            if result > best.get(name, (-1, 0)):
                best[name] = result
                write(mode, name, timeline, history, second)
        if mode != "endless":
            LONGER.parent.mkdir(exist_ok=True)
            LONGER.write_text(json.dumps(dict(pool.map(farther, every))), encoding="utf-8")
    games = [record(name, seed) for seed, name in enumerate(every)]
    (SITE / "tests" / "walker-games.json").write_text(json.dumps(games), encoding="utf-8")
