"""The eye of Bullseye: a CNN that reads the picture of the player. The picture is cut in cells of 4 by 4 dots. For each
cell, it tells if a red or a green target is there, where its middle is and how close, and for the way under it, how far the
player could run and if a jump would get it further. It learns from examples with their answers, which the game knows, on
courses drawn at random, and never sees a picture twice.

    python3 train_bullseye_eye.py <seed> <pictures> [start.json]
"""

import json
import sys
import time

import numpy as np
from numba import njit, prange

from brain import NeuralNetwork, ROOT, Tensor, load_model, relu, save_model
from Core.convolution import Conv2D
from Core.loss import mse_loss
from Core.optimizer import Adam
from games.bullseye import HALF, AIR, BEGUN, EYE, FALLS, LEG, OFF, OVER, PITCH, RISE, S, SHOTS, TALL, UP, VX, VZ, X, Y, YAW, Z, advance, begin, known_courses, place, random_course, shoot, sight
from games.bullseye_senses import HOPS, WAYS, closeness, notice
from games.bullseye_camera import COLUMNS, HALF_WIDE, ROWS, heights, looking, on_screen, picture

HISTORY = ROOT / "history" / "bullseye"
BATCH = 64
CELL = 4
DOWN, ACROSS = ROWS // CELL, COLUMNS // CELL
RED, GREEN, ASIDE, ABOVE, CLOSE, WAY, HOP = range(7)  # what it tells for each cell
DROP = 3.0  # meters: a floor further down is not on the way
SURE = 0.5
CLIMB, LEAP = 1.1, 3.2  # meters a jump gets over, up and ahead
FAR = 12.0  # meters it looks ahead on the ground


def pack(courses):
    """Many courses in arrays, for the compiled code: boxes, legs, targets, and for each how many of them, how many floors,
    how many walls, and its length."""
    counts = np.array([[len(c[0]), len(c[1]), len(c[2]), c[5], c[6]] for c in courses])
    parts = [np.zeros((len(courses), counts[:, k].max(), courses[0][k].shape[1])) for k in range(3)]
    for n, course in enumerate(courses):
        for part, rows in zip(parts, course):
            part[n, : len(rows)] = rows
    return *parts, counts, np.array([c[4] for c in courses])


def pool(first, many, known=0):
    """Random courses, then the five of the website `known` times, packed, and the colors of their targets: three draws each."""
    courses = [random_course(first + n) for n in range(many)] + list(known_courses().values()) * known
    marks = np.zeros((len(courses), 3, max(len(c[2]) for c in courses), 5))
    for n, course in enumerate(courses):
        for draw in range(3):
            marks[n, draw, : len(course[2])] = begin(course, first + n + 7919 * draw)[1]
    return *pack(courses), marks


@njit
def ground(player, boxes, aside):
    """How close the end of the way is, running straight to that side of the picture, and if a jump would get further. Only what the
    picture shows counts: a hole or a step at the feet of the player is below it."""
    s, c = np.sin(player[YAW]), np.cos(player[YAW])
    long = np.sqrt(1 + aside * aside)
    wx, wz = (-s + c * aside) / long, (-c - s * aside) / long
    feet, hole = player[Y], -1.0
    # Only the boxes this way crosses, and from where to where.
    many, crossed = 0, np.zeros((len(boxes), 3))
    for box in boxes:
        if box[4] <= feet - DROP or box[1] >= feet + TALL:
            continue
        near, far = 0.0, FAR
        for low, high, at, by in ((box[0], box[3], player[X], wx), (box[2], box[5], player[Z], wz)):
            if abs(by) < 1e-9:
                far = far if low < at < high else -1.0
            else:
                a, b = (low - at) / by, (high - at) / by
                near, far = max(near, min(a, b)), min(far, max(a, b))
        if near < far:
            crossed[many] = near, far, box[4]
            many += 1
    low = np.tan(np.arctan(ROWS / COLUMNS) - player[PITCH]) / long  # how far down the picture goes, for each meter ahead
    eye, floor = feet + EYE, feet
    for k in range(int(FAR / 0.25)):
        far = 0.25 * (k + 1)
        under, wall, step = False, False, False
        for enter, leave, top in crossed[:many]:
            if enter <= far <= leave:
                if top >= feet + CLIMB:
                    wall |= eye - top <= far * low
                elif top > feet + 0.4:
                    step = True
                else:
                    under, floor = True, top if not under else max(floor, top)
        if not wall and eye - floor > far * low:
            continue  # below the picture: only the memory of the runner can know
        if hole >= 0:  # is there a floor again?
            if wall or far > hole + LEAP:
                return closeness(hole), 0.0
            if under or step:
                return closeness(hole), 1.0
        elif wall:
            return closeness(far), 0.0
        elif step:
            return closeness(far), 1.0
        elif not under:
            hole = far
    return (closeness(hole), 0.0) if hole >= 0 else (closeness(FAR), 0.0)


