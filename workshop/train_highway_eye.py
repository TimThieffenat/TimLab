"""The eye of Highway: a CNN that finds the vehicles in the picture of the camera. The picture is cut in cells of 4 by 4
dots. For each cell, it tells if a vehicle is there, how close it is, its place across the road, and if it is a truck.
It learns from examples with their answers, which the game knows, and never sees one twice.

    python3 train_highway_eye.py <seed> <pictures> [start.json]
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
from games.highway import ACTIONS, EDGE, LANES, LONG, TALL, VEHICLES, advance, begin, truth
from games.highway_camera import COLUMNS, ROWS, picture, sheets

HISTORY = ROOT / "history" / "highway"
BATCH = 64
CELL = 4
DOWN, ACROSS = ROWS // CELL, COLUMNS // CELL
FOUND, CLOSE, SIDE, TRUCK = 0, 1, 2, 3  # what it tells for each cell
SURE = 0.5
MOVES = ((-1.0, 1.0), (-0.3, 1.0), (-6.0, 1.0), (-4.0, 1.0), (-4.0, 1.0), (-0.7, 0.7), (-8.0, 1.0))  # for the pictures, from and to


@njit
def label(car, traffic, who, answer):
    """The answers the game knows, for the nearest vehicle that shows at least three dots in the cell. A big one, so a
    near one, fills many cells: hard to miss."""
    answer[:] = 0
    for i in range(VEHICLES):
        t = traffic[i]
        if t[7] == 0:
            continue
        close = nearness(max(0.0, t[1] - t[3] / 2 - car[2] - LONG / 2))
        for row in range(DOWN):
            for column in range(ACROSS):
                dots = 0
                for dot in range(CELL * CELL):
                    dots += who[row * CELL + dot // CELL, column * CELL + dot % CELL] == i
                cell = answer[:, row, column]
                if dots > 2 and (cell[FOUND] == 0 or close > cell[CLOSE]):
                    cell[FOUND], cell[CLOSE], cell[SIDE], cell[TRUCK] = 1, close, t[0], 1.0 if t[4] > TALL else 0.0


@njit
def nearness(gap):
    """1 at the bumper, 0 at 24 tiles, a little less beyond."""
    return (1 / (1 + gap / 6) - 0.2) / 0.8


@njit
def lanes(told, seen):
    """What the driver receives, from what the eye tells: the nearest vehicle of each lane, and if it is a truck.
    Cells side by side that tell the same thing are averaged. A near vehicle fills several: one alone is a mistake."""
    seen[:8] = 0
    for row in range(DOWN):
        for column in range(ACROSS):
            if told[FOUND, row, column] < SURE:
                continue
            many, close, x, truck = 0, 0.0, 0.0, 0.0
            for i in range(max(0, row - 1), min(DOWN, row + 2)):
                for j in range(max(0, column - 1), min(ACROSS, column + 2)):
                    if told[FOUND, i, j] >= SURE and abs(told[CLOSE, i, j] - told[CLOSE, row, column]) < 0.25 and abs(told[SIDE, i, j] - told[SIDE, row, column]) < 0.6:
                        many, close, x, truck = many + 1, close + told[CLOSE, i, j], x + told[SIDE, i, j], truck + told[TRUCK, i, j]
            close, x, truck = min(1.0, close / many), x / many, truck / many
            if close > 0.4 and many < 3:
                continue
            for lane in range(LANES):
                if abs(x - (lane - 1.5)) < 0.6 and close > seen[lane]:
                    seen[lane], seen[LANES + lane] = close, 1.0 if truck > 0.5 else 0.0


@njit(parallel=True)
def examples(seeds, pictures, answers, cars, seen):
    """One moment of a different drive for each seed: a random place on the road, and random moves."""
    for n in prange(len(seeds)):
        np.random.seed(seeds[n])
        car, traffic, road = np.zeros(8), np.zeros((VEHICLES, 8)), np.zeros(4)
        begin(car, traffic, road, seeds[n] + 1, np.random.uniform(0, 4000))
        car[0], car[5] = np.random.uniform(-EDGE, EDGE), np.random.uniform(5, 24)
        action = np.zeros(ACTIONS)
        for step in range(np.random.randint(30, 110)):
            if step % 12 == 0:
                for move, (low, high) in enumerate(MOVES):
                    action[move] = np.random.uniform(low, high)
            advance(car, traffic, road, action)
        who = np.zeros((ROWS, COLUMNS), np.int64)
        picture(car, traffic, pictures[n, 0], who)
        pictures[n, 0] = (pictures[n, 0] - 0.45) * 4
        sheets(car, pictures[n, 1:])
        label(car, traffic, who, answers[n])
        truth(car, traffic, seen[n])
        cars[n] = car


def draw(rng, many):
    pictures, answers = np.zeros((many, 3, ROWS, COLUMNS)), np.zeros((many, 4, DOWN, ACROSS))
    cars, seen = np.zeros((many, 8)), np.zeros((many, 8))
    examples(rng.integers(1, 2**31 - 2, many), pictures, answers, cars, seen)
    return pictures, answers, cars, seen


def create():
    network = NeuralNetwork([])
    network.add(Conv2D(3, 8, 5, stride=2, padding=2)).add(relu)
    network.add(Conv2D(8, 16, 3, stride=2, padding=1)).add(relu)
    network.add(Conv2D(16, 16, 5, padding=2)).add(relu)
    network.add(Conv2D(16, 16, 5, padding=2)).add(relu)
    network.add(Conv2D(16, 4, 1))
    return network


def exam(network, pictures, answers, cars, seen):
    """In percent: vehicles it finds, false alarms, trucks told from cars. Then the mean mistake on the closeness of a lane."""
    told = np.concatenate([network.forward(Tensor(pictures[n : n + 250])).numpy() for n in range(0, len(pictures), 250)])
    there, says = answers[:, FOUND] > 0.5, told[:, FOUND] > 0.5
    around = np.pad(there, ((0, 0), (1, 1), (1, 1)))
    around = np.any([around[:, i : i + DOWN, j : j + ACROSS] for i in range(3) for j in range(3)], 0)  # one cell off is no mistake
    read = np.zeros_like(seen)
    for n in range(len(cars)):
        lanes(told[n], read[n])
    trucks = ((told[:, TRUCK] > 0.5) == (answers[:, TRUCK] > 0.5))[there].mean()
    return [round(float(v), 3) for v in (100 * says[there].mean(), 100 * (says & ~around).sum() / says.sum().clip(1), 100 * trucks, np.abs(read - seen)[:, :4].mean())]


def train(seed, total, start=None):
    np.random.seed(seed)
    rng = np.random.default_rng(seed)
    network, test = load_model(start) if start else create(), draw(np.random.default_rng(999), 1000)
    optimizer = Adam(network.parameters(), lr=0.002)
    HISTORY.mkdir(parents=True, exist_ok=True)
    begun, history = time.time(), []
    for seen in range(0, total + 1, BATCH):
        if seen % (BATCH * 250) == 0:
            history.append([seen, *exam(network, *test)])
            print(*history[-1], f"{time.time() - begun:.0f}s", flush=True)
            save_model(network, HISTORY / f"eye-{seed}-{seen:07}.json")
            json.dump(history, open(HISTORY / f"eye-{seed}-history.json", "w"))
        optimizer.lr = 0.00005 + 0.00295 * (1 + np.cos(np.pi * seen / total)) / 2
        pictures, answers = draw(rng, BATCH)[:2]
        # Most cells are empty: the others weigh more, and only they have a distance, a side and a kind.
        there = answers[:, :1]
        weight = np.concatenate([1 + there] + [4 * there, 4 * there, 2 * there], 1)
        optimizer.zero_grad()
        mse_loss(Tensor(answers * weight), network.forward(Tensor(pictures)) * Tensor(weight)).backward()
        optimizer.step()


if __name__ == "__main__":
    train(int(sys.argv[1]), int(sys.argv[2]), *sys.argv[3:])
