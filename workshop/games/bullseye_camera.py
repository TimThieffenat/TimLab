"""What the AI of Bullseye sees: a small color picture, worked out ray by ray. Its CNN reads it.

site/src/demos/bullseye/camera.js is a copy: change one and you must change the other. The picture is as wide as it is far:
90 degrees from side to side. Colors go from 0 to 1.
"""

import numpy as np
from numba import njit

from games.bullseye import AHEAD, EYE, OFF, OVER, PITCH, RISE, UP, X, Y, YAW, Z, place

ROWS, COLUMNS = 28, 48
HALF_WIDE = COLUMNS / 2
SKY = np.array([0.13, 0.09, 0.22])
FLOOR, WALL, CRATE = np.array([0.42, 0.44, 0.48]), np.array([0.62, 0.62, 0.66]), np.array([0.62, 0.42, 0.22])
SHADES = np.array([0.7, 1.0, 0.85])  # of a face that looks along x, y, z
RED, WHITE, GREEN = np.array([1.0, 0.1, 0.1]), np.array([1.0, 0.95, 0.9]), np.array([0.1, 1.0, 0.35])
FINE = 4  # each dot of a target is cut in 4 by 4


@njit
def looking(player):
    """The way ahead, to the right and up, of the camera."""
    cy, sy, cp, sp = np.cos(player[YAW]), np.sin(player[YAW]), np.cos(player[PITCH]), np.sin(player[PITCH])
    return np.array([[-sy * cp, sp, -cy * cp], [cy, 0.0, -sy], [sy * sp, cp, cy * sp]])


@njit
def on_screen(axes, dx, dy, dz):
    """How far ahead a point is, then its place in the picture: 0 in the middle, 1 at the right edge, and the same scale upward."""
    ahead = dx * axes[0, 0] + dy * axes[0, 1] + dz * axes[0, 2]
    right = dx * axes[1, 0] + dy * axes[1, 1] + dz * axes[1, 2]
    up = dx * axes[2, 0] + dy * axes[2, 1] + dz * axes[2, 2]
    return ahead, right / max(ahead, 1e-6), up / max(ahead, 1e-6)


@njit
def picture(player, marks, boxes, targets, floors, walls, out, who):
    """Fills out [3, ROWS, COLUMNS] with colors, and who with the target seen at each dot, or -1. floors and walls: how many of
    the boxes they are, the others being crates."""
    axes = looking(player)
    eye = np.array([player[X], player[Y] + EYE, player[Z]])
    depth = np.full((ROWS, COLUMNS), 200.0)
    for color in range(3):
        out[color] = SKY[color]
    who[:] = -1
    for n in range(len(boxes)):
        box = boxes[n]
        # The part of the picture where it may show.
        left, right, low, top, nearest, furthest = 9.0, -9.0, 9.0, -9.0, 1e9, -1e9
        for corner in range(8):
            ahead, x, y = on_screen(axes, box[3 * (corner & 1)] - eye[0], box[1 + 3 * (corner >> 1 & 1)] - eye[1], box[2 + 3 * (corner >> 2)] - eye[2])
            nearest, furthest = min(nearest, ahead), max(furthest, ahead)
            left, right, low, top = min(left, x), max(right, x), min(low, y), max(top, y)
        if furthest < 0.05:
            continue
        if nearest < 0.05:
            left, right, low, top = -9.0, 9.0, -9.0, 9.0
        first, last = max(0, int(np.floor((left + 1) * HALF_WIDE))), min(COLUMNS, int(np.ceil((right + 1) * HALF_WIDE)))
        above, below = max(0, int(np.floor(ROWS / 2 - top * HALF_WIDE))), min(ROWS, int(np.ceil(ROWS / 2 - low * HALF_WIDE)))
        paint = FLOOR if n < floors else WALL if n < floors + walls else CRATE
        for row in range(above, below):
            up = (ROWS / 2 - row - 0.5) / HALF_WIDE
            for column in range(first, last):
                aside = (column + 0.5 - HALF_WIDE) / HALF_WIDE
                near, far, face = 0.0, depth[row, column], -1
                for axis in range(3):
                    way = axes[0, axis] + aside * axes[1, axis] + up * axes[2, axis]
                    if abs(way) < 1e-9:
                        if eye[axis] < box[axis] or eye[axis] > box[axis + 3]:
                            near = far
                    else:
                        a, b = (box[axis] - eye[axis]) / way, (box[axis + 3] - eye[axis]) / way
                        if min(a, b) > near:
                            near, face = min(a, b), axis
                        far = min(far, max(a, b))
                    if near >= far:
                        break
                if near < far and face >= 0:
                    depth[row, column] = near
                    pale = near / (near + 40)
                    for color in range(3):
                        out[color, row, column] = paint[color] * SHADES[face] * (1 - pale) + SKY[color] * pale
    for n in range(len(targets)):
        target, mark = targets[n], marks[n]
        if mark[UP] < RISE or mark[OVER] or mark[OFF] >= 0:
            continue
        x, z = place(target, mark)
        dx, dy, dz = x - eye[0], target[2] - eye[1], z - eye[2]
        ahead, right, up = on_screen(axes, dx, dy, dz)
        if ahead < 0.3:
            continue
        size = target[5]
        reach = size / max(0.2, ahead - size) * HALF_WIDE * 1.3
        middle, line = (right + 1) * HALF_WIDE, ROWS / 2 - up * HALF_WIDE
        way = AHEAD[int(target[4])]
        facing = dx * way[0] + dz * way[1]
        for row in range(max(0, int(np.floor(line - reach))), min(ROWS, int(np.ceil(line + reach)))):
            for column in range(max(0, int(np.floor(middle - reach))), min(COLUMNS, int(np.ceil(middle + reach)))):
                inside, bull = 0, 0
                for dot in range(FINE * FINE):
                    a = (column + (dot % FINE + 0.5) / FINE - HALF_WIDE) / HALF_WIDE
                    u = (ROWS / 2 - row - (dot // FINE + 0.5) / FINE) / HALF_WIDE
                    wx, wy, wz = axes[0, 0] + a * axes[1, 0] + u * axes[2, 0], axes[0, 1] + a * axes[1, 1] + u * axes[2, 1], axes[0, 2] + a * axes[1, 2] + u * axes[2, 2]
                    toward = wx * way[0] + wz * way[1]
                    if abs(toward) < 1e-3:
                        continue
                    far = facing / toward
                    if far <= 0 or far >= depth[row, column]:
                        continue
                    off = ((wx * far - dx) ** 2 + (wy * far - dy) ** 2 + (wz * far - dz) ** 2) / (size * size)
                    inside += off <= 1
                    bull += off <= 0.09
                if inside:
                    share = inside / (FINE * FINE)
                    for color in range(3):
                        plate = (RED[color] * (inside - bull) + WHITE[color] * bull) / inside if mark[0] else GREEN[color]
                        out[color, row, column] += (plate - out[color, row, column]) * share
                    if share >= 0.3:
                        who[row, column] = n


@njit
def heights(player, out):
    """One more picture for the CNN: how steeply each dot looks up or down, which the player knows from its neck."""
    c, s = np.cos(player[PITCH]), np.sin(player[PITCH])
    for row in range(ROWS):
        up = (ROWS / 2 - row - 0.5) / HALF_WIDE
        out[row] = (s + up * c) / (c - up * s)
