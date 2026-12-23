"""The physics of games/walker.py for many walkers at once: training spends nearly all its time there.

Every array has one column per walker, so that the processor moves several of them with each instruction. The numbers are
exactly those of games/walker.py, to the last bit: test_walker.py checks it. Any change there must be made here too.
"""

import llvmlite.binding
import numpy as np
from numba import njit

from games.walker import DAMPING, FRICTION, GRAVITY, H, STIFFNESS, STRENGTH, SUBSTEPS, around

# LLVM gives up on loops that touch many rows, for fear that they overlap, unless it may check more of them first.
llvmlite.binding.set_option("", "-runtime-memory-check-threshold=1000")


@njit(error_model="numpy")
def aim(leg, count, action, wide, goals):
    """cos and sin of the two angles each leg aims at. They stay the same during a whole decision."""
    for n in range(count):
        side = leg[8 + n]
        for w in range(wide):
            u = 0.45 * min(1.0, max(-1.0, action[2 * n, w]))
            goals[4 * n, w], goals[4 * n + 1, w] = around(u, leg[4], side * leg[5])
            u = -side * (leg[3] + 0.4 * min(1.0, max(-1.0, action[2 * n + 1, w])))
            goals[4 * n + 2, w], goals[4 * n + 3, w] = around(u, leg[6], -side * leg[7])


@njit(error_model="numpy")
def along(x, y, a, b, length, dx, dy, wide):
    """Direction of the rod from a to b."""
    for w in range(wide):
        dx[w] = (x[b, w] - x[a, w]) / length
        dy[w] = (y[b, w] - y[a, w]) / length


@njit(error_model="numpy")
def spin(vx, vy, a, b, length, dx, dy, out, wide):
    """How fast that rod turns."""
    for w in range(wide):
        out[w] = (dx[w] * (vy[b, w] - vy[a, w]) - dy[w] * (vx[b, w] - vx[a, w])) / length


@njit(error_model="numpy")
def motor(dx, dy, bx, by, cos, sin, fast, slow, out, wide):
    """Torque that brings the direction d to the direction b, turned by an angle."""
    for w in range(wide):
        ex, ey = bx[w] * cos[w] - by[w] * sin[w], bx[w] * sin[w] + by[w] * cos[w]
        gap = dx[w] * ey - dy[w] * ex
        sign = 1.0 if gap > 0 else -1.0
        gap = sign if dx[w] * ex + dy[w] * ey < 0 else gap
        pull = STIFFNESS * gap - DAMPING * (fast[w] - slow[w])
        pull = pull if pull > -STRENGTH else -STRENGTH
        out[w] = pull if pull < STRENGTH else STRENGTH


@njit(error_model="numpy")
def push(vx, vy, inverse, a, b, dx, dy, length, torque, sign, wide):
    """Turns the rod from a to b, by pushing its two ends in opposite directions."""
    ia, ib = inverse[a], inverse[b]
    for w in range(wide):
        force = sign * torque[w] / length * H
        vx[a, w] += dy[w] * force * ia
        vy[a, w] -= dx[w] * force * ia
        vx[b, w] -= dy[w] * force * ib
        vy[b, w] += dx[w] * force * ib


