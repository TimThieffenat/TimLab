"""Teaches the head of Mover to find by itself how to bring the green block to the button.

    python train_solver.py legs.npy [seed] [head.npz]

This is deep Q-learning, with NeuroTrain. The head gives a mark to everything it could do now, and does what has the best
mark. The only reward comes when the button is pressed, and counts less the later it comes. Nothing says that a block can be
a step: at first the head tries things at random, and the marks spread back from the button. Every room is new, drawn at
random: easy ones first, with a wall, then a step, gaps, stairs, and in the end those with two blocks.
"""

import copy
import json
import sys
import time
from pathlib import Path

import numpy as np
from numba import njit, prange
from numba.typed import List

from brain import Linear, NeuralNetwork, Tensor, relu  # finds NeuroTrain, so it comes before the next ones
from Core.loss import mse_loss
from Core.optimizer import Adam
from games import mover_random
from games.mover import CHOICES, DATA, FEATURES, FIXED, GRID, HANDS, NAMES, OUTPUTS, PATIENCE, SEEN, build, choices, finished, observe, play, pressed, weigh
from legs import layers, neurons, think
from train_mover import draw_room

KEPT = Path(__file__).resolve().parent / "history" / "mover"
LIMIT = 900  # decisions: 45 seconds
LATER = 0.997  # what a reward loses for each decision before it
TRACE = 0.8  # how much a mark trusts what really came next, rather than the next mark
WIDTH = 48
LONGEST = 40  # errands
READY = 0.7  # rooms solved, of the hardest kind so far, before the next kind
WAIT = 40  # or this many iterations


@njit
def rate(head, view, one, two):
    """The mark of one choice: a network with two hidden layers, relu."""
    at = 0
    for values, result in ((view, one), (one, two)):
        for j in range(len(result)):
            total = head[at + len(values)]
            for i in range(len(values)):
                total += head[at + i] * values[i]
            result[j] = max(0.0, total)
            at += len(values) + 1
    total = head[at + len(two)]
    for i in range(len(two)):
        total += head[at + i] * two[i]
    return total


@njit
def attempt(legs, head, slider, start_boxes, button, explore, seed, views_kept, notes, sliders_kept, boxes_kept, errands_kept):
    """One room. Keeps for each errand what the head saw of it, and in notes: its decisions, the best mark then, if it was the
    best choice, and what it was. Returns the errands, the decisions, and if the button is pressed."""
    np.random.seed(seed % (1 << 30))
    sliders, boxes, falling = np.zeros((1, HANDS)), start_boxes.copy(), np.zeros(len(start_boxes) - FIXED)
    sliders[0] = slider
    s = sliders[0]
    seen, hidden, out, action = np.zeros(SEEN), np.zeros(neurons(legs)), np.zeros(OUTPUTS), np.zeros((1, OUTPUTS))
    goal, after, heights = np.zeros(5), np.zeros(2), np.zeros((GRID, GRID))
    errands, views = np.zeros((CHOICES, 5)), np.zeros((CHOICES, FEATURES))
    one, two = np.zeros(WIDTH), np.zeros(WIDTH)
    total, failed = 0, np.array([-1.0, 0, 0, 0, 0])
    for n in range(LONGEST):
        count = choices(s, boxes, button, heights, errands)
        if explore > 0:  # practice with a third of the places, always others: three times as fast, and it tries more of them
            kept = 0
            for c in range(count):
                if c < 6 or np.random.random() < 0.33:
                    errands[kept] = errands[c]
                    kept += 1
            count = kept
        weigh(s, boxes, button, errands, count, failed, views)
        best, top = 0, -1e9
        for c in range(count):
            mark = rate(head, views[c], one, two)
            if mark > top:
                best, top = c, mark
        chosen = best
        if np.random.random() < explore:  # a kind of errand first: there are many places to go, and few blocks to take
            kind = np.random.randint(4)
            while not (errands[:count, 0] == kind).any():
                kind = np.random.randint(4)
            while True:
                chosen = np.random.randint(count)
                if errands[chosen, 0] == kind:
                    break
        views_kept[n] = views[chosen]
        errand, begun, steps, won = errands[chosen].copy(), s[1], 0, False
        if len(sliders_kept):
            sliders_kept[n], boxes_kept[n, :len(boxes)], errands_kept[n] = s, boxes, errand
        failed[0] = errand[0]
        failed[1:] = errand[1:]
        while steps < PATIENCE:
            way = observe(s, boxes, falling, errand, button, goal, after, seen)
            think(legs, seen, hidden, out)
            play(out, way, sliders, boxes, falling, action, errand[0])
            steps += 1
            won = pressed(boxes, falling, button)
            over = finished(s, boxes, falling, errand, begun)
            if over == 1:
                failed[0] = -1
            if won or over != 0:
                break
        total += steps
        notes[n, 0], notes[n, 1], notes[n, 2], notes[n, 3] = steps, top, 1.0 if chosen == best else 0.0, errand[0]
        if won or total >= LIMIT:
            return n + 1, total, won
    return LONGEST, total, False


