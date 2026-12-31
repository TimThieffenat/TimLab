"""Teaches the legs of Mover to reach a place several jumps away, by finding the platforms in between by themselves.

    python train_mover_far.py teach legs.npz name parkour.npz parkour.npz    # starts from a network of Parkour, imitates the first legs
    python train_mover_far.py evolve taught.npz name                          # goes on from there by evolution

The first legs do one jump at a time. The new ones start from Parkour and learn in two steps, both with NeuroTrain, as in
train_parkour_far.py. First they play and only see where the errand ends, and at each decision they copy what the first legs
would do if they were told each platform on the way. Then evolution goes on without a teacher. In both steps they also keep
practicing the courses of Parkour: without that, they forget them in a few minutes.
"""

import sys
import time

import numpy as np
from numba import njit, prange

import train_mover
from brain import Tensor  # finds NeuroTrain, so it comes before the next ones
from Core.loss import mse_loss
from Core.optimizer import Adam, cosine_decay
from Evolution import EvolutionStrategy
from games import mover_random
from games.blocks import HALF, LOOSE, TALL, aim, carry
from games.mover import CLIMB, FIXED, GO, GRID, HANDS, HIGH, OUTPUTS, PATIENCE, PUT, SEEN, TAKE, apart, finished, fits, observe, play, reach, stands, survey, under, ways, where
from legs import Legs, adopt, genome, half, layer, layers, neurons, think, whole
from train_mover import KEPT, draw_errand, trials
from train_parkour_far import EVERY, INPUTS, LIMIT, advance, lost, touched, view, visit
from train_parkour_far import draw as draw_courses
from numba.typed import List

JUMP = 0.9  # what a jump can climb


# The way there, for the teacher and to know what is possible


@njit
def onward(boxes, held, start, end):
    """The next box on the way from the top of a box to the top of another, with as few jumps as possible. -1: no way."""
    many = len(boxes)
    steps = np.full(many, 99)
    steps[end] = 0
    for _ in range(many):
        for a in range(many):
            for b in range(many):
                if steps[b] + 1 < steps[a] and linked(boxes, held, a, b):
                    steps[a] = steps[b] + 1
    if steps[start] == 99:
        return -1
    best, near = end, 1e9
    for b in range(many):
        if start != end and steps[b] == steps[start] - 1 and linked(boxes, held, start, b) and apart(boxes[start], boxes[b]) < near:
            best, near = b, apart(boxes[start], boxes[b])
    return best


@njit
def linked(boxes, held, a, b):
    if a == b or not stands(boxes, held, a) or not stands(boxes, held, b):
        return False
    rise = boxes[b, 4] - boxes[a, 4]
    return rise < JUMP and apart(boxes[a], boxes[b]) <= reach(max(0.0, rise), a >= FIXED)


@njit
def target_of(s, boxes, errand, near):
    """What the first legs are told now: the errand itself, or the next platform."""
    held = int(s[7])
    near[:] = errand
    here, end = under(boxes, held, s[0], s[1], s[2], HALF), under(boxes, held, errand[2], errand[3], errand[4])
    if here == end:
        return
    step = onward(boxes, held, here, end)
    if step == end and errand[0] == PUT:  # first go there
        near[0] = GO
    if step == end or step < 0:
        return
    if step == 0:  # down to the floor: toward what comes next
        step = onward(boxes, held, 0, end)
        if step == end or step < 0:
            return
    o = boxes[step]
    near[0], near[1] = CLIMB if step >= FIXED else GO, held - FIXED if held >= 0 else -1
    near[3] = o[4]
    for k, n in ((0, 2), (2, 4)):  # between its middle and the closest place on it
        middle, room = (o[k] + o[k + 3]) / 2, max(0.0, (o[k + 3] - o[k]) / 2 - 0.6)
        near[n] = middle + 0.5 * max(-room, min(room, s[k] - middle))


