"""The eye of Highway: a CNN that finds the vehicles in the picture of the camera. The picture is cut in cells of 4 by 4
dots. For each cell, it tells if a vehicle is there, how close it is, its place across the road, and if it is a truck.
It learns from examples with their answers, which the game knows, and never sees one twice.

    python3 train_highway_eye.py <seed> <pictures> [start.json] [driver.npz] [--together 4]

With a driver, two pictures in three come from its own drives: it flies much more often than the random moves, and the eye
has to be good where the driver goes.
"""

import argparse
import gc
import json
import multiprocessing
import time

import numpy as np
from numba import njit, prange

from brain import NeuralNetwork, ROOT, Tensor, load_model, relu, save_model
from Core.convolution import Conv2D
from Core.loss import mse_loss
from Core.optimizer import Adam
from games.highway import ACTIONS, EDGE, HOLD, SEEN, LANES, LONG, TALL, VEHICLES, advance, begin, beside, feel, truth
from games.highway_camera import COLUMNS, ROWS, picture, sheets
from train_highway import think
from train_highway_ppo import agree

HISTORY = ROOT / "history" / "highway"
BATCH = 64
CELL = 4
DOWN, ACROSS = ROWS // CELL, COLUMNS // CELL
FOUND, CLOSE, SIDE, TRUCK = 0, 1, 2, 3  # what it tells for each cell
SURE = 0.5
MOVES = ((-1.0, 1.0), (-0.3, 1.0), (-6.0, 1.0), (-4.0, 1.0), (-4.0, 1.0), (-0.7, 0.7), (-8.0, 1.0))  # for the pictures, from and to


@njit(fastmath=True)
def cut(padded, size, stride, patches):
    """Every small square of the picture, one per row."""
    many, channels, height, width = padded.shape
    row = 0
    for n in range(many):
        for i in range(0, height - size + 1, stride):
            for j in range(0, width - size + 1, stride):
                at = 0
                for c in range(channels):
                    for a in range(size):
                        for b in range(size):
                            patches[row, at] = padded[n, c, i + a, j + b]
                            at += 1
                row += 1


@njit(fastmath=True)
def paste(shares, size, stride, grad):
    """The way back of cut(): each square adds its share to the picture."""
    many, channels, height, width = grad.shape
    row = 0
    for n in range(many):
        for i in range(0, height - size + 1, stride):
            for j in range(0, width - size + 1, stride):
                at = 0
                for c in range(channels):
                    for a in range(size):
                        for b in range(size):
                            grad[n, c, i + a, j + b] += shares[row, at]
                            at += 1
                row += 1


def quick(self, x):
    """Conv2D.forward() of NeuroTrain with the same results, in 32 bits and with one product of matrices each way: the
    training is several times faster."""
    size, stride, p = self.kernel_size, self.stride, self.padding
    padded = np.pad(x.data, ((0, 0), (0, 0), (p, p), (p, p))).astype(np.float32)
    rows, columns = (padded.shape[2] - size) // stride + 1, (padded.shape[3] - size) // stride + 1
    patches = np.empty((len(padded) * rows * columns, padded.shape[1] * size * size), np.float32)
    cut(padded, size, stride, patches)
    weight = self.weight.data.reshape(self.out_channels, -1)
    data = (patches @ weight.T + self.bias.data).reshape(len(padded), rows, columns, -1).transpose(0, 3, 1, 2)
    out = Tensor(data, copy=False, requires_grad=True, _children=(x, *self.parameters()), _op="conv2d")

    def _backward():
        wrong = out.grad.transpose(0, 2, 3, 1).reshape(-1, self.out_channels).astype(np.float32)
        self.weight._accumulate_grad((wrong.T @ patches).reshape(self.weight.shape))
        self.bias._accumulate_grad(wrong.sum(0))
        if x.requires_grad:
            grad = np.zeros_like(padded)
            paste(wrong @ weight, size, stride, grad)
            x._accumulate_grad(grad[:, :, p : p + x.shape[2], p : p + x.shape[3]])

    out._backward = _backward
    return out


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


@njit(parallel=True)
def drives(gates, out, cars, traffics, roads, memories, seeds, pictures, answers, seen):
    """The same, from drives that go on from one call to the next, with true eyes and hands that shake a little."""
    for n in prange(len(cars)):
        np.random.seed(seeds[n])
        car, traffic, road, action = cars[n], traffics[n], roads[n], np.zeros(ACTIONS)
        for _ in range(np.random.randint(3, 12)):
            if road[3]:
                begin(car, traffic, road, np.random.randint(1, 2**31 - 2), np.random.uniform(0, 3000) * np.random.randint(0, 2))
                memories[n] = 0
            told = np.zeros(SEEN)
            truth(car, traffic, told)
            feel(car, told)
            beside(car, traffic, told)
            think(gates, out, told, memories[n], action)
            for k in range(ACTIONS):
                action[k] = min(1.0, max(-1.0, action[k] + np.random.normal(0, 0.3)))
            for _ in range(HOLD):
                if not road[3]:
                    advance(car, traffic, road, action)
        who = np.zeros((ROWS, COLUMNS), np.int64)
        picture(car, traffic, pictures[n, 0], who)
        pictures[n, 0] = (pictures[n, 0] - 0.45) * 4
        sheets(car, pictures[n, 1:])
        label(car, traffic, who, answers[n])
        truth(car, traffic, seen[n])