@njit(parallel=True)
def attempts(legs, head, sliders, boxes, buttons, explore, seed, keep=0):
    """keep=1: also the state of the room at the start of each errand, for the legs to practice."""
    many, kept = len(sliders), LONGEST * keep
    states = np.zeros((many, kept, HANDS)), np.zeros((many, kept, FIXED + 3, 6)), np.zeros((many, kept, 5))
    views, notes = np.zeros((many, LONGEST, FEATURES)), np.zeros((many, LONGEST, 4))
    ends = np.zeros((many, 3))
    for r in prange(many):
        ends[r, 0], ends[r, 1], ends[r, 2] = attempt(legs, head, sliders[r], boxes[r], buttons[r], explore, seed + int(r), views[r], notes[r], states[0][r], states[1][r], states[2][r])
    return views, notes, ends, states


def lessons(views, notes, ends):
    """What the head saw, and the mark it should have given: worth more when the button came soon after."""
    seen, marks = [], []
    for view, note, (errands, _, won) in zip(views, notes, ends):
        errands = int(errands)
        after = 1.0 if won else 0.0 if errands == LONGEST else None
        for n in range(errands - 1, -1, -1):
            if n < errands - 1:
                best = min(1.0, max(0.0, note[n + 1, 1]))
                after = TRACE * after + (1 - TRACE) * best if note[n + 1, 2] else max(after, best)
            elif after is None:
                after = 0.0
            after *= LATER ** note[n, 0]
            seen.append(view[n]), marks.append(after)
    return np.array(seen), np.array(marks)


def rooms(rows):
    lists = [List(), List(), List()]
    for row in rows:
        for part, value in zip(lists, row):
            part.append(value)
    return lists


def exam(each, rng):
    """Rooms it never saw: as many of each kind."""
    return rooms([mover_random.draw(kind, rng) for kind in range(len(NAMES)) for _ in range(each)])


def practice(rng, won):
    """One room of a kind it knows, more often of those it fails. Half of them start anywhere, maybe close to the end."""
    if rng.random() < 0.15:
        return draw_room(rng)
    chance = 1.15 - won
    return mover_random.draw(rng.choice(len(won), p=chance / chance.sum()), rng, rng.random() < 0.5)


def flat(model):
    """The weights in one row, as rate() reads them."""
    return np.concatenate([np.concatenate([layer.weight.numpy().T, layer.bias.numpy().reshape(-1, 1)], 1).ravel() for layer in model.layers if isinstance(layer, Linear)])