def draw_far(rng):
    """An errand in a room of the puzzles, at any distance, as long as there is a way."""
    while True:
        kind_of_room = rng.choice(7, p=[0.1, 0.1, 0.2, 0.3, 0.1, 0.05, 0.15])
        slider, boxes, button = mover_random.draw(kind_of_room, rng, rng.random() < 0.5)
        many = len(boxes) - FIXED
        falling, spot, heights = np.zeros(many), np.zeros(3), np.zeros((GRID, GRID))
        if many > 1 and rng.random() < 0.7:  # the gray block is already a step, against a platform
            platform = boxes[5 + rng.integers(sum(boxes[5:FIXED, 4] > 0))]
            side, away = rng.integers(4), LOOSE / 2 + rng.uniform(0, 0.4)
            x, z = rng.uniform(platform[0], platform[3]), rng.uniform(platform[2], platform[5])
            x, z = ((platform[0] - away, z), (platform[3] + away, z), (x, platform[2] - away), (x, platform[5] + away))[side]
            if not fits(boxes, FIXED + 1, x, 0.0, z, LOOSE / 2):
                continue
            boxes[FIXED + 1] = [x - LOOSE / 2, 0, z - LOOSE / 2, x + LOOSE / 2, LOOSE, z + LOOSE / 2]
        slider[[3, 5]] = rng.uniform(-2, 2, 2)
        kind = rng.choice([TAKE, CLIMB, PUT, GO], p=[0.2, 0.05, 0.5, 0.25])
        holds = -1
        if kind == PUT or kind != TAKE and rng.random() < 0.7:
            holds = 0 if many == 1 or rng.random() < 0.8 else 1
            slider[7], falling[holds] = FIXED + holds, -1.0
            carry(slider, boxes, FIXED + holds)
            if not clear(boxes, FIXED + holds):
                continue
        if kind == TAKE or kind == CLIMB:
            block = 0 if kind == TAKE and (many == 1 or rng.random() < 0.7) else 1
            if block >= many or block == holds:
                continue
            where(boxes, block, spot)
            errand = [kind, block if kind == TAKE else holds, spot[0], spot[1] + (LOOSE if kind == CLIMB else 0), spot[2]]
        else:
            survey(boxes, int(slider[7]), heights)
            if rng.random() < 0.6:
                spot = button.copy()
                spot[1] = max(heights[grid(boxes, spot)], spot[1])
            elif not train_mover.spot_in(boxes, heights, 0.42, rng.random((30, 2)), False, spot):
                continue
            if not fits(boxes, int(slider[7]), *spot, 0.4):
                continue
            errand = [kind, holds, *spot]
        held = int(slider[7])
        here, end = under(boxes, held, *slider[:3], HALF), under(boxes, held, *errand[2:])
        if here != end and onward(boxes, held, here, end) < 0:
            continue
        return slider, boxes, falling, np.array(errand, dtype=float), button


def grid(boxes, spot):
    return tuple(min(GRID - 1, int((spot[k] / boxes[0, k + 3] + 1) / 2 * GRID)) for k in (0, 2))


def clear(boxes, block):
    top = boxes[block]
    return not any(b != block and all(top[k + 3] > boxes[b][k] + 1e-6 and top[k] < boxes[b][k + 3] - 1e-6 for k in range(3)) for b in range(len(boxes)))


def packed(rows):
    return [List(part) for part in zip(*rows)]


def draw(many, rng, share=0.6):
    return packed([draw_far(rng) if rng.random() < share else draw_errand(rng) for _ in range(many)])


def measure(net, tests):
    """Share done, for far errands of each kind and for near ones."""
    done = trials(net[None], *tests)[1][0]
    half = len(done) // 2
    kinds = np.array([errand[0] for errand in tests[3]])
    far, near = (" ".join(f"{done[part][kinds[part] == kind].mean():.2f}" for kind in range(4)) for part in (slice(half), slice(half, None)))
    return f"far {done[:half].mean():.3f} (take, climb, put, go {far}) | near {done[half:].mean():.3f} ({near})", float(done.mean())


def exam(many=1500):
    rng = np.random.default_rng(77)
    return packed([draw_far(rng) for _ in range(many)] + [draw_errand(rng) for _ in range(many)])


# The courses of Parkour, so that it does not forget them


