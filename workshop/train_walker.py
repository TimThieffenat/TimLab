"""Teaches every kind of walker to walk, by evolution, and writes its networks for the website.

    python train_walker.py endless                    # to walk without ever falling: all of them, on every core
    python train_walker.py 100m                       # to be the first at 100 metres
    python train_walker.py 100m person-human-2        # only this one, in a few minutes
    python train_walker.py 100m 5 person-human-2      # trained 5 times from different random numbers, to keep the best

There is no gradient here, unlike train.py: at each generation, slightly different copies of the network all try to walk,
and the weights move towards the copies that did best (evolution strategies, arXiv 1703.03864).
"""

import json
import multiprocessing
import os
import sys
import time
from pathlib import Path

import numpy as np
from numba import njit  # no cache here: it would not notice a change in games/walker.py

from games.walker import GOAL, RACE_LIMIT, STEPS_PER_SECOND, Walker, advance, build, calm, inputs, look, shapes, start, turn

SITE = Path(__file__).resolve().parent.parent / "site"
HISTORY = Path(__file__).resolve().parent / "history" / "walker"
NETWORKS = SITE / "src" / "data" / "timelines" / "walker"
HIDDEN = 16
STAGES = [0, 25, 75, 150, 400]  # generations kept for the website
PAIRS = 64  # copies per generation, each with its mirror image
SPREAD = 0.08  # how different the copies are
RATE = 0.04
SPEED = 1.2  # metres per second, a brisk walk: in the endless walk, going faster is worth less, so that it does not leap
ATTEMPTS = 20  # to measure a network
FAR = 10_000  # metres: a walker that gets there every time is taken for endless
ENDLESS = 180 * STEPS_PER_SECOND  # an endless walk is measured over three minutes


@njit
def think(net, seen, hidden, action):
    """Two tanh layers. net holds, for each neuron, its weights then its bias."""
    at = 0
    for values, out in ((seen, hidden), (hidden, action)):
        for j in range(len(out)):
            total = net[at + len(values)]
            for i in range(len(values)):
                total += net[at + i] * values[i]
            out[j] = np.tanh(total)
            at += len(values) + 1


@njit
def walk(net, x0, y0, inverse, rods, lengths, leg, count, draws, limit, race, goal=GOAL):
    """One attempt. Returns its reward, the distance covered and its number of steps."""
    x, y = x0.copy(), y0.copy()
    start(x, y, leg, count, draws)
    points = len(x)
    first = points - 3 * count
    vx, vy, down, before = np.zeros(points), np.zeros(points), np.zeros(points), np.zeros(points)
    beat = np.array([1.0, 0.0])
    seen, hidden = np.empty(7 + 3 * count), np.empty(HIDDEN)
    action, last = np.zeros(2 * count), np.zeros(2 * count)
    reward, steps = 0.0, 0
    while steps < limit and not (race and x[0] + x[1] >= 2 * goal):
        steps += 1
        look(x, y, vx, vy, down, lengths, leg, count, beat, seen)
        think(net, seen, hidden, action)
        before[:] = x
        if advance(x, y, vx, vy, down, inverse, rods, lengths, leg, count, action):
            break
        turn(beat)
        speed = ((x[0] + x[1]) - (before[0] + before[1])) / 2 * STEPS_PER_SECOND
        tilt = (y[1] - y[0]) / lengths[0]
        jerk = 0.0
        for j in range(2 * count):
            jerk += (action[j] - last[j]) ** 2
        last[:] = action
        if race:
            gain = 0.3 + speed / 3 - 0.5 * tilt * tilt - 0.03 * jerk / count
        else:
            # Feet that slide, and moments with every foot in the air, look wrong.
            slide, held = 0.0, 0.0
            for i in range(first, points):
                if down[i]:
                    held = 1.0
                    slide += abs(x[i] - before[i]) * STEPS_PER_SECOND
            gain = 1.5 - abs(speed - SPEED) / SPEED - tilt * tilt - 0.15 * jerk / count
            gain -= 0.1 * slide / count + 0.3 * (1 - held)
        reward += max(0.0, gain)  # never negative: falling at once would become a way out
    return reward / limit, (x[0] + x[1]) / 2, steps


@njit
def trials(nets, shape, count, draws, limit, race):
    """Reward of each network, on the same start."""
    return np.array([walk(net, *shape, count, draws, limit, race)[0] for net in nets])


def mirror(count):
    """Where each weight of a network comes from in the genome that evolves, and its sign.

    Without this, walkers learn to limp. Hidden neurons go in pairs: the second one sees the left leg where the first sees
    the right one, half a beat later, and acts on the other leg. So both legs of a hip make the same moves, in turn.
    """
    size, half = inputs(count), HIDDEN // 2
    seen = np.arange(size + 1)  # the last one is the bias
    seen[7:-1] = (seen[7:-1].reshape(-1, 2, 3)[:, ::-1]).ravel()
    signs = np.ones(size + 1)
    signs[5:7] = -1  # half a beat later is the opposite side of the round
    first = np.arange((size + 1) * half).reshape(half, size + 1)
    second = first.size + np.arange((HIDDEN + 1) * count).reshape(-1, 2, HIDDEN + 1)  # hip, joint, hidden neurons and bias
    other = np.r_[half:HIDDEN, 0:half, HIDDEN]
    index = np.r_[first.ravel(), first[:, seen].ravel(), np.stack([second, second[:, :, other]], 1).ravel()]
    return index, np.r_[np.ones(first.size), np.tile(signs, half), np.ones(2 * second.size)]