def train(legs, seed=0, start=None, name=None, iterations=300, many=1500, keep=16, log=10):
    rng = np.random.default_rng(seed)
    np.random.seed(seed)
    legs, name = np.load(legs)["weights"] if legs.endswith("z") else np.load(legs), name or seed
    model = NeuralNetwork().add(Linear(FEATURES, WIDTH)).add(relu).add(Linear(WIDTH, WIDTH)).add(relu).add(Linear(WIDTH, 1))
    optimizer = Adam(model.parameters(), lr=0.001)
    KEPT.mkdir(parents=True, exist_ok=True)
    tests, others = exam(60, np.random.default_rng(7)), rooms([draw_room(np.random.default_rng(1000 + n)) for n in range(400)])
    if start:  # goes on from another training
        row, at = np.load(start)["weights"], 0
        for layer in model.layers:
            if isinstance(layer, Linear):
                size, out = layer.weight.numpy().shape
                part = row[at:at + (size + 1) * out].reshape(out, size + 1)
                layer.weight.data, layer.bias.data = part[:, :-1].T.copy(), part[:, -1].reshape(layer.bias.numpy().shape).copy()
                at += part.size
    steady = copy.deepcopy(model)  # a slow copy, less erratic: it plays, and it is the one saved
    memory, known, since = [], len(NAMES) if start else 1, 0
    begun = time.time()
    for iteration in range(iterations + 1):
        head = flat(steady)
        if iteration % log == 0:
            ends = attempts(legs, head, *tests, 0.0, 1)[2].reshape(len(NAMES), -1, 3)
            random = attempts(legs, head, *others, 0.0, 1)[2]
            won = ends[:, :, 2].mean(1)
            if known < len(NAMES) and (won[known - 1] >= READY or iteration - since >= WAIT):
                known, since = known + 1, iteration
            print(f"{name} {iteration:4} | {known} kinds | " + " ".join(f"{name} {w:.2f}" for name, w in zip(NAMES, won))
                  + f" | random rooms {random[:, 2].mean():.2f} | {ends[:, :, 1][ends[:, :, 2] > 0].mean() / 20 if won.any() else 0:.1f} s | {time.time() - begun:.0f}s", flush=True)
            np.savez(KEPT / f"head-{name}-{iteration:05}.npz", weights=head, won=won, random=random[:, 2].mean())
        explore = max(0.1, (0.3 if start else 0.6) * (1 - iteration / (iterations * 0.5)))
        found = lessons(*attempts(legs, head, *rooms([practice(rng, won[:known]) for _ in range(many)]), explore, int(rng.integers(1 << 30)))[:3])
        memory = [*memory[-keep + 1:], found]
        seen, marks = np.concatenate([part[0] for part in memory]), np.concatenate([part[1] for part in memory])
        optimizer.lr = 0.001 * max(0.05, 1 - iteration / iterations)
        for _ in range(150):
            pick = rng.integers(len(seen), size=512)
            optimizer.zero_grad()
            loss = mse_loss(Tensor(marks[pick][:, None]), model(Tensor(seen[pick])))
            loss.backward()
            optimizer.step()
            for slow, fast in zip(steady.parameters(), model.parameters()):
                slow.data = slow.data + 0.01 * (fast.data - slow.data)


def exported(sizes, row, function, last=False):
    """A network as the website reads it, from its weights in one row, neuron after neuron."""
    layers, at = [], 0
    for n, (size, out) in enumerate(zip(sizes, sizes[1:])):
        part = row[at:at + (size + 1) * out].reshape(out, size + 1)
        layers.append({"type": "Linear", "in_features": size, "out_features": out, "use_bias": True, "weight": part[:, :-1].T.tolist(), "bias": part[:, -1].tolist()})
        if last or n < len(sizes) - 2:
            layers.append({"type": "Activation", "name": function})
        at += part.size
    return {"format": "neurotrain-model-v1", "model_type": "NeuralNetwork", "model_class": "NeuralNetwork", "layers": layers}