@njit
def stroll(net, old, course, boxes, begin, last, every, views, wanted):
    """The run() of train_parkour_far.py, for legs. With old, a network of Parkour, keeps what these would do."""
    sliders, falling = np.zeros((1, 8)), np.zeros(0)
    s = sliders[0]
    s[0], s[2], s[6], s[7] = begin[0], begin[1], 1.0, -1.0
    seen, narrow, hidden, out, actions = np.zeros(SEEN), np.zeros(INPUTS), np.zeros(neurons(net)), np.zeros(OUTPUTS), np.zeros((1, 4))
    old_hidden, best = np.zeros(max(0, len(old) - 4) // (INPUTS + 5)), np.zeros(4)
    goal, after = np.zeros(5), np.zeros(2)
    visited = boxes.copy()
    target, total, onward = min(every, last), 0.0, 1
    for step in range(LIMIT):
        on = visit(s, visited, boxes)
        if on >= onward:
            total += 2 * (on + 1 - onward)
            onward = on + 1
        dx, dz = view(s, boxes, visited, falling, course, last, target, every, goal, after, narrow)
        seen[:42], seen[46:] = narrow[:42], narrow[42:]
        think(net, seen, hidden, out)
        if len(old):
            at = layer(old, 0, narrow, old_hidden)
            layer(old, at, old_hidden, best)
            views[step], wanted[step, :4] = seen, best
        aim(out[:4], dx, dz, actions[0])
        actions[0, 3] = 0
        x, z = course[min(onward, target), 0], course[min(onward, target), 2]
        before = np.sqrt((x - s[0]) ** 2 + (z - s[2]) ** 2)
        advance(sliders, boxes, len(boxes), falling, actions)
        total += before - np.sqrt((x - s[0]) ** 2 + (z - s[2]) ** 2)
        if lost(s, course, target, every):
            return total - 6, False, step + 1
        if touched(s, course, target):
            if target == last:
                return total + (LIMIT - step) * 0.2, True, step + 1
            target = min(target + every, last)
    return total, False, LIMIT


@njit(parallel=True)
def strolls(nets, old, courses, boxes, begins, lengths):
    """Returns the rewards, what was finished, and what the first network saw."""
    many, kept = len(courses), len(old) > 0
    result, steps = np.zeros((2, len(nets), many)), np.zeros(many, np.int64)
    views, wanted = np.zeros((many, LIMIT if kept else 0, SEEN)), np.zeros((many, LIMIT if kept else 0, OUTPUTS))
    for i in prange(len(nets) * many):
        n, c = i // many, i % many
        result[0, n, c], result[1, n, c], took = stroll(nets[n], old, courses[c], boxes[c], begins[c], lengths[c], EVERY[c % len(EVERY)], views[c], wanted[c])
        if n == 0:
            steps[c] = took
    return result[0], result[1], views, wanted, steps


NOBODY = np.zeros(0)


def jumps(net, many=300):
    """Share of the hardest courses finished, with a checkpoint every 1, 2, 3 and 5 platforms, and with only the finish."""
    done = strolls(net[None], NOBODY, *draw_courses([1.0] * many, np.random.default_rng(3)))[1][0]
    return " ".join(f"{done[n::len(EVERY)].mean():.2f}" for n in range(len(EVERY)))


# First step: copy the first legs


@njit
def lesson(net, old, slider, start_boxes, start_falling, errand, button, trust, seed, views, wanted):
    """The new legs play. Keeps what they see, and what the first ones would do. trust: how often these take over."""
    np.random.seed(seed)
    sliders, boxes, falling = np.zeros((1, HANDS)), start_boxes.copy(), start_falling.copy()
    sliders[0] = slider
    s, begun = sliders[0], slider[1]
    seen, hidden, out, action = np.zeros(SEEN), np.zeros(neurons(net)), np.zeros(OUTPUTS), np.zeros((1, OUTPUTS))
    old_hidden, best, near = np.zeros(neurons(old)), np.zeros(OUTPUTS), errand.copy()
    goal, after = np.zeros(5), np.zeros(2)
    helped = False
    for step in range(PATIENCE):
        if step % 20 == 0:
            helped = np.random.random() < trust
        if s[6] > 0:
            target_of(s, boxes, errand, near)
        way = observe(s, boxes, falling, near, button, goal, after, seen)
        think(old, seen, old_hidden, out)
        aim(out, way[0], way[1], best)
        size = max(1.0, np.sqrt(best[0] ** 2 + best[1] ** 2))
        px, pz = best[0] / size, best[1] / size
        final = near[0] == PUT
        old_way, old_out = way, out.copy()
        way = observe(s, boxes, falling, errand, button, goal, after, seen)
        dx, dz = way
        views[step] = seen
        wanted[step, 0], wanted[step, 1] = px * dx + pz * dz, pz * dx - px * dz
        wanted[step, 2] = 1.0 if best[2] > 0 else -1.0
        wanted[step, 3] = (1.0 if best[3] > 0 else -1.0) if final else 1.0
        wanted[step, 4], wanted[step, 5] = best[4] * dx + best[5] * dz, best[5] * dx - best[4] * dz
        wanted[step, 6] = best[6]
        think(net, seen, hidden, out)
        if helped:
            play(old_out, old_way, sliders, boxes, falling, action, near[0])
        else:
            play(out, way, sliders, boxes, falling, action, errand[0])
        if finished(s, boxes, falling, errand, begun) != 0:
            return step + 1
    return PATIENCE


@njit(parallel=True)
def lessons(net, old, sliders, boxes, falling, errands, buttons, trust, seed):
    many = len(errands)
    views, wanted, steps = np.zeros((many, PATIENCE, SEEN)), np.zeros((many, PATIENCE, OUTPUTS)), np.zeros(many, np.int64)
    for c in prange(many):
        steps[c] = lesson(net, old, sliders[c], boxes[c], falling[c], errands[c], buttons[c], trust, seed + c, views[c], wanted[c])
    return views, wanted, steps


def teach(old, name, start, parkour=None, rounds=200, many=300, batches=150, kept=900_000, seed=0):
    """start: the network to go on from, such as the one of Parkour, or its layers to start from nothing: 64 or 64x64.
    parkour: the network to keep copying on the courses, 60 for 300 errands."""
    rng = np.random.default_rng(seed)
    np.random.seed(seed)
    old = np.load(old)["weights"]
    parkour = np.load(parkour)["weights"] if parkour else NOBODY
    if start.endswith(".npz"):
        begin = adopt(np.load(start)["weights"])
        legs = Legs(*layers(begin))
        legs.load(begin)
    else:
        legs = Legs(start.count("x") + 1, int(start.split("x")[0]))
    adam = Adam(legs.parameters)
    views, wanted, at, full = np.zeros((kept, SEEN), np.float32), np.zeros((kept, OUTPUTS), np.float32), 0, 0
    tests = exam()
    print("first legs", measure(old, tests)[0], flush=True)
    begun = time.time()
    for turn in range(rounds + 1):
        net = legs.net()
        if turn % 10 == 0:
            text, score = measure(net, tests)
            print(f"teach {turn:4} | {text} | courses {jumps(net)} | {time.time() - begun:.0f}s", flush=True)
            np.savez(KEPT / f"taught-{name}-{turn:03}.npz", weights=net, score=score)
        found = lessons(net, old, *draw(many, rng), max(0.05, 1 - turn / 10), int(rng.integers(1 << 30)))
        found = list(zip(*found))
        if len(parkour):
            found += zip(*strolls(net[None], parkour, *draw_courses(rng.uniform(0.4, 1, 60), rng, 0.25))[2:])
        for seen, best, steps in found:
            place = (at + np.arange(steps)) % kept
            views[place], wanted[place] = seen[:steps], best[:steps]
            at, full = (at + steps) % kept, min(kept, full + steps)
        adam.lr = cosine_decay(turn, rounds, 0.003, 0.0001)
        for _ in range(batches):
            batch = rng.integers(full, size=2048)
            loss = mse_loss(Tensor(wanted[batch].astype(float)), legs(views[batch].astype(float)))
            adam.zero_grad()
            loss.backward()
            adam.step()


# Second step: evolution


def evolve(begin, name, generations=500, pairs=64, spread=0.025, rate=0.004, many=120, share=1.0, seed=0):
    """share: what the courses of Parkour count for, next to the errands in the rooms.
    Saves itself every 20 generations: the same command goes on from there."""
    kept = sorted(KEPT.glob(f"far-{name}-[0-9]*.npz"))
    first = int(kept[-1].stem[-5:]) if kept else 0
    rng = np.random.default_rng(seed + first)
    begin = adopt(np.load(kept[-1] if kept else begin)["weights"])
    shape = layers(begin)
    evolution = EvolutionStrategy(half(*shape), pairs, spread, rate, weight_decay=0, seed=seed + first)
    evolution.center.data[:] = genome(begin)
    evolution._draw()
    tests, begun = exam(), time.time()
    for generation in range(first, generations + 1):
        if generation % 20 == 0:
            net = whole(evolution.center.data, *shape)[0]
            text, score = measure(net, tests)
            print(f"evolve {generation:4} | {text} | courses {jumps(net)} | {time.time() - begun:.0f}s", flush=True)
            np.savez(KEPT / f"far-{name}-{generation:05}.npz", weights=net, score=score)
        evolution.optimizer.lr = cosine_decay(generation, generations, rate, rate / 5)
        nets = whole(evolution.genomes, *shape)
        grades = trials(nets, *draw(many, rng))[0].mean(1)
        courses = strolls(nets, NOBODY, *draw_courses(rng.uniform(0.6, 1, 40), rng, 0.25))[0].mean(1)
        evolution.step(grades / grades.std() + share * courses / courses.std())


if __name__ == "__main__":
    {"teach": teach, "evolve": evolve}[sys.argv[1]](*sys.argv[2:])
