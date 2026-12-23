"""Teaches the legs of Mover to run any errand in any room, by evolution, starting from what they learned with a given plan.

    python train_mover.py start.npy [seed] [head.npz]

Take this block, climb on that one, go there, put it down here: each attempt is one errand, in a room drawn at random. This is
EvolutionStrategy, in NeuroTrain. Which errand comes next is the work of the head: train_solver.py. With a head, half of the
errands are those it asks for, in the middle of its attempts.
"""

import sys
import time
from pathlib import Path

import numpy as np
from numba import njit, prange
from numba.typed import List

from brain import Linear, NeuralNetwork  # finds NeuroTrain, so it comes before the next ones
from Evolution import EvolutionStrategy
from games.blocks import LOOSE, MIRROR, SIGNS, TALL, carry
from games import mover_random
from games.mover import CLIMB, DATA, FIXED, GO, GRID, HANDS, OUTPUTS, PATIENCE, PUT, SEEN, TAKE, finished, fits, observe, play, shape, survey, where
from train_parkour import HIDDEN, think

KEPT = Path(__file__).resolve().parent / "history" / "mover"
PAIRS = HIDDEN // 2
MIRROR = np.r_[MIRROR, 42:46, [46 + 2 * ((16 - ray) % 16) + n for ray in range(16) for n in (0, 1)]]
SIGNS = np.r_[SIGNS, 1, -1, 1, 1, np.ones(32)]
TURNED = np.array([1, -1, 1, 1, 1, -1, 1])


# Rooms


def furnish(rng, half=5):
    """Platforms at random: some touch, some have a gap between them, some can only be reached from a loose block."""
    if rng.random() < 0.4:
        return climbing(rng, half)
    blocks = []
    heights = [0.8, 1.6, 2.4]
    for _ in range(rng.integers(1, 5)):
        wide, deep = rng.uniform(2, 5, 2) if rng.random() < 0.7 else (2 * half, rng.uniform(2, 4))
        x = rng.choice([-half, half - wide, rng.uniform(-half, half - wide)])
        z = rng.choice([-half, half - deep, rng.uniform(-half, half - deep)])
        blocks.append([x, 0, z, x + wide, heights[rng.choice(3, p=[0.35, 0.45, 0.2])], z + deep])
        if rng.random() < 0.5:
            blocks[-1] = [blocks[-1][k] for k in (2, 1, 0, 5, 4, 3)]
    if len(blocks) < 4 and rng.random() < 0.25:  # a wall with a way around
        end = rng.uniform(-1, 2)
        x = rng.uniform(-2, 2)
        blocks.append([x, 0, -half, x + 0.6, 2.4, end] if rng.random() < 0.5 else [-half, 0, x, end, 2.4, x + 0.6])
    return blocks


def climbing(rng, half):
    """Platforms along the walls, one after the other, often higher each time, sometimes with a gap to jump."""
    blocks, at, height = [], -half + rng.uniform(0, 3), 0
    turned = rng.integers(4)
    side = 0
    for _ in range(rng.integers(2, 5)):
        long, deep = rng.uniform(1.8, 4), rng.uniform(1.8, 3)
        height = min(3, max(1, height + rng.choice([1, 0, 2], p=[0.75, 0.15, 0.1])))
        if at + long > half:
            long = half - at
        if long < 1.5:  # around the corner
            side, at, long = side + 1, -half + deep, max(long, 2.0)
        box = np.array([[at, -half], [at + long, -half + deep]])
        for _ in range((side + turned) % 4):
            box = np.stack([-box[:, 1], box[:, 0]], 1)
        low, high = box.min(0), box.max(0)
        blocks.append([low[0], 0, low[1], high[0], 0.8 * height, high[1]])
        at += long + rng.choice([0, rng.uniform(0.6, 2)])
    return blocks


@njit
def spot_in(boxes, heights, half, tries, low, spot):
    """A free place for something this wide, among these random numbers. low: only on the floor."""
    wide, deep = boxes[0, 3], boxes[0, 5]
    for a, b in tries:
        i, j = int(a * GRID), int(b * GRID)
        y = heights[i, j]
        x, z = -wide + a * 2 * wide, -deep + b * 2 * deep
        if (not low or y == 0) and fits(boxes, -1, x, y, z, half):
            spot[0], spot[1], spot[2] = x, y, z
            return True
    return False


