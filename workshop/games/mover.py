"""Mover: in a closed square room, a sliding block has to put another block on a button, sometimes with a third one to climb on.

The physics is in blocks.py, the rooms in mover_rooms.json. Two networks share the work. The first one, the head, looks at the
room and chooses an errand: take this block, climb on that one, go there, or put down what it holds there. Nobody tells it
which. The second one, the legs, pushes, jumps and moves its hands until the errand is over. Then the head chooses again.
Loose block 0 is the green one, for the button. site/src/demos/mover/game.js is the exact copy of this file.
"""

import json
from pathlib import Path

import numpy as np
from numba import njit

from games.blocks import EPS, HALF, LOOSE, TALL, advance, aim, landings, look

DATA = json.loads((Path(__file__).parent / "mover_rooms.json").read_text(encoding="utf-8"))
NAMES = [room["name"] for room in DATA["rooms"]]
FIXED = 9  # rooms are padded to this many boxes
HANDS = 11  # numbers in the row of a slider that has hands
SEEN, OUTPUTS, NEURONS = 78, 7, 64  # of the legs: what look() gives, if the errand is to put something down, and what landings() gives
TAKE, CLIMB, PUT, GO = range(4)
TOUCH = 0.6  # distance from a point that counts, once on the floor there
NEAR = 0.5  # distance that counts for a block to put down
PAD = 0.5  # the same for the button
FALL = 0.5  # this far below both ends: the errand is over
PATIENCE = 200  # decisions before it gives up an errand
GRID = 20  # the head sees the room as so many squares on each side
FEATURES = 28
MORE = 11  # what a single network sees on top of the legs, see watch()
HIGH = 3.0  # what no jump can do
VOID = -1.0  # a floor lower than this is no place to go
CHOICES = 6 + GRID * GRID + GRID * GRID // 4 + 1


def shape(half, blocks, loose, stretch=(1.0, 1.0, 1.0)):
    """The boxes of a room. stretch multiplies x, y, z, negative for a mirror. The size of loose blocks never changes."""
    stretch = np.array(stretch)
    wide, deep, wall = half * abs(stretch[0]), half * stretch[2], DATA["wall"]
    boxes = np.full((FIXED + len(loose), 6), -99.0)  # what is not used is far below
    boxes[:5] = [
        [-wide, -1, -deep, wide, 0, deep], [-wide - 1, 0, -deep, -wide, wall, deep], [wide, 0, -deep, wide + 1, wall, deep],
        [-wide, 0, -deep - 1, wide, wall, -deep], [-wide, 0, deep, wide, wall, deep + 1],
    ]  # fmt: skip
    for n, block in enumerate(blocks):
        ends = np.array(block).reshape(2, 3) * stretch
        boxes[5 + n] = np.r_[ends.min(0), ends.max(0)]  # a mirror swaps both sides
    for n, spot in enumerate(loose):
        x, y, z = np.array(spot) * stretch
        boxes[FIXED + n] = [x - LOOSE / 2, y, z - LOOSE / 2, x + LOOSE / 2, y + LOOSE, z + LOOSE / 2]
    return boxes


def build(room, stretch=(1.0, 1.0, 1.0)):
    """A room as arrays: slider, boxes, button."""
    slider = np.array([*np.array(room["start"]) * np.array(stretch), 0, 0, 0, 1, -1, 0, TALL, 0])
    boxes = shape(DATA["half"], room["blocks"], [room["cargo"], *room["helpers"]], stretch)
    return slider, boxes, np.array(room["button"]) * np.array(stretch)


@njit
def where(boxes, block, spot):
    o = boxes[FIXED + block]
    spot[0], spot[1], spot[2] = (o[0] + o[3]) / 2, o[1], (o[2] + o[5]) / 2


@njit
def pressed(boxes, falling, button, near=PAD):
    return lies(boxes, falling, 0, button, near)


@njit
def lies(boxes, falling, block, spot, near):
    """If a loose block rests at this place."""
    if falling[block] != 0:
        return False
    o = boxes[FIXED + block]
    dx, dz = (o[0] + o[3]) / 2 - spot[0], (o[2] + o[5]) / 2 - spot[2]
    return dx * dx + dz * dz < near * near and abs(o[1] - spot[1]) < 0.01


# The legs. An errand is one row: what to do, with which loose block (to carry when it
# goes or climbs somewhere, -1: nothing), x, y, z.


