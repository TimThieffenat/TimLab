"""Walker: a body with legs, seen from the side, that has to walk without ever falling, or be the first at 100 metres.

    walker = Walker("person", "human", 2)
    walker.step([0.5, -1, ...])   # one number from -1 to 1 per joint: the hip then the knee of each leg

The rules are rewritten in JavaScript in site/src/demos/walker/game.js and must match exactly, so there is no sin or cos
here: Python and JavaScript round them differently. Units are metres, kilograms and seconds. Numba compiles the physics:
training plays millions of steps.
"""

import numpy as np
from numba import njit

# Three points of each body besides its hips: back, front and head. `hips` is half the distance between the end hips, and
# the weight does not include the legs.
BODIES = {
    "person": {"points": [(-0.13, 0.5), (0.13, 0.5), (0.0, 0.8)], "hips": 0.12, "weight": 40},
    "animal": {"points": [(-0.5, 0.28), (0.5, 0.28), (0.8, 0.55)], "hips": 0.45, "weight": 50},
    "ball": {"points": [(-0.36, 0.34), (0.36, 0.34), (0.0, 0.7)], "hips": 0.22, "weight": 40},
    "worm": {"points": [(-0.95, 0.1), (0.95, 0.1), (1.2, 0.3)], "hips": 0.8, "weight": 50},
}
# Lengths of the thigh, shin and foot. knee is 1 when it points forwards, -1 backwards. hip and fold are the cos and sin of
# the angles around which the two joints move, and bend the usual bend of the knee. A spider keeps its knees up in the air,
# those of the back turned backwards.
LEGS = {
    "human": {"thigh": 0.45, "shin": 0.45, "foot": 0.18, "knee": 1.0, "hip": (1.0, 0.0), "fold": (1.0, 0.0), "bend": 0.42},
    "bird": {"thigh": 0.34, "shin": 0.56, "foot": 0.22, "knee": -1.0, "hip": (1.0, 0.0), "fold": (1.0, 0.0), "bend": 0.42},
    "short": {"thigh": 0.26, "shin": 0.24, "foot": 0.16, "knee": 1.0, "hip": (1.0, 0.0), "fold": (1.0, 0.0), "bend": 0.42},
    "spider": {"thigh": 0.36, "shin": 0.8, "foot": 0.1, "knee": 1.0, "hip": (-0.28, 0.96), "fold": (0.0, 1.0), "bend": 0.17},
}
COUNTS = [2, 4, 6, 8]  # legs, two on each hip. Only the worm has room for 8

STEPS_PER_SECOND = 30  # decisions
SUBSTEPS = 16  # physics between two decisions
GOAL = 100  # metres of a race
RACE_LIMIT = 90 * STEPS_PER_SECOND  # then it is stopped. An endless walk only stops at a fall
H = 1 / (STEPS_PER_SECOND * SUBSTEPS)
GRAVITY = 9.81
FRICTION = 0.9
STRENGTH = 450.0  # most a joint can push, in newton metres
STIFFNESS = 1000.0
DAMPING = 16.0
# The beat: a hand that goes round once every 27 steps. cos and sin of the angle it covers in one step.
BEAT_COS = 0.9730448705798238
BEAT_SIN = 0.2306158707424402


def shapes():
    """The names of all the walkers, such as person-human-2."""
    return [f"{body}-{legs}-{count}" for count in COUNTS for body in BODIES for legs in LEGS if count < 8 or body == "worm"]