def draw_room(rng, helpers=None, button=True):
    """A closed room with platforms, and the start, the button and the loose blocks at random places. The first one is the cargo."""
    while True:
        stretch = rng.uniform([0.85, 0.8, 0.85], [1.2, 1.04, 1.2])
        count = 1 + (rng.choice(3, p=[0.25, 0.5, 0.25]) if helpers is None else helpers)
        boxes = shape(DATA["half"], furnish(rng), [[0, -99, 0]] * count, stretch)
        heights, spot = np.zeros((GRID, GRID)), np.zeros(3)
        found = True
        for n in range(count):
            survey(boxes, -1, heights)
            found = found and spot_in(boxes, heights, 0.5, rng.random((40, 2)), n > 0, spot)
            x, y, z = spot
            boxes[FIXED + n] = [x - LOOSE / 2, y, z - LOOSE / 2, x + LOOSE / 2, y + LOOSE, z + LOOSE / 2]
        survey(boxes, -1, heights)
        goal, start = np.zeros(3), np.zeros(3)
        found = found and spot_in(boxes, heights, 0.6, rng.random((40, 2)), False, goal)
        found = found and spot_in(boxes, heights, 0.4, rng.random((40, 2)), rng.random() < 0.7, start)
        if found and np.hypot(goal[0] - (boxes[FIXED, 0] + LOOSE / 2), goal[2] - (boxes[FIXED, 2] + LOOSE / 2)) > 1.5:
            return np.array([*start, 0, 0, 0, 1, -1, 0, TALL, 0]), boxes, goal


def draw_errand(rng):
    """A room, and one thing to do in it from wherever it is, sometimes already with a block in its hands."""
    if rng.random() < 0.4:
        return draw_hop(rng)
    while True:
        slider, boxes, button = mover_random.draw(rng.integers(7), rng, True) if rng.random() < 0.4 else draw_room(rng)
        many = len(boxes) - FIXED
        falling, spot = np.zeros(many), np.zeros(3)
        slider[[3, 5]] = rng.uniform(-3, 3, 2)
        kind = rng.choice([TAKE, CLIMB, PUT, GO], p=[0.1, 0.2, 0.55, 0.15])
        heights = np.zeros((GRID, GRID))
        if kind == PUT or kind != TAKE and rng.random() < 0.6:
            block = rng.integers(many)
            slider[7], falling[block] = FIXED + block, -1.0
            carry(slider, boxes, FIXED + block)
            x, y, z = slider[:3]
            others = [b for b in range(len(boxes)) if b != FIXED + block]
            top = boxes[FIXED + block]
            if any(all(top[k + 3] > boxes[b][k] + 1e-6 and top[k] < boxes[b][k + 3] - 1e-6 for k in range(3)) for b in others):
                continue
        held = int(slider[7])
        if kind == TAKE or kind == CLIMB:
            free = [b for b in range(many) if FIXED + b != held]
            if not free:
                continue
            block = rng.choice(free)
            where(boxes, block, spot)
            errand = [kind, block if kind == TAKE else held - FIXED if held >= 0 else -1, *spot]
            errand[3] += LOOSE if kind == CLIMB else 0
        else:
            survey(boxes, held, heights)
            wide, deep = boxes[0, 3], boxes[0, 5]
            at = np.clip((slider[[0, 2]] + rng.uniform(-4, 4, 2)) / (2 * np.array([wide, deep])) + 0.5, 0, 0.999)
            if not spot_in(boxes, heights, 0.42, at[None], False, spot):
                continue
            errand = [kind, held - FIXED if held >= 0 else -1, *spot]
        # Out of reach, or next to a step that makes it possible: half of the climbs to a platform get one.
        rise = errand[3] - slider[1]
        if rise > 0.9 and kind != CLIMB and rng.random() < 0.9:
            continue
        return slider, boxes, falling, np.array(errand, dtype=float), button


def draw_hop(rng):
    """One jump of a puzzle, most of the time with the green block in its hands."""
    blocks, loose, start, end = mover_random.hop(rng, rng.choice([1, 2, 3, 4, 6], p=[0.05, 0.15, 0.5, 0.15, 0.15]))
    boxes = shape(DATA["half"], blocks, [[0, -90, 0], *loose])
    slider, falling = np.array([*start, 0, 0, 0, 1, -1, 0, TALL, 0]), np.zeros(1 + len(loose))
    holds = rng.random() < 0.8
    if holds:
        slider[7], falling[0] = FIXED, -1.0
        carry(slider, boxes, FIXED)
    return slider, boxes, falling, np.array([GO, 0 if holds else -1, *end]), end


