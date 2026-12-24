"""Teaches the block of Parkour to reach a checkpoint several platforms away, by finding the platforms in between by itself.

    python train_parkour_far.py teach block-24-00640     # imitates a kept network of train_parkour.py: 4 minutes
    python train_parkour_far.py evolve all-taught        # goes on from there by evolution: about 8 seconds per generation
    python train_parkour_far.py average all              # the average of the kept networks beats each of them
    python train_parkour_far.py relearn mean-all         # learns the spirals again, without losing the rest: 2 minutes
    python train_parkour_far.py evolve relearned climb   # goes on, with smaller steps

The old network is lost when its checkpoint is 2 platforms away: it only sees what is straight ahead. The new one sees where
it could land in 16 directions, leaves out the platforms where it has already been, and is twice as big. It learns in two
steps, both with NeuroTrain. First, the new one plays, sees only the far checkpoint, and at each decision copies what the old
one would do if every platform had its checkpoint. Then evolution goes on, as in train_parkour.py, with a checkpoint every 1,
2, 3 or 5 platforms, or only the finish. On some spirals, evolution taught it to stand still rather than walk away from the
finish: relearn() copies the old network there, and itself everywhere else.
"""

import json
import os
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
from games.parkour import blocks, lay, lost, make, touched
from train_parkour import FALL, KEPT, NETWORKS, UNUSED, think
from train_parkour import HIDDEN as OLD