def build(body, legs, count):
    """Points, masses and rods of a walker standing straight, as arrays for the physics."""
    shape, leg = BODIES[body], LEGS[legs]
    hips = count // 2
    xs = [x for x, _ in shape["points"]]
    ys = [y for _, y in shape["points"]]
    for n in range(hips):
        xs.append(0.0 if hips == 1 else shape["hips"] * (2 * n / (hips - 1) - 1))
        ys.append(0.0)
    masses = [shape["weight"] / len(xs)] * len(xs)
    rods = [(a, b) for a in range(len(xs)) for b in range(a)]
    for n in range(count):
        hip = 3 + n // 2
        knee = len(xs)
        xs += [xs[hip], xs[hip], xs[hip] + leg["foot"]]
        ys += [-leg["thigh"], -leg["thigh"] - leg["shin"], -leg["thigh"] - leg["shin"]]
        masses += [2.5, 1.5, 0.5]
        rods += [(knee, hip), (knee + 1, knee), (knee + 2, knee + 1), (knee + 2, knee)]
    lengths = []
    for a, b in rods:
        dx, dy = xs[b] - xs[a], ys[b] - ys[a]
        lengths.append(float(np.sqrt(dx * dx + dy * dy)))
    # Which way each knee points.
    sides = [-leg["knee"] if legs == "spider" and xs[3 + n // 2] < 0 else leg["knee"] for n in range(count)]
    return (
        np.array(xs), np.array(ys), 1 / np.array(masses), np.array(rods, dtype=np.int64), np.array(lengths),
        np.array([leg["thigh"], leg["shin"], leg["foot"], leg["bend"], *leg["hip"], *leg["fold"], *sides]),
    )


@njit(cache=True)
def around(u, cos, sin):
    """cos and sin of an angle added to another. u is the tangent of half of it, which avoids calling them."""
    c, s = (1 - u * u) / (1 + u * u), 2 * u / (1 + u * u)
    return c * cos - s * sin, s * cos + c * sin


@njit(cache=True)
def start(x, y, leg, count, draws):
    """Moves each leg a little, using one number from 0 to 1 per joint, then puts the lowest point on the ground."""
    thigh, shin, foot = leg[0], leg[1], leg[2]
    first = len(x) - 3 * count
    low = 0.0
    for n in range(count):
        hip, knee, side = 3 + n // 2, first + 3 * n, leg[8 + n]
        c, s = around(0.4 * draws[2 * n] - 0.2, leg[4], side * leg[5])
        dx, dy = s, -c
        c, s = around(-side * (0.05 + 0.2 * draws[2 * n + 1]), leg[6], -side * leg[7])
        ex, ey = dx * c - dy * s, dx * s + dy * c
        x[knee], y[knee] = x[hip] + dx * thigh, y[hip] + dy * thigh
        x[knee + 1], y[knee + 1] = x[knee] + ex * shin, y[knee] + ey * shin
        x[knee + 2], y[knee + 2] = x[knee + 1] - ey * foot, y[knee + 1] + ex * foot
        low = min(low, y[knee + 1], y[knee + 2])
    for i in range(len(y)):
        y[i] -= low


@njit(cache=True)
def push(vx, vy, inverse, a, b, dx, dy, length, torque):
    """Turns the rod from a to b, whose direction is (dx, dy), by pushing its two ends in opposite directions."""
    force = torque / length * H
    vx[a] += dy * force * inverse[a]
    vy[a] -= dx * force * inverse[a]
    vx[b] -= dy * force * inverse[b]
    vy[b] += dx * force * inverse[b]


@njit(cache=True)
def motor(dx, dy, ex, ey, spin):
    """Torque that brings the direction d to the direction e."""
    gap = dx * ey - dy * ex
    if dx * ex + dy * ey < 0:
        gap = 1.0 if gap > 0 else -1.0
    return min(STRENGTH, max(-STRENGTH, STIFFNESS * gap - DAMPING * spin))


@njit(cache=True)
def advance(x, y, vx, vy, down, inverse, rods, lengths, leg, count, action):
    """One decision: the joints aim at the angles in `action`. Returns True if the walker has fallen."""
    thigh, shin = leg[0], leg[1]
    points = len(x)
    first = points - 3 * count
    width = lengths[0]  # the first rod joins the back and the front
    ox, oy = np.empty(points), np.empty(points)
    for _ in range(SUBSTEPS):
        rx, ry = (x[1] - x[0]) / width, (y[1] - y[0]) / width
        turning = (rx * (vy[1] - vy[0]) - ry * (vx[1] - vx[0])) / width
        for n in range(count):
            hip, knee, side = 3 + n // 2, first + 3 * n, leg[8 + n]
            foot = knee + 1
            ax, ay = (x[knee] - x[hip]) / thigh, (y[knee] - y[hip]) / thigh
            bx, by = (x[foot] - x[knee]) / shin, (y[foot] - y[knee]) / shin
            swing = (ax * (vy[knee] - vy[hip]) - ay * (vx[knee] - vx[hip])) / thigh
            bend = (bx * (vy[foot] - vy[knee]) - by * (vx[foot] - vx[knee])) / shin
            c, s = around(0.45 * min(1.0, max(-1.0, action[2 * n])), leg[4], side * leg[5])
            torque = motor(ax, ay, ry * c + rx * s, ry * s - rx * c, swing - turning)
            push(vx, vy, inverse, hip, knee, ax, ay, thigh, torque)
            push(vx, vy, inverse, 0, 1, rx, ry, width, -torque)
            c, s = around(-side * (leg[3] + 0.4 * min(1.0, max(-1.0, action[2 * n + 1]))), leg[6], -side * leg[7])
            torque = motor(bx, by, ax * c - ay * s, ax * s + ay * c, bend - swing)
            push(vx, vy, inverse, knee, foot, bx, by, shin, torque)
            push(vx, vy, inverse, hip, knee, ax, ay, thigh, -torque)
        for i in range(points):
            vy[i] -= GRAVITY * H
            ox[i], oy[i] = x[i], y[i]
            x[i] += vx[i] * H
            y[i] += vy[i] * H
            down[i] = 0.0
        for _ in range(3):
            for r in range(len(lengths)):
                a, b = rods[r, 0], rods[r, 1]
                dx, dy = x[b] - x[a], y[b] - y[a]
                length = np.sqrt(dx * dx + dy * dy)
                part = (length - lengths[r]) / (length * (inverse[a] + inverse[b]))
                x[a] += dx * part * inverse[a]
                y[a] += dy * part * inverse[a]
                x[b] -= dx * part * inverse[b]
                y[b] -= dy * part * inverse[b]
            for i in range(points):
                if y[i] < 0:
                    # The ground pushes back, and holds a point that does not slide too fast.
                    grip = -y[i] * FRICTION
                    y[i] = 0.0
                    x[i] -= min(grip, max(-grip, x[i] - ox[i]))
                    down[i] = 1.0
        for i in range(points):
            vx[i], vy[i] = (x[i] - ox[i]) / H, (y[i] - oy[i]) / H
        # Only feet may touch the ground.
        for i in range(points):
            if down[i] and (i < first or (i - first) % 3 == 0):
                return True
    return False


@njit(cache=True)
def look(x, y, vx, vy, down, lengths, leg, count, beat, seen):
    """What the AI sees: 7 numbers about the body, then 3 per leg."""
    thigh, shin = leg[0], leg[1]
    first = len(x) - 3 * count
    width = lengths[0]
    rx, ry = (x[1] - x[0]) / width, (y[1] - y[0]) / width
    seen[0] = 2 * ry
    seen[1] = (rx * (vy[1] - vy[0]) - ry * (vx[1] - vx[0])) / width / 4
    seen[2] = (vx[0] + vx[1]) / 4
    seen[3] = (vy[0] + vy[1]) / 4
    seen[4] = 2 * (y[3] / (thigh + shin) - 0.8)
    seen[5], seen[6] = beat[0], beat[1]
    for n in range(count):
        hip, knee, side = 3 + n // 2, first + 3 * n, leg[8 + n]
        ax, ay = (x[knee] - x[hip]) / thigh, (y[knee] - y[hip]) / thigh
        bx, by = (x[knee + 1] - x[knee]) / shin, (y[knee + 1] - y[knee]) / shin
        # Both angles are felt from the middle of what the joint can do.
        cos, sin = leg[4], side * leg[5]
        seen[7 + 3 * n] = (ax * cos + ay * sin) * rx + (ay * cos - ax * sin) * ry
        cos, sin = leg[6], -side * leg[7]
        seen[8 + 3 * n] = -side * (ax * (by * cos - bx * sin) - ay * (bx * cos + by * sin))
        seen[9 + 3 * n] = max(down[knee + 1], down[knee + 2])


@njit(cache=True)
def turn(beat):
    c, s = beat[0], beat[1]
    beat[0], beat[1] = c * BEAT_COS - s * BEAT_SIN, s * BEAT_COS + c * BEAT_SIN


def inputs(count):
    return 7 + 3 * count


def calm(draws):
    """The training starts from more varied positions, some of them hopeless."""
    return 0.35 + 0.3 * draws


class Walker:
    def __init__(self, body, legs, count, rng=lambda: 0.5, race=False):
        self.race = race
        self.count = count
        self.x, self.y, self.inverse, self.rods, self.lengths, self.leg = build(body, legs, count)
        start(self.x, self.y, self.leg, count, calm(np.array([rng() for _ in range(2 * count)])))
        self.vx, self.vy, self.down = np.zeros((3, len(self.x)))
        self.beat = np.array([1.0, 0.0])
        self.steps = 0
        self.fallen = False

    @property
    def distance(self):
        return float((self.x[0] + self.x[1]) / 2)  # it starts at 0

    @property
    def done(self):
        return self.fallen or (self.race and (self.distance >= GOAL or self.steps >= RACE_LIMIT))

    def observe(self):
        seen = np.empty(inputs(self.count))
        look(self.x, self.y, self.vx, self.vy, self.down, self.lengths, self.leg, self.count, self.beat, seen)
        return seen.tolist()

    def step(self, action):
        self.fallen = bool(advance(
            self.x, self.y, self.vx, self.vy, self.down, self.inverse, self.rods, self.lengths, self.leg, self.count,
            np.array(action, dtype=float),
        ))
        turn(self.beat)
        self.steps += 1
