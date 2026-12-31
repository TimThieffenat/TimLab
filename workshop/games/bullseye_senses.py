"""What the second network of Bullseye receives, and what its answers do. site/src/demos/bullseye/driver.js is a copy."""

import numpy as np
from numba import njit

from games.bullseye import AIR, BEGUN, DONE, EYE, OFF, OVER, PITCH, RELOAD, RELOADING, RISE, SPEED, UP, VX, VZ, X, Y, YAW, Z, advance, place, shoot, sight
from games.bullseye_camera import COLUMNS, ROWS, looking, on_screen

WAYS = 12  # directions of the ground, from left to right
HOPS = 6  # those in the middle, where a jump may help
FACTS = 4  # about each target: is there one, its side, its height, how close it is
TARGETS = 3  # the two red ones nearest to the sight, and the green one
FEEL = 5
SEEN = WAYS + HOPS + FACTS * TARGETS + FEEL
ACTIONS = 6
AHEAD_, ASIDE_, TURN, LIFT, LEAP_, FIRE = range(ACTIONS)
HOLD = 2  # steps between two decisions
TURNING, LIFTING = 0.16, 0.08  # radians per step at most
# In a mirror: left and right swap places, and what goes to a side changes sign.
_facts = WAYS + HOPS
MIRROR = np.r_[np.arange(WAYS)[::-1], WAYS + np.arange(HOPS)[::-1], np.arange(_facts, SEEN)]
SIGNS = np.ones(SEEN)
SIGNS[[_facts + 1, _facts + FACTS + 1, _facts + 2 * FACTS + 1, SEEN - FEEL + 1]] = -1
OUT_SIGNS = np.array([1.0, -1.0, -1.0, 1.0, 1.0, 1.0])


@njit
def closeness(gap):
    return 1 / (1 + max(0.0, gap) / 4)


@njit
def notice(seen, red, right, up, close):
    """Keeps a target if it is one of the nearest to the sight."""
    first, last = (0, 2) if red else (2, 3)
    off = right * right + up * up
    for place_ in range(first, last):
        at = WAYS + HOPS + place_ * FACTS
        if seen[at] == 0 or off < seen[at + 1] ** 2 + seen[at + 2] ** 2:
            for other in range(last - 1, place_, -1):
                to = WAYS + HOPS + other * FACTS
                seen[to : to + FACTS] = seen[to - FACTS : to]
            seen[at], seen[at + 1], seen[at + 2], seen[at + 3] = 1, right, up, close
            return


@njit
def feel(player, seen):
    s, c = np.sin(player[YAW]), np.cos(player[YAW])
    at = SEEN - FEEL
    seen[at] = (-s * player[VX] - c * player[VZ]) / SPEED
    seen[at + 1] = (c * player[VX] - s * player[VZ]) / SPEED
    seen[at + 2] = 1.0 if player[AIR] else 0.0
    seen[at + 3] = player[RELOADING] / RELOAD
    seen[at + 4] = 2 * player[PITCH]


@njit
def act(player, marks, boxes, legs, targets, long, action):
    """Two steps of the game. The answers go from -1 to 1. Squared, a small one aims and a large one turns around."""
    for _ in range(HOLD):
        player[YAW] -= action[TURN] * abs(action[TURN]) * TURNING
        player[PITCH] = min(0.9, max(-0.9, player[PITCH] + action[LIFT] * abs(action[LIFT]) * LIFTING))
        if action[FIRE] > 0:
            shoot(player, marks, boxes, targets)
        advance(player, marks, boxes, legs, targets, long, action[AHEAD_], action[ASIDE_], action[LEAP_] > 0)


@njit
def truth_targets(player, marks, boxes, targets, seen):
    """The best the CNN could tell about the targets, without its picture: the game knows."""
    axes = looking(player)
    for n in range(len(targets)):
        mark = marks[n]
        if mark[UP] < RISE or mark[OVER] or mark[OFF] >= 0:
            continue
        x, z = place(targets[n], mark)
        dx, dy, dz = x - player[X], targets[n, 2] - player[Y] - EYE, z - player[Z]
        ahead, right, up = on_screen(axes, dx, dy, dz)
        if ahead < 0.3 or abs(right) > 1 or abs(up) > ROWS / COLUMNS:
            continue
        if sight(player, marks, boxes, targets, dx, dy, dz)[2] == n:
            notice(seen, mark[0] == 1, right, up, closeness(ahead))
