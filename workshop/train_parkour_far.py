"""Teaches the block of Parkour to reach a checkpoint several platforms away, by finding the platforms in between by itself.

    python train_parkour_far.py teach block-24-00640     # imitates a kept network of train_parkour.py: 4 minutes
    python train_parkour_far.py evolve far-taught        # goes on from there by evolution: 20 minutes

The old network is lost when its checkpoint is 2 platforms away: it only sees what is straight ahead. The new one sees where
it could land in 16 directions, and is twice as big. It learns in two steps, both with NeuroTrain. First, the new one plays,
sees only the far checkpoint, and at each decision copies what the old one would do if every platform had its checkpoint.
Then evolution goes on, as in train_parkour.py, with checkpoints every 1, 2 or 3 platforms.
"""

import json
import sys
import time

import numpy as np
from numba import njit, prange

from brain import Linear, NeuralNetwork, Tensor  # finds NeuroTrain, so it comes before the next ones
from Core.activation import tanh
from Core.loss import mse_loss
from Core.optimizer import Adam, cosine_decay
from Evolution import EvolutionStrategy
from Export.model_io import model_to_dict
from games.blocks import DECISIONS_PER_SECOND, LANDINGS, MIRROR, OUTPUTS, SEEN, SIGNS, advance, aim, landings, look
from games.parkour import lost, touched
from train_parkour import FALL, HISTORY, KEPT, NETWORKS, UNUSED, draw, think
from train_parkour import HIDDEN as OLD

INPUTS, HIDDEN = SEEN + LANDINGS, 64
PAIRS = HIDDEN // 2  # the second half of the neurons is the mirror image of the first, as in train_parkour.py
RAYS = LANDINGS // 2
MIRRORED = np.r_[MIRROR, [SEEN + 2 * ((RAYS - ray) % RAYS) + part for ray in range(RAYS) for part in range(2)]]
SIGNED = np.r_[SIGNS, np.ones(LANDINGS)]
TURNED = np.array([1, -1, 1, 1])  # what a mirror does to the outputs
LIMIT = 400


@njit
def view(s, boxes, falling, course, target, every, goal, after, seen):
    """What the network sees, with its next checkpoint on this platform. Returns the direction of the checkpoint."""
    following = min(target + every, len(course) - 1)
    goal[:3] = course[target, :3]
    after[0], after[1] = course[following, 0], course[following, 2]
    way = look(s, boxes, len(boxes), falling, goal, after, seen)
    if len(seen) > SEEN:
        landings(s, boxes, way[0], way[1], seen[SEEN:])
    return way


@njit
def run(net, course, boxes, begin, every, limit):
    """One attempt. Returns its reward, the platform of its last checkpoint, the decisions it took, and if it fell."""
    sliders, falling = np.zeros((1, 8)), np.zeros(0)
    s = sliders[0]
    s[0], s[2], s[6], s[7] = begin[0], begin[1], 1.0, -1.0
    seen, hidden, out, actions = np.zeros(INPUTS), np.zeros(HIDDEN), np.zeros(OUTPUTS), np.zeros((1, 4))
    goal, after = np.zeros(5), np.zeros(2)
    last = len(course) - 1
    target, done, total = min(every, last), 0, 0.0
    for step in range(limit):
        dx, dz = view(s, boxes, falling, course, target, every, goal, after, seen)
        think(net, seen, hidden, out)
        aim(out, dx, dz, actions[0])
        before = np.sqrt((goal[0] - s[0]) ** 2 + (goal[2] - s[2]) ** 2)
        advance(sliders, boxes, len(boxes), falling, actions)
        total += before - np.sqrt((goal[0] - s[0]) ** 2 + (goal[2] - s[2]) ** 2)
        if lost(s, course, target, every):
            return total - FALL, done, step + 1, True
        if touched(s, course, target):
            total += 2 * (target - done)
            done = target
            if done == last:
                return total + (limit - step) * 0.2, done, step + 1, False
            target = min(target + every, last)
    return total, done, limit, False


@njit(parallel=True)
def trials(nets, courses, boxes, begins, every, limit):
    many = len(courses)
    result = np.zeros((4, len(nets), many))
    for i in prange(len(nets) * many):
        n, c = i // many, i % many
        result[0, n, c], result[1, n, c], result[2, n, c], result[3, n, c] = run(nets[n], courses[c], boxes[c], begins[c], every[c], limit)
    return result


def measure(net, attempts=300):
    """On the hardest courses, with a checkpoint every 1, 2 and 3 platforms: the share finished, and seconds to finish."""
    rows = []
    for every in (1, 2, 3):
        _, reached, steps, _ = trials(net[None], *draw([1.0] * attempts, np.random.default_rng(3)), np.full(attempts, every), 800)
        end = reached[0] == 16
        rows.append([end.mean(), steps[0][end].mean() / DECISIONS_PER_SECOND if end.any() else 0.0])
    return np.array(rows)