@njit
def label(player, marks, boxes, targets, who, answer):
    """The answers the game knows. A target fills the cells where it shows at least three dots, and the one of its middle."""
    answer[:] = 0
    axes = looking(player)
    for n in range(len(targets)):
        dots = np.zeros((DOWN, ACROSS))
        for row in range(ROWS):
            for column in range(COLUMNS):
                dots[row // CELL, column // CELL] += who[row, column] == n
        if dots.sum() == 0:
            continue
        x, z = place(targets[n], marks[n])
        ahead, right, up = on_screen(axes, x - player[X], targets[n, 2] - player[Y] - EYE, z - player[Z])
        column, row = (right + 1) * HALF_WIDE / CELL - 0.5, (ROWS / 2 - up * HALF_WIDE) / CELL - 0.5
        for i in range(DOWN):
            for j in range(ACROSS):
                middle = abs(i - row) <= 0.5 and abs(j - column) <= 0.5
                if (dots[i, j] > 2 or (middle and dots[i, j] > 0)) and closeness(ahead) > answer[CLOSE, i, j]:
                    red = marks[n, 0]
                    answer[:5, i, j] = np.array([red, 1 - red, column - j, i - row, closeness(ahead)])
    for j in range(ACROSS):
        way, hop = ground(player, boxes, (j + 0.5) / ACROSS * 2 - 1)
        answer[WAY, :, j], answer[HOP, :, j] = way, hop


@njit
def read(told, seen):
    """What the runner receives, from what the eye tells. Cells side by side that see the same target are averaged."""
    seen[:] = 0
    first = (WAYS - HOPS) // 2
    for n in range(WAYS):
        seen[n] = min(1.0, max(0.0, told[WAY, :, n].mean()))
        if first <= n < first + HOPS:
            seen[WAYS + n - first] = min(1.0, max(0.0, told[HOP, :, n].mean()))
    for color in (RED, GREEN):
        used = np.zeros((DOWN, ACROSS), np.bool_)
        while True:
            row, column, best = 0, 0, SURE
            for i in range(DOWN):
                for j in range(ACROSS):
                    if not used[i, j] and told[color, i, j] > best and told[color, i, j] >= told[1 - color, i, j]:
                        row, column, best = i, j, told[color, i, j]
            if best == SURE:
                break
            x, y = column + told[ASIDE, row, column], row - told[ABOVE, row, column]
            weight, right, down, close = 0.0, 0.0, 0.0, 0.0
            for i in range(DOWN):
                for j in range(ACROSS):
                    sure, a, b = told[color, i, j], j + told[ASIDE, i, j], i - told[ABOVE, i, j]
                    if sure > 0.3 and abs(a - x) < 0.8 and abs(b - y) < 0.8:
                        used[i, j] = True
                        weight, right, down, close = weight + sure, right + sure * a, down + sure * b, close + sure * told[CLOSE, i, j]
            used[row, column] = True
            notice(seen, color == RED, ((right / weight + 0.5) * CELL - HALF_WIDE) / HALF_WIDE, (ROWS / 2 - (down / weight + 0.5) * CELL) / HALF_WIDE, close / weight)


@njit(parallel=True)
def examples(seeds, courses, pictures, answers):
    """One moment of a different run for each seed: a random place on a course, and random moves."""
    boxes, legs, targets, counts, longs, marks = courses
    for n in prange(len(seeds)):
        np.random.seed(seeds[n])
        k = np.random.randint(len(boxes))
        b, l, t = boxes[k, : counts[k, 0]], legs[k, : counts[k, 1]], targets[k, : counts[k, 2]]
        mark = marks[k, np.random.randint(3), : counts[k, 2]].copy()
        player = np.zeros(18)
        leg = np.random.randint(len(l))
        way = int(l[leg, 4])
        ax, az = ((0.0, -1.0), (1.0, 0.0), (0.0, 1.0), (-1.0, 0.0))[way]
        for _ in range(20):  # not inside a crate
            at, side = np.random.uniform(l[leg, 5] + 0.5, l[leg, 6] - 0.5), np.random.uniform(-0.8, 0.8) * (l[leg, 8] - HALF)
            x, y, z = l[leg, 1] + ax * at - az * side, l[leg, 2], l[leg, 3] + az * at + ax * side
            player[X], player[Y], player[Z] = x, y, z
            free = True
            for box in b:
                free &= not (box[0] - HALF < x < box[3] + HALF and box[2] - HALF < z < box[5] + HALF and box[1] < y + TALL and box[4] > y + 0.01)
            if free:
                break
        player[LEG], player[S], player[BEGUN] = leg, l[leg, 0] + at, 1
        player[YAW] = (0.0, -np.pi / 2, np.pi, np.pi / 2)[way] + (0.35 * np.random.normal() if np.random.random() < 0.85 else np.random.uniform(-1.6, 1.6))
        player[PITCH] = 0.12 * np.random.normal()
        for m in range(len(t)):  # some targets are up, some are gone
            if player[S] - 22 < t[m, 0] < player[S] + 1:
                mark[m, UP] = np.random.randint(0, 130)
                if np.random.random() < 0.25:
                    mark[m, OFF] = 0.1
            elif t[m, 0] < player[S]:
                mark[m, UP], mark[m, OVER] = 140, 1
        ahead, aside = np.random.uniform(0, 1), np.random.uniform(-0.6, 0.6)
        for step in range(np.random.randint(1, 24)):
            advance(player, mark, b, l, t, longs[k], ahead, aside, step == 3 and np.random.random() < 0.5)
        look(player, mark, b, t, counts[k], pictures[n], answers[n])


@njit
def look(player, mark, boxes, targets, count, out, answer):
    """The picture the CNN receives, and the right answers."""
    who = np.zeros((ROWS, COLUMNS), np.int64)
    picture(player, mark, boxes, targets, count[3], count[4], out, who)
    label(player, mark, boxes, targets, who, answer)
    ready(player, out)


@njit
def ready(player, out):
    out[:3] = (out[:3] - 0.4) * 3
    heights(player, out[3])


def draw(rng, many, courses):
    pictures, answers = np.zeros((many, 4, ROWS, COLUMNS)), np.zeros((many, 7, DOWN, ACROSS))
    examples(rng.integers(1, 2**31 - 2, many), courses, pictures, answers)
    return pictures, answers


def create():
    network = NeuralNetwork([])
    network.add(Conv2D(4, 12, 5, stride=2, padding=2)).add(relu)
    network.add(Conv2D(12, 24, 3, stride=2, padding=1)).add(relu)
    network.add(Conv2D(24, 24, 5, padding=2)).add(relu)
    network.add(Conv2D(24, 24, 5, padding=2)).add(relu)
    network.add(Conv2D(24, 7, 1))
    return network


def exam(network, pictures, answers):
    """In percent: red targets found, green ones found, false alarms, a color taken for the other, ways to jump found. Then the
    mean mistakes: on the place of a target, in dots, and on how close the end of the way is."""
    told = np.concatenate([network.forward(Tensor(pictures[n : n + 250])).numpy() for n in range(0, len(pictures), 250)])
    red, green, says_red, says_green = (part > SURE for part in (answers[:, RED], answers[:, GREEN], told[:, RED], told[:, GREEN]))
    there, says = red | green, says_red | says_green
    around = np.pad(there, ((0, 0), (1, 1), (1, 1)))
    around = np.any([around[:, i : i + DOWN, j : j + ACROSS] for i in range(3) for j in range(3)], 0)
    way, hop = told[:, WAY].mean(1), told[:, HOP].mean(1)
    hops = answers[:, HOP, 0] > 0.5
    return [round(float(v), 3) for v in (
        100 * says_red[red].mean(), 100 * says_green[green].mean(), 100 * (says & ~around).sum() / max(1, says.sum()),
        100 * ((says_red & green) | (says_green & red)).sum() / there.sum(), 100 * (hop > 0.5)[hops].mean(), 100 * ((hop > 0.5) & ~hops).sum() / max(1, (hop > 0.5).sum()),
        CELL * np.abs(told - answers)[:, [ASIDE, ABOVE]].transpose(0, 2, 3, 1)[there].mean(), np.abs(way - answers[:, WAY, 0]).mean(),
    )]  # fmt: skip


def train(seed, total, start=None, rate=0.003):
    np.random.seed(seed)
    rng = np.random.default_rng(seed)
    courses, test = pool(1_000_000 * (seed + 1), 400), draw(np.random.default_rng(999), 1000, pool(900_000, 100))
    network = load_model(start) if start else create()
    optimizer = Adam(network.parameters(), lr=0.002)
    HISTORY.mkdir(parents=True, exist_ok=True)
    begun, history = time.time(), []
    for seen in range(0, total + 1, BATCH):
        if seen % (BATCH * 250) == 0:
            history.append([seen, *exam(network, *test)])
            print(*history[-1], f"{time.time() - begun:.0f}s", flush=True)
            save_model(network, HISTORY / f"eye-{seed}.json")
            json.dump(history, open(HISTORY / f"eye-{seed}-history.json", "w"))
        optimizer.lr = 0.00005 + rate * (1 + np.cos(np.pi * seen / total)) / 2
        pictures, answers = draw(rng, BATCH, courses)
        # Most cells have no target: the others weigh more, and only they have a place.
        there = answers[:, :1] + answers[:, 1:2]
        weight = np.concatenate([1 + 2 * there, 1 + 2 * there, 4 * there, 4 * there, 3 * there, 0 * there + 1.5, 0 * there + 3], 1)
        optimizer.zero_grad()
        mse_loss(Tensor(answers * weight), network.forward(Tensor(pictures)) * Tensor(weight)).backward()
        optimizer.step()


if __name__ == "__main__":
    train(int(sys.argv[1]), int(sys.argv[2]), *sys.argv[3:4], **({"rate": 0.0015} if len(sys.argv) > 3 else {}))