def record(legs, head, stretches=((1, 1, 1), (-1.1, 0.9, 0.9))):
    """Attempts in every room, for tests/mover.test.js: it replays them, and must find the same numbers."""
    games = []
    one, two = np.zeros(WIDTH), np.zeros(WIDTH)
    for n, room in enumerate(DATA["rooms"]):
        for stretch in stretches:
            slider, boxes, button = build(room, stretch)
            sliders, falling, failed = np.zeros((1, HANDS)), np.zeros(len(boxes) - FIXED), np.array([-1.0, 0, 0, 0, 0])
            sliders[0, :len(slider)] = slider
            s, goal, after, action, heights = sliders[0], np.zeros(5), np.zeros(2), np.zeros((1, OUTPUTS)), np.zeros((GRID, GRID))
            seen, hidden, out = np.zeros(SEEN), np.zeros(neurons(legs)), np.zeros(OUTPUTS)
            errands, views, done, steps = np.zeros((CHOICES, 5)), np.zeros((CHOICES, FEATURES)), [], 0
            while steps < 400 and not pressed(boxes, falling, button):
                count = choices(s, boxes, button, heights, errands)
                weigh(s, boxes, button, errands, count, failed, views)
                chosen = int(np.argmax([rate(head, view, one, two) for view in views[:count]]))
                errand, begun, over = errands[chosen].copy(), s[1], 0
                failed[:] = errand
                outs, saw = [], []
                while over == 0 and len(outs) < PATIENCE and steps < LIMIT and not pressed(boxes, falling, button):
                    way = observe(s, boxes, falling, errand, button, goal, after, seen)
                    if len(outs) % 20 == 0:
                        saw.append(seen.tolist())
                    think(legs, seen, hidden, out)
                    out = np.round(out, 2)
                    outs.append(out.tolist())
                    play(out, way, sliders, boxes, falling, action, errand[0])
                    over = finished(s, boxes, falling, errand, begun)
                    steps += 1
                if over == 1:
                    failed[0] = -1
                done.append({"count": count, "chosen": chosen, "view": views[chosen].tolist(), "seen": saw, "outs": outs})
            games.append({"room": n, "stretch": stretch, "errands": done, "slider": s.tolist(), "boxes": boxes[FIXED:].tolist()})
    return games


def publish(legs, name, stages, site, latest=False):
    """Writes one version for the website. The latest one is what plays first: with it go the rooms, the curve, and the games of
    the test."""
    legs = np.round(np.load(legs)["weights"], 3)
    tests, timeline = exam(300, np.random.default_rng(12)), []
    for stage in stages:
        head = np.round(np.load(KEPT / f"head-{name}-{stage:05}.npz")["weights"], 3)
        won = attempts(legs, head, *tests, 0.0, 1)[2][:, 2].reshape(len(NAMES), -1).mean(1)
        print(name, stage, dict(zip(NAMES, won.round(3))), flush=True)
        timeline.append({"rooms": stage * 1500, "won": [round(100 * share) for share in won], "head": exported((FEATURES, WIDTH, WIDTH, 1), head, "relu")})
    deep, wide = layers(legs)
    version = {"version": name, "legs": exported((SEEN, *[wide] * deep, OUTPUTS), legs, "tanh", last=True), "timeline": timeline}
    files = {f"src/data/timelines/mover{'' if latest else '/' + name}.json": version}
    if latest:
        kept = [np.load(file) for file in sorted(KEPT.glob(f"head-{name}-*.npz")) if int(file.stem[-5:]) <= stages[-1]]
        history = [{"rooms": 15000 * n, "won": [round(100 * float(share)) for share in file["won"]]} for n, file in enumerate(kept)]
        files |= {"src/data/mover-rooms.json": DATA, "src/data/history/mover.json": history, "tests/mover-games.json": record(legs, head)}
    for path, content in files.items():
        (Path(site) / path).write_text(json.dumps(content), encoding="utf-8")


if __name__ == "__main__":
    train(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 0, sys.argv[3] if len(sys.argv) > 3 else None, sys.argv[4] if len(sys.argv) > 4 else None)
