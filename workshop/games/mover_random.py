"""The rooms of Mover, drawn at random. Each one keeps the idea of its model in mover_rooms.json, but none of its sizes or places."""

import numpy as np

from games.blocks import LOOSE, TALL
from games.mover import DATA, FIXED, GRID, NAMES, fits, shape, survey

END = DATA["half"]
UP = 0.8  # one jump
FLOOR = (0, -END, END)  # a height, and from which x to which x


def wall(rng):
    x = rng.uniform(-1.5, 1)
    left, right = (0, -END, x), (0, x + 0.6, END)
    return [[x, 0, -END, x + 0.6, 3 * UP, rng.uniform(0, 3)]], left, left, right, None


def step(rng):
    x = rng.uniform(-0.5, 2.5)
    return [[x, 0, -END, END, UP, END]], FLOOR, FLOOR, (UP, x, END), None


def gap(rng):
    back, long, deep = rng.uniform(-1.5, 0.3), rng.uniform(2.2, 3), rng.uniform(1.8, 2.8)
    left = rng.uniform(-2, -0.5)
    right = left + rng.uniform(1.3, 2.3)
    blocks = [[-END, 0, back, -END + long, UP, back + deep], [-END, 0, -END, left, 2 * UP, back], [right, 0, -END, END, 2 * UP, back]]
    return blocks, FLOOR, FLOOR, (2 * UP, right, END), None


def stairs(rng):
    side, one, last = END - rng.uniform(2.4, 3.4), END - rng.uniform(2.2, 2.9), -END + rng.uniform(2.2, 2.6)
    two = one - rng.uniform(0, 1.2)
    far = side - rng.uniform(1.2, 1.8)
    blocks = [[side, 0, one, END, UP, END], [side, 0, last + rng.uniform(0.2, 1.3), END, 2 * UP, two],
              [side, 0, -END, END, 3 * UP, last], [-END, 0, -END, far, 3 * UP, last]]  # fmt: skip
    return blocks, FLOOR, FLOOR, (3 * UP, -END, far), None


def ledge(rng):
    return [[-END, 0, -END, END, 2 * UP, rng.uniform(-2.5, -0.5)]], FLOOR, FLOOR, (2 * UP, -END, END), FLOOR


def shelf(rng):
    x = END - rng.uniform(2, 3.5)
    return [[x, 0, -END, END, 2 * UP, -END + rng.uniform(2, 3.5)]], FLOOR, (2 * UP, x, END), FLOOR, FLOOR


def tower(rng):
    left = -END + rng.uniform(2.2, 3.4)
    right = left + rng.uniform(0, 1.2)
    blocks = [[-END, 0, -END, left, 2 * UP, -END + rng.uniform(3, 6)], [right, 0, -END, END, 3 * UP, -END + rng.uniform(2.2, 2.8)]]
    return blocks, FLOOR, (2 * UP, -END, left), (3 * UP, right, END), FLOOR


KINDS = [globals()[name] for name in NAMES]


def hop(rng, kind):
    """One jump of a puzzle: a room of this kind, on its feet at one end, and the other end."""
    while True:
        blocks, *_, helper = KINDS[kind](rng)
        loose, ends = [], [[-END, 0, -END, END, 0, END], *blocks]
        one, two = np.array(ends[rng.integers(len(ends))]), np.array(ends[rng.integers(1, len(ends))])
        if helper and rng.random() < 0.8:  # from the top of a loose block, close enough to a platform
            x, z = rng.uniform(-END + 0.6, END - 0.6, 2)
            loose = [np.array([x, 0, z])]
            one = np.array([x - LOOSE / 2, 0, z - LOOSE / 2, x + LOOSE / 2, LOOSE, z + LOOSE / 2])
            if any(b[0] < one[3] and b[3] > one[0] and b[2] < one[5] and b[5] > one[2] for b in blocks):
                continue
        away = np.hypot(*(max(0, one[k] - two[k + 3], two[k] - one[k + 3]) for k in (0, 2)))
        if (one == two).all() or away > (0.8 if loose else 1.6 if two[4] > one[4] else 2.4) or two[4] - one[4] > 0.9:
            continue
        spots = [spot_on(box, rng) for box in (one, two)]
        boxes = shape(END, blocks, loose)
        if all(fits(boxes, -1, *spot, 0.4) or box is one and loose for spot, box in zip(spots, (one, two))):
            return blocks, loose, *spots


def spot_on(box, rng):
    room = np.minimum(0.45, (box[3:] - box[:3]) / 2 - 0.05)
    x, _, z = rng.uniform(box[:3] + room, box[3:] - room)
    return np.array([x, box[4], z])


def place(blocks, loose, zone, half, rng):
    """A free place in this zone, or anywhere without one."""
    boxes, heights = shape(END, blocks, loose), np.zeros((GRID, GRID))
    survey(boxes, -1, heights)
    for a, b in rng.random((60, 2)):
        spot = np.array([(2 * a - 1) * END, heights[int(a * GRID), int(b * GRID)], (2 * b - 1) * END])
        if (zone is None or abs(spot[1] - zone[0]) < 0.01 and zone[1] <= spot[0] <= zone[2]) and fits(boxes, -1, *spot, half):
            return spot
    return None


def draw(kind, rng, anywhere=False):
    """A room of this kind. anywhere: it starts, and the green block too, at any place, even close to the end of the puzzle."""
    while True:
        blocks, start, cargo, button, helper = KINDS[kind](rng)
        loose = []
        for zone in (None if anywhere else cargo, *([helper] if helper else [])):
            loose.append(place(blocks, loose, zone, LOOSE / 2 + 0.1, rng))
            if loose[-1] is None:
                break
        else:
            button = place(blocks, [], button, 0.6, rng)
            start = place(blocks, loose, None if anywhere else start, 0.45, rng)
            if button is not None and start is not None and np.hypot(*(button - loose[0])[[0, 2]]) > 1.5:
                break
    turn = [2, 1, 0] if rng.random() < 0.5 else [0, 1, 2]  # and maybe the mirror image
    stretch = np.array([rng.choice([-1, 1]) * rng.uniform(1, 1.15), rng.uniform(0.9, 1.04), rng.uniform(1, 1.15)])
    blocks = [np.array(block)[turn + [n + 3 for n in turn]] for block in blocks]
    slider = np.array([*start[turn] * stretch, 0, 0, 0, 1, -1, 0, TALL, 0])
    return slider, shape(END, blocks, [spot[turn] for spot in loose], stretch), button[turn] * stretch
