"""Parkour: a sliding block goes from one floating platform to the next, above the void, as fast as it can.

The physics is in blocks.py. site/src/demos/parkour/game.js is the exact copy of this file. A course is a list of
platforms, one row each: x, height and z of the middle of the top, and half the width. The checkpoint of a platform is at its
middle, and the block only has to touch it, even in the air.
"""

import numpy as np
from numba import njit

THICK = 0.5
TOUCH = 0.6  # distance from a checkpoint that counts


def lay(steps):
    """The platforms of a course. steps: for each platform after the first one, how much the way turns (tangent of half the
    angle, right when positive), the hole to jump, half the width of the platform, and the step up or down."""
    course, dx, dz = [[0.0, 0.0, 0.0, 1.5]], 1.0, 0.0
    for t, gap, half, rise in steps:
        cos, sin = (1 - t * t) / (1 + t * t), 2 * t / (1 + t * t)
        dx, dz = dx * cos - dz * sin, dz * cos + dx * sin
        x, y, z, before = course[-1]
        far = (before + half) / max(abs(dx), abs(dz)) + gap
        course.append([x + dx * far, y + rise, z + dz * far, half])
    return np.array(course)


COURSES = {
    "line": lay([(0, 1.4 + 0.12 * p, 1.4 - 0.05 * p, 0) for p in range(12)]),
    "slalom": lay([(0.42 if p // 2 % 2 else -0.42, 1.5, 1.2, 0) for p in range(14)]),
    "stairs": lay([(0 if p % 4 else (0.4 if p % 8 else -0.4), 1.2, 1.2, 0.6 if p < 7 else -0.6) for p in range(14)]),
    "spiral": lay([(0.27, 1.4, 1.1, 0.5) for p in range(16)]),
}


def make(level, rng, count=16):
    """A random course. level goes from 0, a floor without holes, to 1."""
    steps = []
    for _ in range(count):
        a, b, c, d = rng.random(4)
        wide = 1.6 - 0.7 * level * b
        steps.append(((2 * a - 1) * (0.2 + 0.8 * level), level * (0.6 + 1.8 * c), wide, level * (1.2 * d - 0.6)))
    return lay(steps)


def blocks(course):
    """The platforms as the boxes of blocks.py."""
    x, y, z, half = course.T
    return np.stack([x - half, y - THICK, z - half, x + half, y, z + half], 1)


@njit
def touched(s, course, target):
    dx, dz = course[target, 0] - s[0], course[target, 2] - s[2]
    return dx * dx + dz * dz < TOUCH * TOUCH and abs(course[target, 1] - s[1]) < 1.0


@njit
def lost(s, course, target, every=1):
    """target: the next checkpoint. every: how many platforms there are from one checkpoint to the next."""
    return s[1] < course[max(0, target - every):target + 1, 1].min() - 1.5