# Attempts


@njit
def neurons(net):
    """How many hidden neurons this network has."""
    return (len(net) - OUTPUTS) // (SEEN + 1 + OUTPUTS)


@njit
def run(net, slider, start_boxes, start_falling, errand, button, patience=PATIENCE):
    """One errand. Returns its grade, if it is done, and the decisions it took."""
    sliders, boxes, falling = np.zeros((1, HANDS)), start_boxes.copy(), start_falling.copy()
    sliders[0] = slider
    s, begun = sliders[0], slider[1]
    seen, hidden, out, action = np.zeros(SEEN), np.zeros(neurons(net)), np.zeros(OUTPUTS), np.zeros((1, OUTPUTS))
    goal, after = np.zeros(5), np.zeros(2)
    first = np.sqrt((s[0] - errand[2]) ** 2 + (s[1] - errand[3]) ** 2 + (s[2] - errand[4]) ** 2) + 1
    far, close = first, 0.0
    for step in range(patience):
        way = observe(s, boxes, falling, errand, button, goal, after, seen)
        think(net, seen, hidden, out)
        play(out, way, sliders, boxes, falling, action, errand[0])
        over = finished(s, boxes, falling, errand, begun)
        if over == 1:
            return 1.0 + 0.3 * (1 - (step + 1) / patience), True, step + 1
        x, y, z = s[0], s[1], s[2]
        if errand[0] == PUT:
            o = boxes[FIXED + int(errand[1])]
            x, z = (o[0] + o[3]) / 2, (o[2] + o[5]) / 2
            if s[7] < 0:
                y = o[1]
        far = np.sqrt((x - errand[2]) ** 2 + (y - errand[3]) ** 2 + (z - errand[4]) ** 2)
        close += max(0.0, 1 - far / first) / patience
        if over == -1:
            if errand[0] == PUT and s[7] < 0:  # letting go close to the right place is worth more than never daring
                return 0.1 + 0.8 * max(0.0, 1 - far), False, step + 1
            if errand[0] == GO:  # a jump that falls short is worth more than waiting at the edge
                return 0.5 * max(0.0, 1 - far / first), False, step + 1
            return 0.3 * max(0.0, 1 - far / first) - 0.2, False, step + 1
    return 0.5 * close, False, patience


@njit(parallel=True)
def trials(nets, sliders, boxes, falling, errands, buttons):
    many = len(errands)
    grades, done, steps = np.zeros((len(nets), many)), np.zeros((len(nets), many)), np.zeros((len(nets), many))
    for i in prange(len(nets) * many):
        n, r = i // many, i % many
        grades[n, r], done[n, r], steps[n, r] = run(nets[n], sliders[r], boxes[r], falling[r], errands[r], buttons[r])
    return grades, done, steps


def asked(legs, head, rng, attempts=300):
    """What the head asks for in rooms at random, when a jump could do it."""
    from train_solver import attempts as solve, rooms

    drawn = [draw_room(rng) for _ in range(attempts)]
    views, _, ends, (sliders, boxes, errands) = solve(legs, head, *rooms(drawn), 0.15, int(rng.integers(1 << 30)), 1)
    found = []
    for r, (_, start, button) in enumerate(drawn):
        for n in range(int(ends[r, 0])):
            if views[r, n, 8] < 0.9:
                falling = np.zeros(len(start) - FIXED)
                if sliders[r, n, 7] >= 0:
                    falling[int(sliders[r, n, 7]) - FIXED] = -1
                found.append((sliders[r, n], boxes[r, n, :len(start)].copy(), falling, errands[r, n], button))
    return found


def draw(many, rng, found=()):
    rows = [found[rng.integers(len(found))] if len(found) and n % 2 else draw_errand(rng) for n in range(many)]
    lists = [List(), List(), List(), List(), List()]
    for row in rows:
        for part, value in zip(lists, row):
            part.append(value)
    return lists


# The network: the second half of its neurons is the mirror image of the first, as in train_parkour.py.


