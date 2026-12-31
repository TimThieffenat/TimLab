"""Mover with a single network: twenty times a second, it sees the room and moves the cube. It finds the plan by itself.

    python train_mover_one.py teach parkour.npz name [rounds seed]             # starts from a network of Parkour and copies the older AI: 7 minutes
    python train_mover_one.py evolve taught.npz name [generations seed]        # then goes on alone, by evolution: 35 minutes
    python train_mover_one.py measure a.npz b.npz          # on 3,500 rooms it never saw, and on the courses
    python train_mover_one.py publish name                 # writes the files of the website

The older AI has two networks: a head that chooses errands (train_solver.py), and legs that run them (train_mover_far.py). The
new one first plays, and at each decision copies what they would do. Then evolution takes over, and the only reward is the
button. In both steps the network also keeps practicing the courses of Parkour and errands in the rooms, with all the numbers of
watch() at 0: Cat and Mouse starts from what it knows then.
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
from numba import njit, prange
from numba.typed import List

from brain import Tensor  # finds NeuroTrain, so it comes before the next ones
from Core.loss import mse_loss
from Core.optimizer import Adam, cosine_decay
from Evolution import EvolutionStrategy
from games import mover_random
from games.blocks import LOOSE, advance, aim, carry
from games.mover import (CHOICES, DATA, FEATURES, FIXED, GO, GRID, HANDS, MORE, NAMES, OUTPUTS, PUT, SEEN, TAKE, build, choices,
                         finished, fits, observe, pressed, under, watch, ways, weigh, where)  # fmt: skip
from legs import Legs, adopt, genome, half, layers, matrices, neurons, think, whole
from train_mover import draw_room, trials
from train_mover_far import NOBODY, clear, draw_courses, draw_far, jumps, packed, strolls
from train_mover_far import lessons as walks
from train_solver import KEPT, LATER, LIMIT, WIDTH, exam, exported, rate, rooms

ALL = SEEN + MORE
OLDER = "far-e64-00500", "head-parkour-64-00300"  # the AI with two networks
STILL = 40  # decisions without moving: it never will again


# The room, for a network alone


@njit
def attempt(net, slider, start_boxes, start_falling, button, limit):
    """Returns the decisions, and if the button is pressed."""
    sliders, boxes, falling = np.zeros((1, HANDS)), start_boxes.copy(), start_falling.copy()
    sliders[0] = slider
    s, still = sliders[0], 0
    seen, hidden, out, action = np.zeros(ALL), np.zeros(neurons(net, ALL)), np.zeros(OUTPUTS), np.zeros((1, OUTPUTS))
    goal, after = np.zeros(5), np.zeros(2)
    for step in range(limit):
        dx, dz = watch(s, boxes, falling, button, goal, after, seen)
        think(net, seen, hidden, out)
        aim(out, dx, dz, action[0])
        advance(sliders, boxes, FIXED, falling, action)
        if pressed(boxes, falling, button):
            return step + 1, True
        still = still + 1 if abs(s[3]) + abs(s[5]) < 0.05 and s[6] > 0 else 0
        if still > STILL:
            break
    return limit, False


@njit(parallel=True)
def attempts(nets, sliders, boxes, falling, buttons, limit):
    many = len(sliders)
    steps, won = np.zeros((len(nets), many)), np.zeros((len(nets), many))
    for i in prange(len(nets) * many):
        n, r = i // many, i % many
        steps[n, r], won[n, r] = attempt(nets[n], sliders[r], boxes[r], falling[r], buttons[r], limit)
    return steps, won


def solved(net, tests):
    """The share of rooms solved, for each kind, and the seconds it takes."""
    sliders, boxes, buttons = tests
    steps, won = attempts(net[None], sliders, boxes, List([np.zeros(len(b) - FIXED) for b in boxes]), buttons, LIMIT)
    return won[0].reshape(len(NAMES), -1).mean(1), steps[won > 0].mean() / 20 if won.any() else 0.0


# The older AI, for the lessons


@njit
def decide(head, s, boxes, button, failed, heights, errands, views, one, two, errand):
    """What the head chooses. Of all the places where the gray block would be just as useful, the one on the shortest way to the
    green block or to the button that it helps to reach: easier to copy, since the network sees in which direction they are.
    Returns 1 if it is for the green block, 2 for the button, 0 for anything else than putting it down."""
    count = choices(s, boxes, button, heights, errands)
    weigh(s, boxes, button, errands, count, failed, views)
    best, top = 0, -1e9
    for c in range(count):
        mark = rate(head, views[c], one, two)
        if mark > top:
            best, top = c, mark
    aid = 0
    if errands[best, 0] == PUT and errands[best, 1] == 1:
        spot, rises = np.zeros(3), np.zeros((len(boxes), len(boxes)))
        ways(boxes, int(s[7]), rises)
        where(boxes, 0, spot)
        aid = 1 if rises[0, under(boxes, int(s[7]), spot[0], spot[1], spot[2])] > 0.5 else 2
        good, end = views[best].copy(), 15 if aid == 1 else 10  # how far from there the green block, or the button, is
        for c in range(count):
            useful = errands[c, 0] == PUT and views[c, 11] <= good[11] + 0.01 and views[c, 16] <= good[16] + 0.01
            if useful and views[c, 7] + views[c, end] < views[best, 7] + views[best, end]:
                best = c
    errand[:] = errands[best]
    return aid


@njit
def lesson(net, legs, head, slider, start_boxes, button, trust, limit, seed, views, wanted, last, room):
    """The new network plays. Keeps what it sees and what the older AI would do. trust: how often this one takes over. At the end,
    last and room say where things are. Returns the decisions, and if the button is pressed."""
    np.random.seed(seed % (1 << 30))
    sliders, boxes, falling = np.zeros((1, HANDS)), start_boxes.copy(), np.zeros(len(start_boxes) - FIXED)
    sliders[0] = slider
    s, begun = sliders[0], slider[1]
    if s[7] >= 0:
        falling[int(s[7]) - FIXED] = -1.0
    seen, hidden, out, action = np.zeros(ALL), np.zeros(neurons(net, ALL)), np.zeros(OUTPUTS), np.zeros((1, OUTPUTS))
    old_seen, old_hidden, best = np.zeros(SEEN), np.zeros(neurons(legs)), np.zeros(OUTPUTS)
    goal, after, heights = np.zeros(5), np.zeros(2), np.zeros((GRID, GRID))
    errands, choice = np.zeros((CHOICES, 5)), np.zeros((CHOICES, FEATURES))
    one, two, errand, failed = np.zeros(WIDTH), np.zeros(WIDTH), np.zeros(5), np.array([-1.0, 0, 0, 0, 0])
    age, over, aid, leads, still = 0, 1, 0, False, 0
    for step in range(limit):
        if step % 20 == 0:
            leads = np.random.random() < trust
        if over != 0 or age >= 20:  # the head thinks again every second, since the new network goes its own way
            if over == -1:
                failed[:] = errand
            elif over == 1:
                failed[0] = -1.0
            aid = decide(head, s, boxes, button, failed, heights, errands, choice, one, two, errand)
            age, begun = 0, s[1]
        age += 1
        dx, dz = observe(s, boxes, falling, errand, button, goal, after, old_seen)
        think(legs, old_seen, old_hidden, out)
        aim(out, dx, dz, best)
        if errand[0] != PUT:
            best[3] = 1.0 if errand[0] == TAKE or s[7] >= 0 else -1.0
        dx, dz = watch(s, boxes, falling, button, goal, after, seen)
        if aid and s[7] == FIXED + 1 and seen[SEEN + 7 + aid] > 0.5 and max(abs(s[8]), abs(s[10])) > 0.72:
            best[3] = -1.0  # it can be a step right here: no need to look for a better place
        if len(views):
            size = max(1.0, np.sqrt(best[0] ** 2 + best[1] ** 2))
            px, pz = best[0] / size, best[1] / size
            views[step] = seen
            wanted[step, 0], wanted[step, 1] = px * dx + pz * dz, pz * dx - px * dz
            wanted[step, 2], wanted[step, 3] = 1.0 if best[2] > 0 else -1.0, 1.0 if best[3] > 0 else -1.0
            wanted[step, 4], wanted[step, 5], wanted[step, 6] = best[4] * dx + best[5] * dz, best[5] * dx - best[4] * dz, best[6]
        if leads:
            action[0] = best
        else:
            think(net, seen, hidden, out)
            aim(out, dx, dz, action[0])
        advance(sliders, boxes, FIXED, falling, action)
        if pressed(boxes, falling, button):
            return step + 1, True
        still = still + 1 if abs(s[3]) + abs(s[5]) < 0.2 and s[6] > 0 else 0
        if len(views) and still > 60:  # nothing more to learn there
            return step + 1, False
        over = finished(s, boxes, falling, errand, begun)
    last[:], room[:len(boxes)] = s, boxes
    return limit, False


@njit(parallel=True)
def lessons(net, legs, head, sliders, boxes, buttons, trust, limits, seed, keep):
    """keep: how many decisions of each room to keep. Returns what it saw, what it should have done, and the state at the end."""
    many = len(sliders)
    views, wanted = np.zeros((many, keep, ALL), np.float32), np.zeros((many, keep, OUTPUTS), np.float32)
    steps, won, last, room = np.zeros(many, np.int64), np.zeros(many), np.zeros((many, HANDS)), np.zeros((many, FIXED + 3, 6))
    for r in prange(many):
        steps[r], won[r] = lesson(net, legs, head, sliders[r], boxes[r], buttons[r], trust, int(limits[r]), seed + 7919 * int(r), views[r], wanted[r], last[r], room[r])
    return views, wanted, steps, won, last, room


# Where the attempts begin


def anywhere(rng, many, chance):
    """Rooms where the cube and the blocks are at any place, sometimes with one in its hands."""
    found = []
    while len(found) < many:
        free = rng.random() < 0.6
        slider, boxes, button = mover_random.draw(rng.choice(len(NAMES), p=chance), rng, free)
        falling = np.zeros(len(boxes) - FIXED)
        if free and len(falling) > 1 and rng.random() < 0.5:  # the gray block next to a platform
            platform = boxes[5 + rng.integers(sum(boxes[5:FIXED, 4] > 0))]
            side, away = rng.integers(4), LOOSE / 2 + rng.uniform(0, 0.6)
            x, z = rng.uniform(platform[0], platform[3]), rng.uniform(platform[2], platform[5])
            x, z = ((platform[0] - away, z), (platform[3] + away, z), (x, platform[2] - away), (x, platform[5] + away))[side]
            if not fits(boxes, FIXED + 1, x, 0.0, z, LOOSE / 2) or max(abs(slider[0] - x), abs(slider[2] - z)) < 0.75:
                continue
            boxes[FIXED + 1] = [x - LOOSE / 2, 0, z - LOOSE / 2, x + LOOSE / 2, LOOSE, z + LOOSE / 2]
        if free and rng.random() < 0.5:
            held = rng.integers(len(falling))
            slider[7], falling[held] = FIXED + held, -1.0
            carry(slider, boxes, FIXED + held)
            if not clear(boxes, FIXED + held):
                continue
        found.append((slider, boxes, falling, button))
    return found


def midway(rng, many, chance, older):
    """Rooms, half of them in the middle of the work, where the older AI was at that time."""
    drawn = rooms([draw_room(rng) if rng.random() < 0.05 else mover_random.draw(rng.choice(len(NAMES), p=chance), rng) for _ in range(many)])
    moments = np.where(rng.random(many) < 0.5, rng.integers(0, 200, many), 0)
    *_, won, last, room = lessons(np.zeros((ALL + 1 + OUTPUTS) * 2 + OUTPUTS), *older, *drawn, 1.0, moments, int(rng.integers(1 << 30)), 0)
    found = []
    for r in range(many):
        if not won[r]:
            boxes = room[r, :len(drawn[1][r])].copy()
            found.append((last[r].copy(), boxes, np.where(np.arange(len(boxes) - FIXED) == last[r, 7] - FIXED, -1.0, 0.0), drawn[2][r]))
    return found


# What it must not forget


def widen(net):
    """Legs as a single network, that does not use what it sees more."""
    first, *rest = matrices(net)
    return np.concatenate([part.ravel() for part in (np.insert(first, [SEEN] * MORE, 0, axis=1), *rest)])


def cut(net):
    """The opposite: legs from a single network, as if watch() had nothing to add. This is what Cat and Mouse starts from."""
    first, *rest = matrices(net, ALL)
    return np.concatenate([part.ravel() for part in (np.delete(first, np.s_[SEEN:ALL], 1), *rest)])


def walk(rng, many):
    """Places to go to, any number of jumps away."""
    found = []
    while len(found) < many:
        drawn = draw_far(rng)
        if drawn[3][0] == GO:
            found.append(drawn)
    return packed(found)


def basics(net, places):
    return f"goes there {trials(cut(net)[None], *places)[1].mean():.2f} | courses {jumps(cut(net))}"


def report(name, step, net, tests, places, begun):
    won, seconds = solved(net, tests)
    text = f"{name} {step:4} | {won.mean():.3f} | " + " ".join(f"{share:.2f}" for share in won) + f" | {seconds:.1f} s"
    print(text + (f" | {basics(net, places)}" if step % 50 == 0 else "") + f" | {time.time() - begun:.0f}s", flush=True)
    np.savez(KEPT / f"one-{name}-{step:05}.npz", weights=net, won=won)
    return won


def older_ai():
    return [np.load(KEPT / f"{name}.npz")["weights"] for name in OLDER]


# First step: copy the older AI


def teach(start, name, rounds=100, seed=0, many=250, batches=250, kept=1_500_000, rate=0.002, trust=0.3):
    rounds, seed = int(rounds), int(seed)
    rng = np.random.default_rng(seed)
    np.random.seed(seed)
    parkour, older = np.load(start)["weights"], older_ai()
    begin = widen(adopt(parkour))
    network = Legs(*layers(begin, ALL), ALL)
    network.load(begin)
    adam = Adam(network.parameters)
    views, wanted, at, full = np.zeros((kept, ALL), np.float32), np.zeros((kept, OUTPUTS), np.float32), 0, 0
    tests, places, begun = exam(60, np.random.default_rng(7)), walk(np.random.default_rng(8), 300), time.time()
    for turn in range(rounds + 1):
        net = network.net()
        if turn % 10 == 0:
            chance = 1.2 - report(f"taught-{name}", turn, net, tests, places, begun)
            chance /= chance.sum()
        lead = max(trust, 1 - turn / 10)
        drawn = [draw_room(rng) if rng.random() < 0.1 else mover_random.draw(rng.choice(len(NAMES), p=chance), rng) for _ in range(many // 2)]
        drawn += [(slider, boxes, button) for slider, boxes, _, button in anywhere(rng, many - many // 2, chance)]
        found = [*zip(*lessons(net, *older, *rooms(drawn), lead, np.full(many, 400), int(rng.integers(1 << 30)), 400)[:3])]
        found += zip(*strolls(cut(net)[None], parkour, *draw_courses(rng.uniform(0.4, 1, 120), rng, 0.25))[2:])
        found += zip(*walks(cut(net), older[0], *walk(rng, 300), lead, int(rng.integers(1 << 30))))
        for seen, best, steps in found:
            drops = (seen[:steps, 4] > 0) & (best[:steps, 3] < 0)  # one moment in a hundred, that decides of all the rest
            rows = np.repeat(np.arange(steps), 1 + 9 * drops)
            place = (at + np.arange(len(rows))) % kept
            views[place], wanted[place] = 0, best[rows]
            views[place, :seen.shape[1]] = seen[rows]
            at, full = (at + len(rows)) % kept, min(kept, full + len(rows))
        adam.lr = cosine_decay(turn, rounds, rate, rate / 30)
        for _ in range(batches):
            batch = rng.integers(full, size=2048)
            loss = mse_loss(Tensor(wanted[batch].astype(float)), network(views[batch].astype(float)))
            adam.zero_grad()
            loss.backward()
            adam.step()


# Second step: evolution


def evolve(start, name, generations=500, seed=0, pairs=64, spread=0.025, rate=0.006, many=60, limit=300, share=0.8):
    """share: what the errands count for, next to the rooms, and the courses too.
    Saves itself every 10 generations: the same command goes on from there."""
    generations, seed, share = int(generations), int(seed), float(share)
    kept = sorted(KEPT.glob(f"one-{name}-[0-9]*.npz"))
    first = int(kept[-1].stem[-5:]) if kept else 0
    rng = np.random.default_rng([seed, first])
    begin, older = np.load(kept[-1] if kept else start)["weights"], older_ai()
    shape = *layers(begin, ALL), ALL
    evolution = EvolutionStrategy(half(*shape), pairs, spread, rate, weight_decay=0, seed=seed * 10_000 + first)
    evolution.center.data[:] = genome(begin, ALL)
    evolution._draw()
    tests, places, begun = exam(60, np.random.default_rng(7)), walk(np.random.default_rng(8), 300), time.time()
    for generation in range(first, generations + 1):
        if generation % 10 == 0:
            won = report(name, generation, whole(evolution.center.data, *shape)[0], tests, places, begun)
            chance = 1.05 - won  # more often what it fails
            chance /= chance.sum()
        evolution.optimizer.lr = cosine_decay(generation, generations, rate, rate / 5)
        nets = whole(evolution.genomes, *shape)
        begins = midway(rng, many * 2 // 3, chance, older) + anywhere(rng, many // 3, chance)  # and where the older AI never goes
        steps, done = attempts(nets, *packed(begins), limit)
        grades = [(1, (done * LATER**steps).mean(1))]
        if share:
            simple = np.array([cut(net) for net in nets])
            grades.append((share, trials(simple, *walk(rng, 30))[0].mean(1)))
            grades.append((share, strolls(simple, NOBODY, *draw_courses(rng.uniform(0.6, 1, 30), rng, 0.25))[0].mean(1)))
        evolution.step(sum(part * grade / (grade.std() + 1e-9) for part, grade in grades))


def measure(*files):
    tests, places = exam(2000, np.random.default_rng(77)), walk(np.random.default_rng(9), 1000)
    for file in files:
        net = np.load(file)["weights"]
        won, seconds = solved(net, tests)
        print(file, f"{100 * won.mean():.1f}%", dict(zip(NAMES, (100 * won).round(1).tolist())), f"{seconds:.1f} s |", basics(net, places), flush=True)


# For the website


def record(net, stretches=((1, 1, 1), (-1.1, 0.9, 0.9))):
    """Attempts in every room, for tests/mover.test.js: it replays them, and must find the same numbers."""
    games = []
    for n, room in enumerate(DATA["rooms"]):
        for stretch in stretches:
            slider, boxes, button = build(room, stretch)
            sliders, falling = np.zeros((1, HANDS)), np.zeros(len(boxes) - FIXED)
            sliders[0, :len(slider)] = slider
            seen, hidden, out, action = np.zeros(ALL), np.zeros(neurons(net, ALL)), np.zeros(OUTPUTS), np.zeros((1, OUTPUTS))
            goal, after, saw, outs = np.zeros(5), np.zeros(2), [], []
            while len(outs) < 400 and not pressed(boxes, falling, button):
                dx, dz = watch(sliders[0], boxes, falling, button, goal, after, seen)
                if len(outs) % 10 == 0:
                    saw.append(seen.tolist())
                think(net, seen, hidden, out)
                out = np.round(out, 2)
                outs.append(out.tolist())
                aim(out, dx, dz, action[0])
                advance(sliders, boxes, FIXED, falling, action)
            games.append({"room": n, "stretch": stretch, "seen": saw, "outs": outs, "slider": sliders[0].tolist(), "boxes": boxes[FIXED:].tolist()})
    return games


def publish(name, *steps, site="../site"):
    """steps: the generations that the visitor can choose. The curve starts with the lessons, at the generation 0 of evolution."""
    tests, stages = exam(2000, np.random.default_rng(77)), []
    for step in map(int, steps):
        net = np.round(np.load(KEPT / f"one-{name}-{step:05}.npz")["weights"], 3)
        won, seconds = solved(net, tests)
        print(name, step, dict(zip(NAMES, won.round(3).tolist())), f"{seconds:.1f} s", flush=True)
        stages.append({"generations": step, "won": [round(100 * share) for share in won], "model": exported((ALL, layers(net, ALL)[1], OUTPUTS), net, "tanh", last=True)})
    curve = [np.load(file) for file in sorted(KEPT.glob(f"one-{name}-[0-9]*.npz")) if int(file.stem[-5:]) <= int(steps[-1])]
    history = [{"generations": 10 * n, "won": [round(100 * float(share)) for share in file["won"]]} for n, file in enumerate(curve)]
    for path, content in {"src/data/timelines/mover.json": stages, "src/data/history/mover.json": history, "tests/mover-games.json": record(net)}.items():
        (Path(site) / path).write_text(json.dumps(content), encoding="utf-8")


if __name__ == "__main__":
    {"teach": teach, "evolve": evolve, "measure": measure, "publish": publish}[sys.argv[1]](*sys.argv[2:])