def tell(name, step, net, begun):
    result = measure(net)
    print(f"{name} {step:4} | " + " | ".join(f"every {n + 1}: {end:.2f} in {seconds:4.1f} s" for n, (end, seconds) in enumerate(result)) + f" | {time.time() - begun:.0f}s", flush=True)


# First step: copy the old network


@njit
def lesson(net, old, course, boxes, begin, every, trust, seed, views, wanted):
    """The new network plays. Keeps what it sees, and what the old one would do. trust: how often the old one takes over."""
    np.random.seed(seed)
    sliders, falling = np.zeros((1, 8)), np.zeros(0)
    s = sliders[0]
    s[0], s[2], s[6], s[7] = begin[0], begin[1], 1.0, -1.0
    seen, hidden, out, actions = np.zeros(INPUTS), np.zeros(HIDDEN), np.zeros(OUTPUTS), np.zeros((1, 4))
    old_seen, old_hidden, best = np.zeros(SEEN), np.zeros(OLD), np.zeros(4)
    goal, after = np.zeros(5), np.zeros(2)
    last = len(course) - 1
    target, platform, helped = min(every, last), 1, False
    for step in range(LIMIT):
        if step % DECISIONS_PER_SECOND == 0:
            helped = np.random.random() < trust
        ax, az = view(s, boxes, falling, course, platform, 1, goal, after, old_seen)
        think(old, old_seen, old_hidden, out)
        aim(out, ax, az, best)
        size = max(1.0, np.sqrt(best[0] ** 2 + best[1] ** 2))
        px, pz = best[0] / size, best[1] / size
        dx, dz = view(s, boxes, falling, course, target, every, goal, after, seen)
        views[step] = seen
        wanted[step, 0], wanted[step, 1] = px * dx + pz * dz, pz * dx - px * dz
        wanted[step, 2] = 1.0 if best[2] > 0 else -1.0
        think(net, seen, hidden, out)
        aim(out, dx, dz, actions[0])
        if helped:
            actions[0, :3] = best[:3]
        advance(sliders, boxes, len(boxes), falling, actions)
        if lost(s, course, target, every):
            return step + 1
        while platform < last:  # the next one for the old network: past the middle of a platform counts too
            wx, wz = course[platform + 1, 0] - course[platform, 0], course[platform + 1, 2] - course[platform, 2]
            ox, oz = s[0] - course[platform, 0], s[2] - course[platform, 2]
            over = max(abs(ox), abs(oz)) < course[platform, 3] + 0.3 and abs(s[1] - course[platform, 1]) < 1
            if not (touched(s, course, platform) or over and ox * wx + oz * wz > 0):
                break
            platform += 1
        if touched(s, course, target):
            if target == last:
                return step + 1
            platform = max(platform, target + 1)
            target = min(target + every, last)
    return LIMIT


@njit(parallel=True)
def lessons(net, old, courses, boxes, begins, every, trust, seed):
    many = len(courses)
    views, wanted, steps = np.zeros((many, LIMIT, INPUTS)), np.zeros((many, LIMIT, OUTPUTS)), np.zeros(many, np.int64)
    for c in prange(many):
        steps[c] = lesson(net, old, courses[c], boxes[c], begins[c], every[c], trust, seed + c, views[c], wanted[c])
    return views, wanted, steps


def half():
    return NeuralNetwork([Linear(INPUTS, PAIRS), Linear(PAIRS, OUTPUTS)])


def whole(genomes):
    """The whole network of each genome, as in train_parkour.py."""
    genomes = np.atleast_2d(genomes)
    first = genomes[:, :(INPUTS + 1) * PAIRS].reshape(-1, INPUTS + 1, PAIRS).transpose(0, 2, 1).copy()
    second = genomes[:, (INPUTS + 1) * PAIRS:].reshape(-1, PAIRS + 1, OUTPUTS).transpose(0, 2, 1).copy()
    first[:, :, UNUSED] = 0
    second[:, 3] = 0  # nothing to hold
    second[:, 1, -1] = 0  # no favorite side
    other = first[:, :, np.r_[MIRRORED, INPUTS]] * np.r_[SIGNED, 1]
    end = np.concatenate([second[:, :, :-1], second[:, :, :-1] * TURNED[:, None], second[:, :, -1:]], 2)
    return np.concatenate([part.reshape(len(genomes), -1) for part in (first, other, end)], 1)


def genome(net):
    first, second = net[:(INPUTS + 1) * HIDDEN].reshape(HIDDEN, INPUTS + 1), net[(INPUTS + 1) * HIDDEN:].reshape(OUTPUTS, HIDDEN + 1)
    return np.r_[first[:PAIRS].T.ravel(), np.c_[second[:, :PAIRS], second[:, -1]].T.ravel()]


def flat(one, two):
    """The whole network, from the two layers that teach() trains."""
    bias = two.bias.data.ravel() * (1 + TURNED)  # counted once for each half
    return whole(np.r_[one.weight.data.ravel(), one.bias.data.ravel(), two.weight.data.ravel(), bias])[0]