class Drives:
    """Many cars on the road at once: each batch takes the next ones."""

    def __init__(self, driver, rng, many=1024):
        self.gates, self.out, self.rng, self.at = driver[0][0], driver[1][0], rng, 0
        self.kept = [np.zeros((many, *shape)) for shape in ((8,), (VEHICLES, 8), (4,), (self.gates.shape[2],))]
        self.kept[2][:, 3] = 1  # none has started

    def draw(self, many):
        pictures, answers, seen = np.zeros((many, 3, ROWS, COLUMNS)), np.zeros((many, 4, DOWN, ACROSS)), np.zeros((many, 8))
        some = slice(self.at, self.at + many)
        cars, traffics, roads, memories = (kept[some] for kept in self.kept)
        drives(self.gates, self.out, cars, traffics, roads, memories, self.rng.integers(1, 2**31 - 2, many), pictures, answers, seen)
        self.at = (self.at + many) % len(self.kept[0])
        return pictures, answers, cars.copy(), seen


def draw(rng, many):
    pictures, answers = np.zeros((many, 3, ROWS, COLUMNS)), np.zeros((many, 4, DOWN, ACROSS))
    cars, seen = np.zeros((many, 8)), np.zeros((many, 8))
    examples(rng.integers(1, 2**31 - 2, many), pictures, answers, cars, seen)
    return pictures, answers, cars, seen


def create(filters=16):
    network = NeuralNetwork([])
    network.add(Conv2D(3, 8, 5, stride=2, padding=2)).add(relu)
    network.add(Conv2D(8, filters, 3, stride=2, padding=1)).add(relu)
    network.add(Conv2D(filters, filters, 5, padding=2)).add(relu)
    network.add(Conv2D(filters, filters, 5, padding=2)).add(relu)
    network.add(Conv2D(filters, 4, 1))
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


def train(seed, total, start=None, driver=None, rate=0.003, filters=16, team=None):
    me, count = (team[0], len(team[1])) if team else (0, 1)
    np.random.seed(seed)
    rng = np.random.default_rng([seed, me])
    network = load_model(start) if start else create(filters)
    Conv2D.forward = quick
    for q in network.parameters():
        q.data = q.data.astype(np.float32)
    own = Drives(driver, rng) if driver else None
    if own:
        for _ in range(8 * 16):  # so that the first pictures are not all from the starting line
            own.draw(64)
        tests = Drives(driver, np.random.default_rng(999), 1000)
        for _ in range(8):
            test = tests.draw(1000)
    else:
        test = draw(np.random.default_rng(999), 1000)
    optimizer = Adam(network.parameters(), lr=rate)
    HISTORY.mkdir(parents=True, exist_ok=True)
    begun, history = time.time(), []
    gc.freeze()
    for seen in range(0, total + 1, BATCH * count):
        if me == 0 and seen // (BATCH * count) % 250 == 0:
            history.append([seen, *exam(network, *test)])
            print(*history[-1], f"{time.time() - begun:.0f}s", flush=True)
            save_model(network, HISTORY / f"eye-{seed}-{seen:07}.json")
            json.dump(history, open(HISTORY / f"eye-{seed}-history.json", "w"))
        optimizer.lr = rate * (0.02 + 0.98 * (1 + np.cos(np.pi * seen / total)) / 2)
        pictures, answers = own.draw(BATCH)[:2] if own and seen // (BATCH * count) % 3 else draw(rng, BATCH)[:2]
        # Most cells are empty: the others weigh more, and only they have a distance, a side and a kind. A far vehicle
        # fills one or two cells and a near one fifty: each cell of a near one weighs less.
        there = answers[:, :1] * (0.4 + 2 * (1 - answers[:, 1:2]) ** 2)
        weight = np.concatenate([1 + there] + [6 * there, 6 * there, 2 * there], 1)
        optimizer.zero_grad()
        for n in range(0, BATCH, 16):  # a few at a time: the squares of the pictures fit in the fast memory of the processor
            weights, right, seen_by = (part[n : n + 16].astype(np.float32) for part in (weight, answers * weight, pictures))
            mse_loss(Tensor(right), network.forward(Tensor(seen_by)) * Tensor(weights)).backward()
        if team:
            agree(list(network.parameters()), team)
        optimizer.step()
        gc.collect()  # the layers hold on to each other: without this, they fill the memory


if __name__ == "__main__":
    from highway_together import load

    p = argparse.ArgumentParser()
    p.add_argument("seed", type=int), p.add_argument("total", type=int), p.add_argument("start", nargs="?"), p.add_argument("driver", nargs="?")
    p.add_argument("--rate", type=float, default=0.003), p.add_argument("--filters", type=int, default=16), p.add_argument("--together", type=int, default=1)
    given = vars(p.parse_args())
    many = given.pop("together")
    given["start"] = given["start"] if given["start"] != "none" else None
    given["driver"] = load(given["driver"]) if given["driver"] else None
    if many == 1:
        train(**given)
    else:
        ctx = multiprocessing.get_context("fork")
        board, barrier = np.frombuffer(ctx.RawArray("f", many * 60000), np.float32).reshape(many, -1), ctx.Barrier(many)
        crew = [ctx.Process(target=train, kwargs=dict(given, team=(n, board, barrier))) for n in range(many)]
        for one in crew:
            one.start()
        for one in crew:
            one.join()