@njit
def finished(s, boxes, falling, errand, begun):
    """After a decision: 1 once the errand is done, -1 when it cannot be anymore, 0 before that. begun: height at its start."""
    kind, block = int(errand[0]), int(errand[1])
    held = int(s[7]) - FIXED if s[7] >= 0 else -1
    if kind == TAKE:
        if held >= 0:
            return 1 if held == block else -1
    elif kind == PUT:
        if held != block:
            if falling[block] != 0:
                return 0  # still in the air
            return 1 if lies(boxes, falling, block, errand[2:], NEAR) else -1
    else:
        if held != block:
            return -1  # lost on the way, or took something by mistake
        dx, dz = errand[2] - s[0], errand[4] - s[2]
        if s[6] > 0 and dx * dx + dz * dz < TOUCH * TOUCH and abs(errand[3] - s[1]) < 0.05:
            return 1
    return -1 if s[1] < min(begun, errand[3]) - FALL else 0


@njit
def observe(s, boxes, falling, errand, button, goal, after, seen):
    """What the legs see. The point after the target is the target itself when there is something to take or to put down there."""
    kind = int(errand[0])
    goal[0], goal[1], goal[2] = errand[2], errand[3], errand[4]
    after[0], after[1] = goal[0], goal[2]
    seen[45] = 1.0 if kind == PUT else 0.0
    if kind == GO or kind == CLIMB:
        after[0], after[1] = button[0], button[2]
        if s[7] < 0:
            o = boxes[FIXED]
            after[0], after[1] = (o[0] + o[3]) / 2, (o[2] + o[5]) / 2
    way = look(s, boxes, FIXED, falling, goal, after, seen)
    landings(s, boxes, way[0], way[1], seen[46:])
    return way


@njit
def play(out, way, sliders, boxes, falling, action, kind):
    """One decision of the legs. They only choose when to let go: the rest of the time, the errand says what to hold."""
    aim(out, way[0], way[1], action[0])
    if kind != PUT:
        action[0, 3] = 1.0 if kind == TAKE or sliders[0, 7] >= 0 else -1.0
    advance(sliders, boxes, FIXED, falling, action)


# The head.


@njit
def survey(boxes, held, heights):
    """The height of the floor in the middle of each square, loose blocks included, except the one it holds."""
    wide, deep = boxes[0, 3], boxes[0, 5]
    for i in range(GRID):
        for j in range(GRID):
            x, z = -wide + (i + 0.5) * 2 * wide / GRID, -deep + (j + 0.5) * 2 * deep / GRID
            top = boxes[0, 4]
            for b in range(5, len(boxes)):
                o = boxes[b]
                if b != held and o[0] < x < o[3] and o[2] < z < o[5] and o[4] > top:
                    top = o[4]
            heights[i, j] = top


@njit
def apart(a, b):
    """The hole between two boxes, seen from above."""
    dx, dz = max(0.0, a[0] - b[3], b[0] - a[3]), max(0.0, a[2] - b[5], b[2] - a[5])
    return np.sqrt(dx * dx + dz * dz)


@njit
def ways(boxes, held, rises):
    """From the top of each box to the top of each other: the highest jump on the easiest way. The floor is box 0. The green
    block does not count, since it is the one to move, nor the one it holds."""
    many = len(boxes)
    for a in range(many):
        for b in range(many):
            rises[a, b] = HIGH
            if a == b:
                rises[a, b] = 0.0
            elif stands(boxes, held, a) and stands(boxes, held, b):
                rise = max(0.0, boxes[b, 4] - boxes[a, 4])
                if apart(boxes[a], boxes[b]) <= reach(rise, a >= FIXED):
                    rises[a, b] = rise
    for k in range(many):
        for a in range(many):
            for b in range(many):
                rises[a, b] = min(rises[a, b], max(rises[a, k], rises[k, b]))


@njit
def stands(boxes, held, b):
    return b == 0 or b >= 5 and b != held and b != FIXED and boxes[b, 4] > -50


@njit
def reach(rise, loose):
    """How wide a hole it can jump over: less when it goes up, even less from a loose block, too small to gather speed."""
    return 2.4 if rise < 0.05 else 0.8 if loose else 1.6


@njit
def under(boxes, held, x, y, z, half=0.0):
    """The box on which something this wide rests, at this place."""
    best = 0
    for b in range(5, len(boxes)):
        o = boxes[b]
        if stands(boxes, held, b) and o[0] - half <= x <= o[3] + half and o[2] - half <= z <= o[5] + half and boxes[best, 4] < o[4] < y + 0.05:
            best = b
    return best