INPUTS = SEEN + LANDINGS
SIZES = tuple(int(size) for size in os.environ.get("SIZES", "64").split("x"))  # the neurons of its one or two hidden layers
PAIRS = [size // 2 for size in SIZES]  # the second half of each layer is the mirror image of the first, as in train_parkour.py
HIDDEN = sum(SIZES)
RAYS = LANDINGS // 2
MIRRORED = np.r_[MIRROR, [SEEN + 2 * ((RAYS - ray) % RAYS) + part for ray in range(RAYS) for part in range(2)]]
SIGNED = np.r_[SIGNS, np.ones(LANDINGS)]
TURNED = np.array([1, -1, 1, 1])  # what a mirror does to the outputs
LIMIT = 500
LONGEST = 20  # platforms after the first one
EVERY = (1, 2, 3, 5, LONGEST)  # the last one: only the finish
AWAY = -1000.0


def spiral(level, rng, count):
    """A random course that keeps turning the same way, up or down: with only the finish, it has to walk away from it."""
    turn, rise = rng.uniform(0.15, 0.35) * rng.choice((-1, 1)), rng.uniform(0.3, 0.6) * rng.choice((-1, 1))
    while True:
        course = lay([(turn + 0.05 * a, 1 + 0.8 * level * b, 1.6 - 0.6 * level * c, rise) for a, b, c in rng.random((count, 3))])
        apart = np.abs(course[:, None] - course)
        near = (np.maximum(apart[..., 0], apart[..., 2]) < 3.5) & (apart[..., 1] < 2)
        if not np.triu(near, 3).any():  # otherwise it could skip a whole turn
            return course
        turn *= 0.9


def draw(levels, rng, spirals=0):
    """Random courses of 10 to 20 platforms. The shorter ones end with rows that nothing reaches: lengths tells how many count.
    spirals: the share of spirals."""
    lengths = rng.integers(10, LONGEST + 1, len(levels))
    courses = np.full((len(levels), LONGEST + 1, 4), AWAY)
    for course, level, length in zip(courses, levels, lengths):
        while True:
            if rng.random() < spirals:
                drawn = spiral(level, rng, length)
                break
            drawn = make(level, rng, length)
            if np.hypot(drawn[-1, 0], drawn[-1, 2]) > 8:  # otherwise it could jump from the start to the finish
                break
        course[:length + 1] = drawn
    return courses, np.stack([blocks(course) for course in courses]), rng.uniform(-0.8, 0.8, (len(levels), 2)), lengths


@njit
def visit(s, visited, boxes):
    """Remembers the platform it stands on, and returns its number, or -1. landings() leaves out the ones it remembers, so
    that it does not go back."""
    if s[6] == 0:
        return -1
    for b in range(len(boxes)):
        if abs(boxes[b, 4] - s[1]) < 0.01 and boxes[b, 0] - 0.3 < s[0] < boxes[b, 3] + 0.3 and boxes[b, 2] - 0.3 < s[2] < boxes[b, 5] + 0.3:
            visited[b, 1], visited[b, 4] = AWAY - 1, AWAY
            return b
    return -1


@njit
def view(s, boxes, visited, falling, course, last, target, every, goal, after, seen):
    """What the network sees, with its next checkpoint on this platform. Returns the direction of the checkpoint."""
    following = min(target + every, last)
    goal[:3] = course[target, :3]
    after[0], after[1] = course[following, 0], course[following, 2]
    way = look(s, boxes, len(boxes), falling, goal, after, seen)
    if len(seen) > SEEN:
        landings(s, visited, way[0], way[1], seen[SEEN:])
    return way


@njit(fastmath=True)
def layer(net, at, values, result):
    for j in range(len(result)):
        total = net[at + len(values)]
        for i in range(len(values)):
            total += net[at + i] * values[i]
        result[j] = np.tanh(total)
        at += len(values) + 1
    return at


@njit
def play(net, seen, hidden, out):
    """think(), for one or two hidden layers."""
    first = hidden[:SIZES[0]]
    at = layer(net, 0, seen, first)
    if len(SIZES) == 2:
        second = hidden[SIZES[0]:]
        at = layer(net, at, first, second)
        first = second
    layer(net, at, first, out)


@njit
def run(net, course, boxes, begin, last, every, limit):
    """One attempt. Returns its reward, the platform of its last checkpoint, the decisions it took, and if it fell."""
    sliders, falling = np.zeros((1, 8)), np.zeros(0)
    s = sliders[0]
    s[0], s[2], s[6], s[7] = begin[0], begin[1], 1.0, -1.0
    seen, hidden, out, actions = np.zeros(INPUTS), np.zeros(HIDDEN), np.zeros(OUTPUTS), np.zeros((1, 4))
    goal, after = np.zeros(5), np.zeros(2)
    visited = boxes.copy()
    target, done, total, onward = min(every, last), 0, 0.0, 1  # onward: the platform after the farthest one it landed on
    for step in range(limit):
        on = visit(s, visited, boxes)
        if on >= onward:
            total += 2 * (on + 1 - onward)
            onward = on + 1
        dx, dz = view(s, boxes, visited, falling, course, last, target, every, goal, after, seen)
        play(net, seen, hidden, out)
        aim(out, dx, dz, actions[0])
        # Getting closer to the next platform of the course counts, even when the checkpoint is the other way.
        x, z = course[min(onward, target), 0], course[min(onward, target), 2]
        before = np.sqrt((x - s[0]) ** 2 + (z - s[2]) ** 2)
        advance(sliders, boxes, len(boxes), falling, actions)
        total += before - np.sqrt((x - s[0]) ** 2 + (z - s[2]) ** 2)
        if lost(s, course, target, every):
            return total - FALL, done, step + 1, True
        if touched(s, course, target):
            done = target
            if done == last:
                return total + (limit - step) * 0.2, done, step + 1, False
            target = min(target + every, last)
    return total, done, limit, False


@njit(parallel=True)
def trials(nets, courses, boxes, begins, lengths, every, limit):
    many = len(courses)
    result = np.zeros((4, len(nets), many))
    for i in prange(len(nets) * many):
        n, c = i // many, i % many
        result[0, n, c], result[1, n, c], result[2, n, c], result[3, n, c] = run(nets[n], courses[c], boxes[c], begins[c], lengths[c], every[c], limit)
    return result


def measure(net, attempts=300):
    """On the hardest courses, for each distance between checkpoints: the share finished, and seconds to finish."""
    rows = []
    for every in EVERY:
        drawn = draw([1.0] * attempts, np.random.default_rng(3))
        _, reached, steps, _ = trials(net[None], *drawn, np.full(attempts, every), 1000)
        end = reached[0] == drawn[3]
        rows.append([end.mean(), steps[0][end].mean() / DECISIONS_PER_SECOND if end.any() else 0.0])
    return np.array(rows)


def tell(name, step, net, begun):
    result = measure(net)
    print(f"{name} {step:4} | " + " | ".join(f"{EVERY[n]}: {end:.2f} {seconds:4.1f}s" for n, (end, seconds) in enumerate(result)) + f" | {time.time() - begun:.0f}s", flush=True)


# First step: copy the old network


@njit
def lesson(net, old, course, boxes, begin, last, every, trust, seed, views, wanted):
    """The new network plays. Keeps what it sees, and what the old one would do. trust: how often the old one takes over."""
    np.random.seed(seed)
    sliders, falling = np.zeros((1, 8)), np.zeros(0)
    s = sliders[0]
    s[0], s[2], s[6], s[7] = begin[0], begin[1], 1.0, -1.0
    seen, hidden, out, actions = np.zeros(INPUTS), np.zeros(HIDDEN), np.zeros(OUTPUTS), np.zeros((1, 4))
    old_seen, old_hidden, best = np.zeros(SEEN), np.zeros(OLD), np.zeros(4)
    goal, after = np.zeros(5), np.zeros(2)
    visited = boxes.copy()
    target, platform, helped = min(every, last), 1, False
    for step in range(LIMIT):
        if step % DECISIONS_PER_SECOND == 0:
            helped = np.random.random() < trust
        ax, az = view(s, boxes, boxes, falling, course, last, platform, 1, goal, after, old_seen)
        think(old, old_seen, old_hidden, out)
        aim(out, ax, az, best)
        size = max(1.0, np.sqrt(best[0] ** 2 + best[1] ** 2))
        px, pz = best[0] / size, best[1] / size
        visit(s, visited, boxes)
        dx, dz = view(s, boxes, visited, falling, course, last, target, every, goal, after, seen)
        views[step] = seen
        wanted[step, 0], wanted[step, 1] = px * dx + pz * dz, pz * dx - px * dz
        wanted[step, 2] = 1.0 if best[2] > 0 else -1.0
        play(net, seen, hidden, out)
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
def lessons(net, old, courses, boxes, begins, lengths, every, trust, seed):
    many = len(courses)
    views, wanted, steps = np.zeros((many, LIMIT, INPUTS)), np.zeros((many, LIMIT, OUTPUTS)), np.zeros(many, np.int64)
    for c in prange(many):
        steps[c] = lesson(net, old, courses[c], boxes[c], begins[c], lengths[c], every[c], trust, seed + c, views[c], wanted[c])
    return views, wanted, steps


def half():
    """The weights that the training moves. With two layers, the neurons of the second one see both halves of the first one."""
    if len(PAIRS) == 1:
        return NeuralNetwork([Linear(INPUTS, PAIRS[0]), Linear(PAIRS[0], OUTPUTS)])
    return NeuralNetwork([Linear(INPUTS, PAIRS[0]), Linear(PAIRS[0], PAIRS[1]), Linear(PAIRS[0], PAIRS[1]), Linear(PAIRS[1], OUTPUTS)])


SHAPES = [layer.weight.data.shape for layer in half().layers]


def split(genomes):
    """One block for each layer of half(), with one row per neuron: its weights, then its bias."""
    parts, at = [], 0
    for inputs, neurons in SHAPES:
        end = at + (inputs + 1) * neurons
        parts.append(genomes[:, at:end].reshape(-1, inputs + 1, neurons).transpose(0, 2, 1).copy())
        at = end
    return parts


def whole(genomes):
    """The whole network of each genome, as in train_parkour.py."""
    first, *middle, last = split(np.atleast_2d(genomes))
    first[:, :, UNUSED] = 0
    last[:, 3] = 0  # nothing to hold
    last[:, 1, -1] = 0  # no favorite side
    parts = [first, first[:, :, np.r_[MIRRORED, INPUTS]] * np.r_[SIGNED, 1]]
    if middle:
        same, other = middle  # what a neuron takes from its own half, and from the other one
        bias = same[:, :, -1:] + other[:, :, -1:]
        same, other = same[:, :, :-1], other[:, :, :-1]
        parts += [np.concatenate([same, other, bias], 2), np.concatenate([other, same, bias], 2)]
    parts.append(np.concatenate([last[:, :, :-1], last[:, :, :-1] * TURNED[:, None], last[:, :, -1:]], 2))
    return np.concatenate([part.reshape(len(part), -1) for part in parts], 1)


def rows(net, sizes=SIZES):
    """The layers of a whole network, with one row per neuron: its weights, then its bias."""
    parts, at, inputs = [], 0, INPUTS
    for neurons in (*sizes, OUTPUTS):
        parts.append(net[at:at + (inputs + 1) * neurons].reshape(neurons, inputs + 1))
        at, inputs = at + (inputs + 1) * neurons, neurons
    return parts


def genome(net):
    first, *middle, last = rows(net)
    parts = [first[:PAIRS[0]], np.c_[last[:, :PAIRS[-1]], last[:, -1]]]
    if middle:
        mine = middle[0][:PAIRS[1]]
        parts[1:1] = [np.c_[mine[:, :PAIRS[0]], mine[:, -1]], np.c_[mine[:, PAIRS[0]:-1], np.zeros(PAIRS[1])]]
    return np.concatenate([part.T.ravel() for part in parts])


def flat(layers):
    """The whole network, from the layers that copy() trains."""
    parts = [np.r_[layer.weight.data, layer.bias.data.reshape(1, -1)] for layer in layers]
    parts[-1][-1] *= 1 + TURNED  # counted once for each half
    return whole(np.concatenate([part.ravel() for part in parts]))[0]


def forward(layers, x):
    """Both halves of the network: the second one sees everything in a mirror."""
    first, *middle, last = layers
    one, two = tanh(first(Tensor(x))), tanh(first(Tensor(x[:, MIRRORED] * SIGNED)))
    if middle:
        same, other = middle
        one, two = tanh(same(one) + other(two)), tanh(same(two) + other(one))
    return tanh(last(one) + last(two) * TURNED)


def answer(net, seen, sizes=SIZES):
    """What a whole network does in each of these situations."""
    for part in rows(net, sizes):
        seen = np.tanh(seen @ part[:, :-1].T + part[:, -1])
    return seen


def copy(layers, adam, views, wanted, rng, batches):
    for _ in range(batches):
        batch = rng.integers(len(views), size=2048)
        loss = mse_loss(Tensor(wanted[batch].astype(float)), forward(layers, views[batch].astype(float)))
        adam.zero_grad()
        loss.backward()
        adam.step()


def teach(old, seed=3, rounds=120, many=240, batches=150, kept=900_000):
    rng = np.random.default_rng(seed)
    np.random.seed(seed)
    old = np.load(KEPT / f"{old}.npz")["weights"]
    layers = half().layers
    adam = Adam([part for layer in layers for part in (layer.weight, layer.bias)])
    views, wanted, at, full = np.zeros((kept, INPUTS), np.float32), np.zeros((kept, OUTPUTS), np.float32), 0, 0
    begun = time.time()
    for turn in range(rounds + 1):
        if turn % 10 == 0:
            tell("teach", turn, flat(layers), begun)
        courses = draw(rng.uniform(0.4, 1, many), rng)
        # At first the old network does most of the driving: the new one would fall at once, and see nothing else.
        found = lessons(flat(layers), old, *courses, np.resize(EVERY, many), max(0.05, 1 - turn / 10), int(rng.integers(1 << 30)))
        for seen, best, steps in zip(*found):
            place = (at + np.arange(steps)) % kept
            views[place], wanted[place] = seen[:steps], best[:steps]
            at, full = (at + steps) % kept, min(kept, full + steps)
        adam.lr = cosine_decay(turn, rounds, 0.003, 0.0001)
        copy(layers, adam, views[:full], wanted[:full], rng, batches)
    np.savez(KEPT / "all-taught.npz", weights=flat(layers))


def relearn(begin, seed=5, rounds=60, many=240, batches=150, kept=600_000, share=0.3):
    """Copies the old network on spirals with only the finish, and itself on the other courses. share: the share of spirals."""
    rng = np.random.default_rng(seed)
    np.random.seed(seed)
    old, start = (np.load(KEPT / f"{name}.npz")["weights"] for name in ("block-24-00640", begin))
    layers = half().layers
    for layer, (part,) in zip(layers, split(genome(start)[None])):
        layer.weight.data[:], layer.bias.data[...] = part[:, :-1].T, part[:, -1]
    layers[-1].bias.data /= 2  # see flat()
    adam = Adam([part for layer in layers for part in (layer.weight, layer.bias)])
    views, wanted, at, full = np.zeros((kept, INPUTS), np.float32), np.zeros((kept, OUTPUTS), np.float32), 0, 0
    begun = time.time()
    for turn in range(rounds + 1):
        if turn % 15 == 0:
            tell("relearn", turn, flat(layers), begun)
        for spirals in (1, 0):
            count = int(many * (share if spirals else 1 - share))
            courses = draw(rng.uniform(0.4, 1, count), rng, spirals)
            every = np.full(count, LONGEST) if spirals else np.resize(EVERY, count)
            for seen, best, steps in zip(*lessons(flat(layers), old, *courses, every, 0.2 * spirals, int(rng.integers(1 << 30)))):
                place, seen = (at + np.arange(steps)) % kept, seen[:steps]
                views[place], wanted[place] = seen, best[:steps] if spirals else answer(start, seen)
                at, full = (at + steps) % kept, min(kept, full + steps)
        adam.lr = cosine_decay(turn, rounds, 0.001, 0.00005)
        copy(layers, adam, views[:full], wanted[:full], rng, batches)
    np.savez(KEPT / "relearned.npz", weights=flat(layers))


def resize(begin, name, seed=8, rounds=200, many=240, batches=150, kept=900_000):
    """Teaches another size of network to do the same as this one of 64 neurons. The new one plays, and copies its answers."""
    rng = np.random.default_rng(seed)
    np.random.seed(seed)
    teacher = np.load(KEPT / f"{begin}.npz")["weights"]
    old = np.load(KEPT / "block-24-00640.npz")["weights"]
    layers = half().layers
    adam = Adam([part for layer in layers for part in (layer.weight, layer.bias)])
    views, wanted, at, full = np.zeros((kept, INPUTS), np.float32), np.zeros((kept, OUTPUTS), np.float32), 0, 0
    begun = time.time()
    for turn in range(rounds + 1):
        if turn % 20 == 0:
            tell(name, turn, flat(layers), begun)
            np.savez(KEPT / f"{name}.npz", weights=flat(layers))
        courses = draw(rng.uniform(0.4, 1, many), rng, 0.25)
        # At first the old network does most of the driving: the new one would fall at once, and see nothing else.
        found = lessons(flat(layers), old, *courses, np.resize(EVERY, many), max(0, 1 - turn / 10), int(rng.integers(1 << 30)))
        for seen, _, steps in zip(*found):
            place, seen = (at + np.arange(steps)) % kept, seen[:steps]
            views[place], wanted[place] = seen, answer(teacher, seen, (64,))
            at, full = (at + steps) % kept, min(kept, full + steps)
        adam.lr = cosine_decay(turn, rounds, 0.003, 0.00005)
        copy(layers, adam, views[:full], wanted[:full], rng, batches)
    np.savez(KEPT / f"{name}.npz", weights=flat(layers))


def average(name, after=0):
    """The mean of the weights that evolve() kept, from this generation on."""
    nets = [np.load(path)["weights"] for path in sorted(KEPT.glob(f"{name}-[0-9]*.npz")) if int(path.stem[-5:]) >= int(after)]
    np.savez(KEPT / f"mean-{name}.npz", weights=np.mean(nets, 0))
    tell(f"mean-{name}", len(nets), np.mean(nets, 0), time.time())


# Second step: evolution


def evolve(begin, name="all", seed=21, generations=3000, pairs=80, spread=0.025, rate=0.01, many=60, spirals=0.25):
    """Saves itself every 20 generations: the same command goes on from there. The last stage used rate=0.005 and many=120."""
    kept = sorted(KEPT.glob(f"{name}-[0-9]*.npz"))
    first = int(kept[-1].stem[-5:]) if kept else 0
    rng = np.random.default_rng(seed + first)
    evolution = EvolutionStrategy(half, pairs, spread, rate, weight_decay=0, seed=seed + first)
    evolution.center.data[:] = genome(np.load(kept[-1] if kept else KEPT / f"{begin}.npz")["weights"])
    evolution._draw()
    begun = time.time()
    every = np.resize(EVERY, many)
    for generation in range(first, generations + 1):
        if generation % 20 == 0:
            net = whole(evolution.center.data)[0]
            tell(name, generation, net, begun)
            np.savez(KEPT / f"{name}-{generation:05}.npz", weights=net)
        evolution.optimizer.lr = cosine_decay(generation, generations, rate, rate / 8)
        rewards = trials(whole(evolution.genomes), *draw(rng.uniform(0.6, 1, many), rng, spirals), every, LIMIT)[0]
        evolution.step(rewards.mean(1))


def widen(net):
    """A network of train_parkour.py with the inputs and the neurons of this one: the new ones do nothing."""
    first, second = net[:(SEEN + 1) * OLD].reshape(OLD, SEEN + 1), net[(SEEN + 1) * OLD:].reshape(OUTPUTS, OLD + 1)
    return np.c_[first[:, :-1], np.zeros((OLD, LANDINGS)), first[:, -1]], second


def layers(*blocks):
    model = NeuralNetwork()
    for block in blocks:
        layer = Linear(block.shape[1] - 1, len(block))
        layer.weight, layer.bias = Tensor(block[:, :-1].T), Tensor(block[:, -1])
        model.add(layer).add(tanh)
    return model_to_dict(model)


def publish(old, far, generations):
    """Writes the networks of the website: these stages of train_parkour.py, such as {640: "block-24-00640"}, then this one."""
    timeline = []
    for stage, name in old.items():
        first, second = widen(np.round(np.load(KEPT / f"{name}.npz")["weights"], 3))
        big = np.zeros((HIDDEN, INPUTS + 1)), np.zeros((OUTPUTS, HIDDEN + 1))  # only to measure it
        big[0][:OLD], big[1][:, :OLD], big[1][:, -1] = first, second[:, :-1], second[:, -1]
        result = measure(np.r_[big[0].ravel(), big[1].ravel()], 1000)
        print(stage, result.round(3).tolist())
        timeline.append({"generations": stage, "finished": [round(100 * end) for end in result[:, 0]], "model": layers(first, second)})
    net = np.round(np.load(KEPT / f"{far}.npz")["weights"], 3)
    result = measure(net, 1000)
    print(generations, result.round(3).tolist())
    timeline.append({
        "generations": generations, "finished": [round(100 * end) for end in result[:, 0]],
        "model": layers(net[:(INPUTS + 1) * HIDDEN].reshape(HIDDEN, INPUTS + 1), net[(INPUTS + 1) * HIDDEN:].reshape(OUTPUTS, HIDDEN + 1)),
    })  # fmt: skip
    NETWORKS.write_text(json.dumps(timeline), encoding="utf-8")



def publish_size(copied, evolved, generations, seed=8):
    """Writes another size of network for the website: before resize(), after it, then after these generations of evolve()."""
    np.random.seed(int(seed))  # the same start as resize()
    kept = [np.load(KEPT / f"{name}.npz")["weights"] for name in (copied, evolved)]
    timeline = []
    for net, stage in zip([flat(half().layers), *kept], [{"generations": 0}, {"generations": 0, "copied": True}, {"generations": int(generations)}]):
        net = np.round(net, 3)
        result = measure(net, 1000)
        print(stage, result.round(3).tolist())
        timeline.append({**stage, "finished": [round(100 * end) for end in result[:, 0]], "model": layers(*rows(net))})
    path = NETWORKS.with_suffix("") / f"{'x'.join(map(str, SIZES))}.json"
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps(timeline), encoding="utf-8")


if __name__ == "__main__":
    {"teach": teach, "evolve": evolve, "average": average, "relearn": relearn, "resize": resize, "publish_size": publish_size}[sys.argv[1]](*sys.argv[2:])