def measure(net, shape, count, race):
    """Over attempts that are always the same: the average distance, in three minutes at most, or for a race the average
    distance, 100 metres at most, and the average time of the arrivals. No time if it often falls."""
    draws = calm(np.random.default_rng(1).random((ATTEMPTS, 2 * count)))
    tries = [walk(net, *shape, count, d, RACE_LIMIT if race else ENDLESS, race)[1:] for d in draws]
    if not race:
        return {"distance": round(float(np.mean([d for d, _ in tries])), 1)}
    arrivals = [steps / STEPS_PER_SECOND for d, steps in tries if d >= GOAL]
    return {"distance": round(float(np.mean([min(d, GOAL) for d, _ in tries])), 1),
            "time": round(float(np.mean(arrivals)), 1) if len(arrivals) >= 0.9 * ATTEMPTS else None}


def endure(tries, shape, count):
    """Finds the fastest network that covers 10 000 metres at every attempt, from the fastest one to the slowest, and
    writes its average speed in its snapshot. tries holds each snapshot with its network."""
    draws = calm(np.random.default_rng(2).random((5, 2 * count)))
    for snapshot, net in sorted(tries, key=lambda t: -t[0]["distance"]):
        if snapshot["distance"] < 0.5 * ENDLESS / STEPS_PER_SECOND:
            return  # slower than half a metre per second
        steps = []
        for d in draws:
            _, reached, taken = walk(net, *shape, count, d, 4 * FAR * STEPS_PER_SECOND, True, FAR)
            if reached < FAR:
                break
            steps.append(taken)
        else:
            snapshot["speed"] = round(FAR * STEPS_PER_SECOND / float(np.mean(steps)), 2)
            return


def export(net, count):
    """The network in the format of NeuroTrain."""
    layers, at = [], 0
    for size, out in ((inputs(count), HIDDEN), (HIDDEN, 2 * count)):
        block = net[at:at + (size + 1) * out].reshape(out, size + 1)
        at += block.size
        layers += [
            {"type": "Linear", "in_features": size, "out_features": out, "use_bias": True,
             "weight": block[:, :-1].T.tolist(), "bias": block[:, -1].tolist()},
            {"type": "Activation", "name": "tanh"},
        ]
    return {"format": "neurotrain-model-v1", "model_type": "NeuralNetwork", "model_class": "NeuralNetwork", "layers": layers}


def train(name, race, stages=STAGES, seed=0):
    """Returns the networks for the website, and the history: the mean reward of every generation, and the average
    distance every 25."""
    body, legs, count = name.split("-")
    count = int(count)
    shape = build(body, legs, count)
    rng = np.random.default_rng(seed)
    index, signs = mirror(count)
    size = index.max() + 1
    net = rng.normal(0, 0.1, size)
    mean, square = np.zeros(size), np.zeros(size)
    saved, tries = [], []
    history = {"reward": [], "distance": []}
    begun = time.time()
    for generation in range(stages[-1] + 1):
        if generation in stages or generation % 25 == 0:
            kept = np.round(net, 3)[index] * signs
            result = measure(kept, shape, count, race)
            history["distance"].append([generation, result["distance"]])
            if generation in stages:
                saved.append({"generations": generation, **result, "model": export(kept, count)})
                tries.append((saved[-1], kept))
                print(f"{name:16} {generation:5} generations: {result}, {time.time() - begun:.0f} s", flush=True)
        # Longer attempts once it can stand: early ones fall at once anyway.
        limit = 150 if generation < 100 else 300 if generation < 250 or not race else 600
        noise = rng.normal(0, 1, (PAIRS, size))
        draws = rng.random(2 * count)
        copies = np.concatenate([net + SPREAD * noise, net - SPREAD * noise])[:, index] * signs
        rewards = trials(copies, shape, count, draws, limit, race)
        history["reward"].append(round(float(rewards.mean()), 3))
        # Only the order counts, from -0.5 for the worst copy to 0.5 for the best.
        ranks = np.argsort(np.argsort(rewards)) / (2 * PAIRS - 1) - 0.5
        slope = (ranks[:PAIRS] - ranks[PAIRS:]) @ noise / (2 * PAIRS * SPREAD) - 0.005 * net
        rate = RATE * (1 - 0.8 * generation / stages[-1])
        mean = 0.9 * mean + 0.1 * slope
        square = 0.999 * square + 0.001 * slope * slope
        turns = generation + 1
        net = net + rate * (mean / (1 - 0.9 ** turns)) / (np.sqrt(square / (1 - 0.999 ** turns)) + 1e-8)
    if not race:
        endure(tries, shape, count)
    return saved, history


def score(timeline):
    """To compare trainings of one shape: the speed in m/s of its best walker, 0 if none arrives."""
    return max([stage.get("speed", 0) for stage in timeline] + [GOAL / stage["time"] for stage in timeline if stage.get("time")])


def make(job):
    mode, name, seed = job
    return mode, name, *train(name, mode == "100m", seed=seed)


def write(mode, name, timeline, history):
    for folder, content in ((NETWORKS, timeline), (HISTORY, history)):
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
    seeds = range(int(names.pop(0))) if names and names[0].isdigit() else range(1)
    names = names or every
    if mode not in ("endless", "100m") or not seeds or set(names) - set(every):
        sys.exit(f"python train_walker.py endless|100m [trainings] [shape ...], with these shapes: {', '.join(every)}")
    jobs = [(mode, name, seed) for name in names for seed in seeds]
    best = {}
    with multiprocessing.Pool(min(len(jobs), os.cpu_count())) as pool:
        for mode, name, timeline, history in pool.imap_unordered(make, jobs):
            if score(timeline) > best.get(name, -1):
                best[name] = score(timeline)
                write(mode, name, timeline, history)
    games = [record(name, seed) for seed, name in enumerate(every)]
    (SITE / "tests" / "walker-games.json").write_text(json.dumps(games), encoding="utf-8")
