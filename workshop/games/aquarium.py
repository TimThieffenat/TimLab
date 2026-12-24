"""How the bird flies in the room of the Sandbox page, where the characters of the games live together.

The room is full of boxes [x0, y0, z0, x1, y1, z1], in meters, y pointing up. The bird goes from one spot to the next, drawn
at random, without touching a box. The exact copy of site/src/demos/aquarium/game.js: tests/aquarium.test.js compares both. No
sin nor cos, because Python and JavaScript round them differently.
"""

import numpy as np
from numba import njit

SIDE = 12.0  # of the room
D = 0.7071067811865476
# Nothing right behind it, nor behind on its right: without these two rays, it flies as well and crashes no more often.
AROUND = np.array([[1, 0], [D, D], [0, 1], [-D, -D], [0, -1], [D, -D]])
SIGHT = 3.0  # how far it sees a box

BIRD_STEP = 0.05  # seconds, one decision
BIRD_HALF = 0.28  # half its size
BIRD_TOP = 3.5  # the room has no ceiling: the bird does not go higher
GRAVITY = 6.0
FLAP = 2.1  # upward speed after a flap, whatever it was before, as in Flappy
REST = 5  # decisions before the wings can flap again
SINK = 1.6  # its open wings slow the fall
SPOT = 0.6  # close enough to its spot


@njit(cache=True)
def ray(boxes, x, z, dx, dz, half, low, high):
    """How far something this wide can go in a direction before it touches a box between two heights, or a wall."""
    close = SIGHT
    for at, way in ((x, dx), (z, dz)):
        if way > 1e-9:
            close = min(close, max(0.0, (SIDE - half - at) / way))
        elif way < -1e-9:
            close = min(close, max(0.0, (half - at) / way))
    for o in boxes:
        if o[4] <= low or o[1] >= high:
            continue
        enter, leave = -1e9, 1e9
        for at, way, a, b in ((x, dx, o[0] - half, o[3] + half), (z, dz, o[2] - half, o[5] + half)):
            if abs(way) < 1e-9:
                if at <= a or at >= b:
                    enter, leave = 1.0, 0.0
                    break
                continue
            one, two = (a - at) / way, (b - at) / way
            enter, leave = max(enter, min(one, two)), min(leave, max(one, two))
        if enter < leave and leave > 0:
            close = min(close, max(0.0, enter))
    return close


@njit(cache=True)
def touches(boxes, x, z, half, low, high):
    """If something this wide, between two heights, is in a box or in a wall."""
    if x < half or z < half or x > SIDE - half or z > SIDE - half:
        return True
    for o in boxes:
        if x + half > o[0] and x - half < o[3] and z + half > o[2] and z - half < o[5] and high > o[1] and low < o[4]:
            return True
    return False


@njit(cache=True)
def sense(boxes, x, z, hx, hz, half, low, high, seen, first):
    """Six rays around where it heads, 0 for nothing in sight and 1 for a box that it touches."""
    for n in range(6):
        a, c = AROUND[n, 0], AROUND[n, 1]
        seen[first + n] = 1 - ray(boxes, x, z, hx * a - hz * c, hz * a + hx * c, half, low, high) / SIGHT


@njit(cache=True)
def toward(x, z, hx, hz, tx, tz, seen, first):
    """Its spot: ahead or behind, on its right or its left, and how close."""
    dx, dz = tx - x, tz - z
    far = np.sqrt(dx * dx + dz * dz) + 1e-9
    seen[first] = (dx * hx + dz * hz) / far
    seen[first + 1] = (dz * hx - dx * hz) / far
    seen[first + 2] = 1 - min(far, 6.0) / 6.0


# The bird: x, y, z, speed ahead, speed up, where it heads (x, z), decisions before its next flap.
BIRD_INPUTS, BIRD_OUTPUTS = 15, 3


@njit(cache=True)
def bird_look(b, boxes, spot, seen):
    x, y, z = b[0], b[1], b[2]
    toward(x, z, b[5], b[6], spot[0], spot[2], seen, 0)
    seen[3] = max(-1.0, min(1.0, spot[1] - y))
    seen[4], seen[5], seen[6] = b[3] / 2, b[4] / 2, b[7] / REST
    under = 0.0
    for o in boxes:
        if o[4] <= y and x + BIRD_HALF > o[0] and x - BIRD_HALF < o[3] and z + BIRD_HALF > o[2] and z - BIRD_HALF < o[5]:
            under = max(under, o[4])
    seen[7] = 1 - min(y - under, 2.0) / 2
    seen[8] = 1 - min(BIRD_TOP - y, 2.0) / 2
    sense(boxes, x, z, b[5], b[6], BIRD_HALF, y - 0.35, y + 0.35, seen, 9)


@njit(cache=True)
def bird_step(b, action):
    """action: flap, turn, go faster, each from -1 to 1."""
    flap, turn, go = action[0], action[1], action[2]
    b[7] = max(0.0, b[7] - 1)
    b[4] = max(-SINK, b[4] - GRAVITY * BIRD_STEP)
    if flap > 0 and b[7] == 0:
        b[4], b[7] = FLAP, REST
        b[3] += 0.35 * (1 + go)
    b[3] *= 0.93  # the air
    u = 0.09 * max(-1.0, min(1.0, turn))
    c, s = (1 - u * u) / (1 + u * u), 2 * u / (1 + u * u)
    b[5], b[6] = b[5] * c - b[6] * s, b[6] * c + b[5] * s
    b[0] += b[5] * b[3] * BIRD_STEP
    b[2] += b[6] * b[3] * BIRD_STEP
    b[1] += b[4] * BIRD_STEP


@njit(cache=True)
def bird_hits(b, boxes):
    return b[1] < 0.3 or b[1] > BIRD_TOP or touches(boxes, b[0], b[2], BIRD_HALF, b[1] - 0.25, b[1] + 0.25)