@njit
def helped(boxes, held, x, y, z, rises, end, result):
    """The same as ways(), from this place to the top of the box end, if a gray block was there to climb on. And the hole after it."""
    result[0], result[1] = rises[under(boxes, held, x, y, z), end], 0.0
    cube = np.array([x - LOOSE / 2, y, z - LOOSE / 2, x + LOOSE / 2, y + LOOSE, z + LOOSE / 2])
    for b in range(5, len(boxes)):
        if stands(boxes, held, b):
            rise, hole = max(0.0, boxes[b, 4] - cube[4]), apart(cube, boxes[b])
            high = max(LOOSE, rise, rises[b, end])
            if hole <= reach(rise, True) and high < result[0] - EPS:
                result[0], result[1] = high, hole


@njit
def walled(boxes, x, y, z, tx, ty, tz):
    """1 if a wall stands across the straight way between two places: a box much higher than both."""
    for b in range(5, FIXED):
        o = boxes[b]
        if o[4] <= max(y, ty) + 0.9:
            continue
        start, end = 0.0, 1.0
        for at, way, low, high in ((x, tx - x, o[0] - HALF, o[3] + HALF), (z, tz - z, o[2] - HALF, o[5] + HALF)):
            if abs(way) < EPS:
                if at <= low or at >= high:
                    end = -1.0
            else:
                one, two = (low - at) / way, (high - at) / way
                start, end = max(start, min(one, two)), min(end, max(one, two))
        if start < end:
            return 1.0
    return 0.0


@njit
def fits(boxes, held, x, y, z, half):
    """If something this wide can stand there: all flat below, nothing above."""
    wide, deep = boxes[0, 3], boxes[0, 5]
    if abs(x) > wide - half or abs(z) > deep - half:
        return False
    covered = y < boxes[0, 4] + EPS
    for b in range(5, len(boxes)):
        o = boxes[b]
        if b == held or o[0] >= x + half - EPS or o[3] <= x - half + EPS or o[2] >= z + half - EPS or o[5] <= z - half + EPS:
            continue
        if o[4] > y + EPS:
            return False
        if abs(o[4] - y) <= EPS and o[0] <= x - half and o[3] >= x + half and o[2] <= z - half and o[5] >= z + half:
            covered = True
    return covered


@njit
def there(s, x, y, z):
    """If it already stands at this place: no use going there."""
    return s[6] > 0 and abs(y - s[1]) < 0.05 and (x - s[0]) * (x - s[0]) + (z - s[2]) * (z - s[2]) < 1


@njit
def choices(s, boxes, button, heights, errands):
    """Everything it could do now, one row each. Returns how many."""
    held, count = int(s[7]) - FIXED if s[7] >= 0 else -1, 0
    survey(boxes, int(s[7]), heights)
    for block in range(len(boxes) - FIXED):
        if block == held:
            continue
        spot = np.zeros(3)
        where(boxes, block, spot)
        for kind in (TAKE, CLIMB):
            if kind == CLIMB and block == 0:
                continue  # it would be of no use under its own feet
            if kind == TAKE and held >= 0 or kind == CLIMB and there(s, spot[0], spot[1] + LOOSE, spot[2]):
                continue
            errands[count, 0], errands[count, 1] = kind, block if kind == TAKE else held
            errands[count, 2], errands[count, 3], errands[count, 4] = spot[0], spot[1] + (LOOSE if kind == CLIMB else 0.0), spot[2]
            count += 1
    wide, deep = boxes[0, 3], boxes[0, 5]
    if held >= 0:
        errands[count, 0], errands[count, 1], errands[count, 2:] = PUT, held, button
        count += 1
    for i in range(GRID):
        for j in range(GRID):
            x, y, z = -wide + (i + 0.5) * 2 * wide / GRID, heights[i, j], -deep + (j + 0.5) * 2 * deep / GRID
            if y < VOID:
                continue
            for kind in (PUT, GO):
                if kind == PUT and held < 0 or kind == GO and (i % 2 == 0 or j % 2 == 0 or there(s, x, y, z)):
                    continue
                if fits(boxes, int(s[7]), x, y, z, LOOSE / 2 if kind == PUT else HALF):
                    errands[count, 0], errands[count, 1] = kind, held
                    errands[count, 2], errands[count, 3], errands[count, 4] = x, y, z
                    count += 1
    return count