@njit(error_model="numpy")
def advance(x, y, vx, vy, ox, oy, down, fallen, reached, inverse, rods, lengths, leg, count, goals, rows, wide):
    """One decision for every walker. fallen becomes 1 for those that fall, and reached keeps where. rows is a scratch
    array of 12 rows.
    """
    points = len(inverse)
    first = points - 3 * count
    thigh, shin, width = leg[0], leg[1], lengths[0]
    rx, ry, qx, qy, turning = rows[0], rows[1], rows[2], rows[3], rows[4]
    ax, ay, bx, by, swing, bend, torque = rows[5], rows[6], rows[7], rows[8], rows[9], rows[10], rows[11]
    for _ in range(SUBSTEPS):
        along(x, y, 0, 1, width, rx, ry, wide)
        spin(vx, vy, 0, 1, width, rx, ry, turning, wide)
        for w in range(wide):
            qx[w], qy[w] = ry[w], -rx[w]  # straight down from the body
        for n in range(count):
            hip, knee = 3 + n // 2, first + 3 * n
            along(x, y, hip, knee, thigh, ax, ay, wide)
            along(x, y, knee, knee + 1, shin, bx, by, wide)
            spin(vx, vy, hip, knee, thigh, ax, ay, swing, wide)
            spin(vx, vy, knee, knee + 1, shin, bx, by, bend, wide)
            motor(ax, ay, qx, qy, goals[4 * n], goals[4 * n + 1], swing, turning, torque, wide)
            push(vx, vy, inverse, hip, knee, ax, ay, thigh, torque, 1.0, wide)
            push(vx, vy, inverse, 0, 1, rx, ry, width, torque, -1.0, wide)
            motor(bx, by, ax, ay, goals[4 * n + 2], goals[4 * n + 3], bend, swing, torque, wide)
            push(vx, vy, inverse, knee, knee + 1, bx, by, shin, torque, 1.0, wide)
            push(vx, vy, inverse, hip, knee, ax, ay, thigh, torque, -1.0, wide)
        for i in range(points):
            for w in range(wide):
                vy[i, w] -= GRAVITY * H
                ox[i, w], oy[i, w] = x[i, w], y[i, w]
                x[i, w] += vx[i, w] * H
                y[i, w] += vy[i, w] * H
                down[i, w] = 0.0
        for _ in range(3):
            for r in range(len(lengths)):
                a, b, want = rods[r, 0], rods[r, 1], lengths[r]
                ia, ib = inverse[a], inverse[b]
                for w in range(wide):
                    dx, dy = x[b, w] - x[a, w], y[b, w] - y[a, w]
                    length = np.sqrt(dx * dx + dy * dy)
                    part = (length - want) / (length * (ia + ib))
                    x[a, w] += dx * part * ia
                    y[a, w] += dy * part * ia
                    x[b, w] -= dx * part * ib
                    y[b, w] -= dy * part * ib
            for i in range(points):
                for w in range(wide):
                    high, at = y[i, w], x[i, w]
                    grip = -high * FRICTION
                    slide = at - ox[i, w]
                    slide = slide if slide > -grip else -grip
                    slide = slide if slide < grip else grip
                    x[i, w] = at - slide if high < 0 else at
                    y[i, w] = 0.0 if high < 0 else high
                    down[i, w] = 1.0 if high < 0 else down[i, w]
        for i in range(points):
            for w in range(wide):
                vx[i, w], vy[i, w] = (x[i, w] - ox[i, w]) / H, (y[i, w] - oy[i, w]) / H
        # Only feet may touch the ground.
        for w in range(wide):
            reached[w] = reached[w] if fallen[w] > 0 else x[0, w] + x[1, w]
        for i in range(points):
            if i < first or (i - first) % 3 == 0:
                for w in range(wide):
                    fallen[w] = fallen[w] if fallen[w] > down[i, w] else down[i, w]


@njit(error_model="numpy")
def look(x, y, vx, vy, down, lengths, leg, count, beat, seen, wide):
    """What each AI sees, as in games/walker.py."""
    thigh, shin = leg[0], leg[1]
    first = len(x) - 3 * count
    width = lengths[0]
    for w in range(wide):
        rx, ry = (x[1, w] - x[0, w]) / width, (y[1, w] - y[0, w]) / width
        seen[0, w] = 2 * ry
        seen[1, w] = (rx * (vy[1, w] - vy[0, w]) - ry * (vx[1, w] - vx[0, w])) / width / 4
        seen[2, w] = (vx[0, w] + vx[1, w]) / 4
        seen[3, w] = (vy[0, w] + vy[1, w]) / 4
        seen[4, w] = 2 * (y[3, w] / (thigh + shin) - 0.8)
        seen[5, w], seen[6, w] = beat[0, w], beat[1, w]
    for n in range(count):
        hip, knee, side = 3 + n // 2, first + 3 * n, leg[8 + n]
        for w in range(wide):
            rx, ry = (x[1, w] - x[0, w]) / width, (y[1, w] - y[0, w]) / width
            ax, ay = (x[knee, w] - x[hip, w]) / thigh, (y[knee, w] - y[hip, w]) / thigh
            bx, by = (x[knee + 1, w] - x[knee, w]) / shin, (y[knee + 1, w] - y[knee, w]) / shin
            cos, sin = leg[4], side * leg[5]
            seen[7 + 3 * n, w] = (ax * cos + ay * sin) * rx + (ay * cos - ax * sin) * ry
            cos, sin = leg[6], -side * leg[7]
            seen[8 + 3 * n, w] = -side * (ax * (by * cos - bx * sin) - ay * (bx * cos + by * sin))
            seen[9 + 3 * n, w] = max(down[knee + 1, w], down[knee + 2, w])
