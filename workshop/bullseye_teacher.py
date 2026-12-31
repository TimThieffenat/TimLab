"""A programmed player for Bullseye: it knows the course, and only aims at the targets the camera would show. It is the first
teacher of the runner (train_bullseye_copy.py): by chance alone, a network never learns to aim."""

import numpy as np
from numba import njit

from games.bullseye import AHEAD, AIR, HALF, LEG, PITCH, RELOADING, X, Y, YAW, Z
from games.bullseye_senses import ACTIONS, FACTS, HOPS, LIFTING, TURNING, WAYS

TALL_CRATE = 1.1
LOOK = 7.0  # meters


@njit
def solid(boxes, x, y, z):
    for box in boxes:
        if box[0] < x < box[3] and box[1] < y < box[4] and box[2] < z < box[5]:
            return True
    return False


@njit
def hole(boxes, x, y, z):
    for down in (0.2, 0.7, 1.2, 1.7, 2.2):
        if solid(boxes, x, y - down, z):
            return False
    return True


@njit
def goal(player, boxes, legs, solids):
    """Where to run: a point of the course a little ahead, beside the tall crates. solids: how many of the boxes are not crates."""
    n = int(player[LEG])
    leg = legs[n]
    ax, az = AHEAD[int(leg[4])]
    dx, dz = player[X] - leg[1], player[Z] - leg[3]
    at = dx * ax + dz * az
    side = 0.0
    for box in boxes[solids:]:
        if box[4] - leg[2] < TALL_CRATE or abs(box[1] - leg[2]) > 0.05:
            continue
        a = (box[0] - leg[1]) * ax + (box[2] - leg[3]) * az, (box[3] - leg[1]) * ax + (box[5] - leg[3]) * az
        s = -(box[0] - leg[1]) * az + (box[2] - leg[3]) * ax, -(box[3] - leg[1]) * az + (box[5] - leg[3]) * ax
        first, last, left, right = min(a), max(a), min(s), max(s)
        if left > leg[8] or right < -leg[8] or first < 0 or first > leg[7]:
            continue
        if first - 3.0 < at < last + 0.3:
            side = (left - leg[8]) / 2 if left + leg[8] > leg[8] - right else (right + leg[8]) / 2
            break
    along = at + 1.6
    if abs(-dx * az + dz * ax - side) > 0.6 and hole(boxes, player[X] + ax * 1.9, player[Y], player[Z] + az * 1.9):
        along = at - 0.3  # in front of a gap: first in line with it, or the jump goes across and falls short
    return leg[1] + ax * along - az * side, leg[3] + az * along + ax * side


@njit
def ahead_of(player, legs, far):
    """The point of the course that far ahead: to look into a turn before being there."""
    n = int(player[LEG])
    leg = legs[n]
    ax, az = AHEAD[int(leg[4])]
    at = (player[X] - leg[1]) * ax + (player[Z] - leg[3]) * az + far
    if n + 1 < len(legs):
        after = legs[n + 1]
        corner = (after[1] - leg[1]) * ax + (after[3] - leg[3]) * az
        if at > corner:
            bx, bz = AHEAD[int(after[4])]
            return after[1] + bx * (at - corner), after[3] + bz * (at - corner)
    return leg[1] + ax * at, leg[3] + az * at


@njit
def turn_to(angle):
    return np.arctan2(np.sin(angle), np.cos(angle))


@njit
def root(value, most):
    """The answer that turns by that much in a step."""
    return np.sign(value) * min(0.95, np.sqrt(abs(value) / most))


@njit
def teach(player, boxes, legs, solids, seen, action):
    x, z = goal(player, boxes, legs, solids)
    dx, dz = x - player[X], z - player[Z]
    far = max(1e-6, np.sqrt(dx * dx + dz * dz))
    wx, wz = dx / far, dz / far
    red = WAYS + HOPS
    aims = seen[red] > 0
    slow, action[5] = 1.0, -0.95
    if aims:
        right, up, ahead = seen[red + 1], seen[red + 2], 4 / seen[red + 3] - 4
        yaw, pitch = -np.arctan(right), np.arctan(up)
        if max(abs(right), abs(up)) * ahead < 0.09:
            action[5] = 0.95
        if ahead < 7:
            slow = 0.45
    else:
        tx, tz = ahead_of(player, legs, LOOK)
        yaw, pitch = turn_to(np.arctan2(player[X] - tx, player[Z] - tz) - player[YAW]), -player[PITCH]
    action[2] = root(-max(-0.13, min(0.13, 0.35 * yaw)), TURNING)
    action[3] = root(max(-0.08, min(0.08, 0.35 * pitch)), LIFTING)
    gap = hole(boxes, player[X] + wx * 0.6, player[Y], player[Z] + wz * 0.6)
    step = solid(boxes, player[X] + wx * (HALF + 0.85), player[Y] + 0.45, player[Z] + wz * (HALF + 0.85))
    action[4] = 0.95 if not player[AIR] and (gap or step) else -0.95
    if action[4] < 0 and not player[AIR] and hole(boxes, player[X] + wx * 0.95, player[Y], player[Z] + wz * 0.95):
        action[4] = 0.0  # a little early, but good enough: the pupil is free to choose
    if gap or step or player[AIR]:
        slow = 1.0
    s, c = np.sin(player[YAW]), np.cos(player[YAW])
    if not player[AIR]:  # it looks where it runs: nobody could copy a run toward what the camera does not show
        slow *= max(0.25, min(1.0, 1.5 * (-s * wx - c * wz)))
    action[0], action[1] = 0.95 * slow * (-s * wx - c * wz), 0.95 * slow * (c * wx - s * wz)