@njit
def weigh(s, boxes, button, errands, count, failed, views):
    """What the head sees of each choice. failed: the last errand, if it did not work."""
    held = int(s[7])
    rises, cargo, up = np.zeros((len(boxes), len(boxes))), np.zeros(3), np.zeros(2)
    ways(boxes, held, rises)
    where(boxes, 0, cargo)
    if held == FIXED:
        cargo[0], cargo[1], cargo[2] = s[0], s[1], s[2]
    me = under(boxes, held, s[0], s[1], s[2], HALF)
    ends = under(boxes, held, button[0], button[1], button[2]), under(boxes, held, cargo[0], cargo[1], cargo[2])
    for c in range(count):
        v, e = views[c], errands[c]
        kind, block = int(e[0]), int(e[1])
        v[:] = 0.0
        v[kind] = 1.0
        v[4], v[5], v[6] = 1.0 if block == 0 else 0.0, 1.0 if held < 0 else 0.0, 1.0 if held == FIXED else 0.0
        dx, dz = e[2] - s[0], e[4] - s[2]
        place = under(boxes, held, e[2], e[3], e[4])
        v[7], v[8], v[9] = np.sqrt(dx * dx + dz * dz) / 5, rises[me, place], e[3] - s[1]
        for n in range(2):
            goal = button if n == 0 else cargo
            dx, dz = goal[0] - e[2], goal[2] - e[4]
            up[0], up[1] = rises[place, ends[n]], 0.0
            if kind == PUT and block > 0:
                helped(boxes, held, e[2], e[3], e[4], rises, ends[n], up)
            v[10 + 5 * n], v[11 + 5 * n], v[12 + 5 * n] = np.sqrt(dx * dx + dz * dz) / 5, up[0], up[1]
            v[13 + 5 * n], v[14 + 5 * n] = goal[1] - e[3], 1.0 if v[10 + 5 * n] < 1e-6 else 0.0
        v[20], v[21], v[22] = rises[me, ends[0]], rises[me, ends[1]], rises[ends[1], ends[0]]
        v[23] = 1.0 if len(boxes) > FIXED + 1 else 0.0
        dx, dz = e[2] - failed[2], e[4] - failed[4]
        v[24] = 1.0 if kind == failed[0] and dx * dx + dz * dz < 1 else 0.0
        v[25] = walled(boxes, s[0], s[1], s[2], e[2], e[3], e[4])
        v[26] = walled(boxes, e[2], e[3], e[4], button[0], button[1], button[2])
        v[27] = walled(boxes, e[2], e[3], e[4], cargo[0], cargo[1], cargo[2])


# A single network does the work of the head and of the legs. Nobody gives it an errand: its target is the green block, then the
# button once it holds it. The rest, the gray block above all, is up to it.


@njit
def watch(s, boxes, falling, button, goal, after, seen):
    """What the single network sees: the same as the legs, then MORE numbers, all at 0 when there is nothing to tell."""
    held, has, more = int(s[7]), s[7] == FIXED, seen[SEEN:]
    cargo = np.zeros(3)
    where(boxes, 0, cargo)
    goal[0], goal[1], goal[2] = button[0] if has else cargo[0], button[1] if has else cargo[1], button[2] if has else cargo[2]
    after[0], after[1] = button[0], button[2]
    dx, dz = look(s, boxes, FIXED, falling, goal, after, seen)
    seen[45] = 1.0 if has else 0.0
    landings(s, boxes, dx, dz, seen[46:SEEN])
    more[:] = 0.0
    x, z = button[0] - s[0], button[2] - s[2]
    more[0], more[1], more[2] = (x * dx + z * dz) / 5, (z * dx - x * dz) / 5, button[1] - s[1]
    rises, up = np.zeros((len(boxes), len(boxes))), np.zeros(2)
    ways(boxes, held, rises)
    if has:
        cargo[0], cargo[1], cargo[2] = s[0], s[1], s[2]
    ends = under(boxes, held, cargo[0], cargo[1], cargo[2]), under(boxes, held, button[0], button[1], button[2])
    more[6], more[7] = rises[under(boxes, held, s[0], s[1], s[2], HALF), ends[1 if has else 0]], rises[ends[0], ends[1]]
    if not has:
        more[6] = max(more[6], more[7])  # on the whole way: to the green block, then with it to the button
    more[10] = walled(boxes, s[0], s[1], s[2], goal[0], goal[1], goal[2])
    if len(boxes) > FIXED + 1:
        gray = boxes[FIXED + 1]
        gx, gz = (gray[0] + gray[3]) / 2, (gray[2] + gray[5]) / 2
        x, z = gx - s[0], gz - s[2]
        more[3], more[4], more[5] = (x * dx + z * dz) / 5, (z * dx - x * dz) / 5, gray[1] - s[1]
        if held == FIXED + 1:  # how much lower the highest jump would be, if it let go here
            floor = under(boxes, held, gx, gray[1], gz)
            for n in range(2):
                helped(boxes, held, gx, boxes[floor, 4], gz, rises, ends[n], up)
                more[8 + n] = rises[floor, ends[n]] - up[0]
    return dx, dz