def teach(old, seed=3, rounds=120, many=240, batches=150, kept=900_000):
    rng = np.random.default_rng(seed)
    np.random.seed(seed)
    old = np.load(KEPT / f"{old}.npz")["weights"]
    one, two = half().layers
    adam = Adam([one.weight, one.bias, two.weight, two.bias])
    views, wanted, at, full = np.zeros((kept, INPUTS), np.float32), np.zeros((kept, OUTPUTS), np.float32), 0, 0
    begun = time.time()
    for turn in range(rounds + 1):
        if turn % 10 == 0:
            tell("teach", turn, flat(one, two), begun)
        courses = draw(rng.uniform(0.4, 1, many), rng)
        # At first the old network does most of the driving: the new one would fall at once, and see nothing else.
        found = lessons(flat(one, two), old, *courses, np.arange(many) % 3 + 1, max(0.05, 1 - turn / 10), int(rng.integers(1 << 30)))
        for seen, best, steps in zip(*found):
            place = (at + np.arange(steps)) % kept
            views[place], wanted[place] = seen[:steps], best[:steps]
            at, full = (at + steps) % kept, min(kept, full + steps)
        adam.lr = cosine_decay(turn, rounds, 0.003, 0.0001)
        for _ in range(batches):
            batch = rng.integers(full, size=2048)
            x, y = views[batch].astype(float), wanted[batch].astype(float)
            out = two(tanh(one(Tensor(x)))) + two(tanh(one(Tensor(x[:, MIRRORED] * SIGNED)))) * TURNED
            loss = mse_loss(Tensor(y), tanh(out))
            adam.zero_grad()
            loss.backward()
            adam.step()
    np.savez(KEPT / "far-taught.npz", weights=flat(one, two))


# Second step: evolution


def evolve(begin, seed=13, generations=600, pairs=64, spread=0.025, rate=0.01, many=48):
    rng = np.random.default_rng(seed)
    evolution = EvolutionStrategy(half, pairs, spread, rate, weight_decay=0, seed=seed)
    evolution.center.data[:] = genome(np.load(KEPT / f"{begin}.npz")["weights"])
    evolution._draw()
    begun = time.time()
    every = np.tile([1, 2, 3, 3], many // 4)
    for generation in range(generations + 1):
        if generation % 20 == 0:
            net = whole(evolution.center.data)[0]
            tell("evolve", generation, net, begun)
            np.savez(KEPT / f"far-{seed}-{generation:05}.npz", weights=net)
        evolution.optimizer.lr = cosine_decay(generation, generations, rate, rate / 5)
        rewards = trials(whole(evolution.genomes), *draw(rng.uniform(0.6, 1, many), rng), every, LIMIT)[0]
        evolution.step(rewards.mean(1))


def widen(net):
    """A network of train_parkour.py with the inputs and the neurons of this one: the new ones do nothing."""
    first, second = net[:(SEEN + 1) * OLD].reshape(OLD, SEEN + 1), net[(SEEN + 1) * OLD:].reshape(OUTPUTS, OLD + 1)
    return np.c_[first[:, :-1], np.zeros((OLD, LANDINGS)), first[:, -1]], second


def layers(first, second):
    model = NeuralNetwork()
    for block in (first, second):
        layer = Linear(block.shape[1] - 1, len(block))
        layer.weight, layer.bias = Tensor(block[:, :-1].T), Tensor(block[:, -1])
        model.add(layer).add(tanh)
    return model_to_dict(model)


def publish(old, far, generations):
    """Writes the networks of the website: these stages of train_parkour.py, such as {640: "block-24-00640"}, then this one."""
    finished = {row["generation"]: row["finished"] for row in json.loads(HISTORY.read_text(encoding="utf-8"))}
    timeline = []
    for stage, name in old.items():
        first, second = widen(np.round(np.load(KEPT / f"{name}.npz")["weights"], 3))
        big = np.zeros((HIDDEN, INPUTS + 1)), np.zeros((OUTPUTS, HIDDEN + 1))  # only to measure it
        big[0][:OLD], big[1][:, :OLD], big[1][:, -1] = first, second[:, :-1], second[:, -1]
        result = measure(np.r_[big[0].ravel(), big[1].ravel()], 1000)
        print(stage, result.round(3).tolist())
        timeline.append({"generations": stage, "finished": [round(finished[stage]), *(round(100 * end) for end in result[1:, 0])], "model": layers(first, second)})
    net = np.round(np.load(KEPT / f"{far}.npz")["weights"], 3)
    result = measure(net, 1000)
    print(generations, result.round(3).tolist())
    timeline.append({
        "generations": generations, "finished": [round(100 * end) for end in result[:, 0]],
        "model": layers(net[:(INPUTS + 1) * HIDDEN].reshape(HIDDEN, INPUTS + 1), net[(INPUTS + 1) * HIDDEN:].reshape(OUTPUTS, HIDDEN + 1)),
    })  # fmt: skip
    NETWORKS.write_text(json.dumps(timeline), encoding="utf-8")


if __name__ == "__main__":
    {"teach": teach, "evolve": evolve}[sys.argv[1]](sys.argv[2])