def half():
    return NeuralNetwork([Linear(SEEN, PAIRS), Linear(PAIRS, OUTPUTS)])


def whole(genomes):
    genomes = np.atleast_2d(genomes)
    first = genomes[:, :(SEEN + 1) * PAIRS].reshape(-1, SEEN + 1, PAIRS).transpose(0, 2, 1)
    second = genomes[:, (SEEN + 1) * PAIRS:].reshape(-1, PAIRS + 1, OUTPUTS).transpose(0, 2, 1).copy()
    second[:, TURNED < 0, -1] = 0  # no favorite side
    other = first[:, :, np.r_[MIRROR, SEEN]] * np.r_[SIGNS, 1]
    end = np.concatenate([second[:, :, :-1], second[:, :, :-1] * TURNED[:, None], second[:, :, -1:]], 2)
    return np.concatenate([part.reshape(len(genomes), -1) for part in (first, other, end)], 1)


def genome_of(net, seen=SEEN, outputs=OUTPUTS):
    """The other way around: what to evolve, from a whole network, even one that had no hands yet."""
    first = np.zeros((PAIRS, SEEN + 1))
    old = net[:(seen + 1) * PAIRS].reshape(PAIRS, seen + 1)
    first[:, :seen], first[:, -1] = old[:, :-1], old[:, -1]
    end = np.zeros((OUTPUTS, PAIRS + 1))
    end[:outputs] = net[(seen + 1) * HIDDEN:].reshape(outputs, HIDDEN + 1)[:, np.r_[:PAIRS, HIDDEN]]
    return np.concatenate([first.T.ravel(), end.T.ravel()])


def measure(net, tests):
    _, done, steps = trials(net[None], *tests)
    kinds = np.array([errand[0] for errand in tests[3]])
    return [float(done[0][kinds == kind].mean()) for kind in range(4)], float(steps[0][done[0] > 0].mean())


def train(origin, seed=0, head=None, generations=1000, pairs=64, many=96, log=20):
    rng = np.random.default_rng(seed)
    start = np.load(origin)
    start = start["weights"] if origin.endswith("z") else start if start.ndim == 1 else start[0]
    evolution = EvolutionStrategy(half, pairs, 0.06, 0.02, weight_decay=0.002, seed=seed)
    evolution.center.data = genome_of(start, *{1508: (42, 4), 1703: (45, 7), 1735: (46, 7)}.get(len(start), ()))
    evolution._draw()
    tests = draw(3000, np.random.default_rng(99))
    hops = [draw_hop(np.random.default_rng(n)) for n in range(2000)]
    hops = [List(part) for part in zip(*hops)]
    if head is not None:
        head = np.load(head)["weights"]
        hard = asked(whole(evolution.center.data)[0], head, np.random.default_rng(98))
        hard = draw(3000, np.random.default_rng(97), hard)
    KEPT.mkdir(parents=True, exist_ok=True)
    found = ()
    begun = time.time()
    for generation in range(generations + 1):
        for share, spread, lr in ((0.4, 0.04, 0.012), (0.75, 0.025, 0.005)):
            if generation == int(generations * share):
                evolution.spread, evolution.optimizer.lr = spread, lr
        if generation % log == 0:
            net = whole(evolution.center.data)[0]
            done, steps = measure(net, tests)
            print(f"{seed} {generation:5} | take {done[0]:.2f} climb {done[1]:.2f} put {done[2]:.2f} go {done[3]:.2f} | hops {trials(net[None], *hops)[1].mean():.2f} | {steps / 20:.2f} s | {time.time() - begun:.0f}s", flush=True)
            if head is not None:
                done, steps = measure(net, hard)
                print(f"        asked: take {done[0]:.2f} climb {done[1]:.2f} put {done[2]:.2f} go {done[3]:.2f} | {steps / 20:.2f} s", flush=True)
            np.savez(KEPT / f"legs-{seed}-{generation:05}.npz", weights=net, done=done, steps=steps)
        if head is not None and generation % 25 == 0:
            found = asked(whole(evolution.center.data)[0], head, rng)
        grades = trials(whole(evolution.genomes), *draw(many, rng, found))[0]
        evolution.step(grades.mean(1))


if __name__ == "__main__":
    train(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 0, sys.argv[3] if len(sys.argv) > 3 else None)
