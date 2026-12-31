"""The game of racer.py, compiled by Numba with the driver inside: a whole race takes a millisecond.

Evolution needs hundreds of thousands of them. test_racer.py checks that both versions drive exactly the same.
"""

import functools
import random

import numpy as np
from numba import njit

from games import racer
from games.racer import ACCELERATION, BRAKE, DRAG, GRIP, MIN_SPEED, PATIENCE, ROAD, SHORTCUT, SIZE, SURE, TURN, WHEEL


@functools.lru_cache(maxsize=None)
def track(seed):
    """A track as numbers: the rank of the tile on each cell, or -1, then the place, the entry and the exit of each tile."""
    drawn = racer.Track(random.Random(seed).random)
    ranks = np.full((SIZE, SIZE), -1)
    for tile, i in drawn.index.items():
        ranks[tile] = i
    tiles = np.zeros((SIZE * SIZE, 6))
    tiles[: len(drawn.tiles)] = [[*parts[0], *parts[1], *parts[2]] for parts in zip(drawn.tiles, drawn.entries, drawn.exits)]
    return ranks, tiles, drawn.length


@njit(cache=True)
def on_road(ranks, tiles, x, y):
    """Track.on_road."""
    column, row = int(np.floor(x)), int(np.floor(y))
    if not (0 <= column < SIZE and 0 <= row < SIZE) or ranks[column, row] < 0:
        return False
    left, top, ax, ay, bx, by = tiles[ranks[column, row]]
    x -= left + 0.5
    y -= top + 0.5
    if ax == bx and ay == by:
        return abs(x * ay - y * ax) <= ROAD
    x -= (bx - ax) / 2
    y -= (by - ay) / 2
    return (0.5 - ROAD) * (0.5 - ROAD) <= x * x + y * y <= (0.5 + ROAD) * (0.5 + ROAD)


@njit(cache=True)
def look(ranks, tiles, x, y, dx, dy):
    """Game._look."""
    near, step = 0.0, 1 / 32
    while near < 1 and on_road(ranks, tiles, x + dx * (near + step), y + dy * (near + step)):
        near += step
    if near < 1:
        for _ in range(3):
            step /= 2
            if on_road(ranks, tiles, x + dx * (near + step), y + dy * (near + step)):
                near += step
    return near


@njit(cache=True)
def drive(weights, oval, ranks, tiles, length):
    """Drives a whole track. Returns the tiles reached, whether it is the finish, and the number of steps."""
    inputs = len(oval) + 1
    (x, y), (hx, hy) = tiles[0, :2] + 0.5, tiles[0, 2:4]
    speed, slide, wheel = MIN_SPEED, 0.0, 0.0
    reached = waiting = steps = 0
    while True:
        turn, pedal = weights[2 * inputs], weights[2 * inputs + 1]
        for i in range(inputs):
            if i < len(oval):
                ahead, right = oval[i]
                seen = look(ranks, tiles, x, y, hx * ahead - hy * right, hx * right + hy * ahead)
            else:
                seen = speed * DRAG / ACCELERATION
            turn += seen * weights[2 * i]
            pedal += seen * weights[2 * i + 1]
        vx, vy = hx * speed - hy * slide, hy * speed + hx * slide
        target = 1 if turn > SURE else -1 if turn < -SURE else 0
        wheel += min(max(target - wheel, -WHEEL), WHEEL)
        angle = wheel * TURN * min(speed / MIN_SPEED, 1)
        hx, hy = hx - hy * angle, hy + hx * angle
        size = np.sqrt(hx * hx + hy * hy)
        hx, hy = hx / size, hy / size
        speed = vx * hx + vy * hy
        slide = (vy * hx - vx * hy) * GRIP
        speed = max(speed + (ACCELERATION if pedal > 0 else -BRAKE) - speed * DRAG, MIN_SPEED)
        x += hx * speed - hy * slide
        y += hy * speed + hx * slide
        steps += 1
        waiting += 1
        if not on_road(ranks, tiles, x, y) or waiting > PATIENCE:
            return reached, False, steps
        ahead = ranks[int(np.floor(x)), int(np.floor(y))] - reached
        if 1 <= ahead <= SHORTCUT:
            reached += ahead
            waiting = 0
            if reached == length:
                return reached, True, steps


def genes(options):
    """How many numbers evolution tunes: see shape()."""
    return options["rays"] + 2


def shape(numbers):
    """The weights of a driver, from the numbers that evolution tunes.

    Turning left is the mirror image of turning right: the wheel weighs each line against the one on the other side, and
    the pedal adds both. So there is one number for each pair of lines and the wheel, then how sure the driver must be
    before it turns, then for the pedal: the line ahead, each pair, the speed, and the bias.
    """
    pairs = len(numbers) // 2 - 2
    steer, sure, ahead, brake, (speed, bias) = np.split(numbers, [pairs, pairs + 1, pairs + 2, 2 * pairs + 2])
    wheel = steer * SURE / max(sure[0], 0.01)  # every driver turns past the same answer
    lines = np.column_stack([[*-wheel, 0, *wheel[::-1]], [*brake, *ahead, *brake[::-1]]])
    return np.concatenate([lines.ravel(), [0, speed, 0, bias]])


def grade(weights, oval, tracks):
    """The average grade of some races: the share of the track, then a bonus for the finish, much bigger when it is fast."""
    total = 0
    for one in tracks:
        reached, finished, steps = drive(weights, oval, *one)
        # Without a finish, staying on the road a little longer is already better.
        total += 1 + 3 * (6 * one[2] / steps) ** 2 + 1 if finished else reached / one[2] + 0.0005 * min(steps, 600)
    return total / len(tracks)


def rate(genomes, neurons, options, games, past):
    oval, tracks = np.array(racer.oval(options["rays"])[1:]), [track(seed) for seed in games]
    return [grade(weights, oval, tracks) for weights in genomes]


def measure(weights, neurons, options, seeds):
    """The average % of the track driven, the % of tracks finished, and the average seconds of those."""
    oval = np.array(racer.oval(options["rays"])[1:])
    runs = [(*drive(weights, oval, *track(seed)), track(seed)[2]) for seed in seeds]
    times = [steps * racer.Game.step_ms / 1000 for _, finished, steps, _ in runs if finished]
    return {
        "score": sum(100 * reached // length for reached, _, _, length in runs) / len(runs),
        "full": 100 * len(times) / len(runs),
        "seconds": sum(times) / len(times) if times else None,
    }
