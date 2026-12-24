"""Cat and Mouse: a chase between two sliding blocks in a closed square room. site/src/demos/chase/game.js is an exact copy.

The physics is in blocks.py: both slide without friction, jump, and carry loose blocks, to climb higher or to shut a door.
The cat wins when it touches the mouse, the mouse when it survives. Player 0 is the cat, player 1 the mouse.

The cat is slow and heavy, the mouse quick: with the same body for both, the mouse got caught nine times out of ten.
Both start from a network that learned to go to a checkpoint and to carry blocks. The checkpoint of the cat is the mouse. The one of the mouse
is a shelter: four times per second, the best place to run to. Each one also sees the other, whatever its checkpoint is.
"""

import json
from pathlib import Path

import numpy as np
from numba import njit

from .blocks import HALF, LANDINGS, LOOSE, MIRROR, SEEN, SIGNS, TALL, advance, aim, free, landings, look

SIDE, HIGH = 12.0, 9.0  # of the room, in meters. The walls look lower, but nobody can jump over them
ROUND = 400  # decisions the mouse has to survive: 20 seconds
TOUCH = 0.05  # the cat catches the mouse from this close
APART = 6.0  # they start at least this far from each other
RUN = 5  # decisions between two choices of a shelter
VIGOR, FASTEST = 0.48, 4.4  # the cat is heavy: share of its push that it keeps, and its top speed. The mouse goes up to 6
CLIMB = 0.85  # the highest step of a shelter, from where the mouse stands
HANDS = SEEN + 3  # what blocks.py shows to a slider with hands
SIGHT = HANDS + LANDINGS
INPUTS, OUTPUTS = SIGHT + 4, 7  # it also sees the other one: ahead, to the right, how close, how high
# Inputs and outputs in a mirror that swaps left and right, as in blocks.py: the place of each one, and its sign.
MIRRORED = np.r_[MIRROR, SEEN:HANDS, [HANDS + 2 * ((16 - ray) % 16) + part for ray in range(16) for part in range(2)], SIGHT:INPUTS]
FLIPPED, TURNED = np.r_[SIGNS, 1, -1, 1, np.ones(LANDINGS), 1, -1, 1, 1], np.array([1, -1, 1, 1, 1, -1, 1])
GRID = np.array([1.0, 4.3, 7.7, 11.0])  # shelters on the floor
WALLS = np.array([[-1, -1, -1, 13, 0, 13], [-1, 0, -1, 13, HIGH, 0], [-1, 0, 12, 13, HIGH, 13], [-1, 0, 0, 0, HIGH, 12], [12, 0, 0, 13, HIGH, 12]])
# Each room: its blocks [x0, y0, z0, x1, y1, z1], then the middle of the bottom of each loose block.
ROOMS = json.loads((Path(__file__).parent / "chase_rooms.json").read_text(encoding="utf-8"))
MOST, CUBES = 12, 4  # blocks and loose blocks of a room


def room(name):
    """The boxes of a room, always as many: the missing ones are far away. The last CUBES are the loose blocks."""
    boxes = np.full((len(WALLS) + MOST + CUBES, 6), -99.0)
    boxes[: len(WALLS)] = WALLS
    blocks, cubes = ROOMS[name]["blocks"], ROOMS[name]["cubes"]
    boxes[len(WALLS) : len(WALLS) + len(blocks)] = blocks
    for n, (x, y, z) in enumerate(cubes):
        boxes[len(WALLS) + MOST + n] = [x - LOOSE / 2, y, z - LOOSE / 2, x + LOOSE / 2, y + LOOSE, z + LOOSE / 2]
    boxes[len(WALLS) + MOST + len(cubes) :] = [-99, -1, -99, -98, 0, -98]
    return boxes


FIXED = len(WALLS) + MOST


@njit
def random_room():
    """Three to eight blocks, each on the floor or floating, and four loose blocks, drawn with np.random."""
    boxes = np.full((FIXED + CUBES, 6), -99.0)
    boxes[:5] = WALLS
    for b in range(5, 8 + int(np.random.random() * 6)):
        wide, deep = 1.4 + np.random.random() * 2, 1.4 + np.random.random() * 2
        x, z = np.random.random() * (SIDE - wide), np.random.random() * (SIDE - deep)
        top = 0.8 if np.random.random() < 0.5 else 1.6
        low = top - 0.3 if top > 1 and np.random.random() < 0.4 else 0.0
        boxes[b] = np.array([x, low, z, x + wide, top, z + deep])
    for b in range(FIXED, FIXED + CUBES):
        x, z = spot(boxes, LOOSE / 2, LOOSE)
        boxes[b] = np.array([x - LOOSE / 2, 0, z - LOOSE / 2, x + LOOSE / 2, LOOSE, z + LOOSE / 2])
    return boxes


@njit
def spot(boxes, half, tall):
    """A random free place on the floor."""
    for _ in range(1000):
        x, z = half + np.random.random() * (SIDE - 2 * half), half + np.random.random() * (SIDE - 2 * half)
        if free(boxes, -1, x - half, 0.0, z - half, x + half, tall, z + half):
            break
    return x, z


@njit
def start(boxes):
    """Both on the floor, still, far from each other."""
    sliders = np.zeros((2, 11))
    sliders[:, 6], sliders[:, 7], sliders[:, 9] = 1.0, -1.0, TALL
    for _ in range(1000):
        for n in range(2):
            sliders[n, 0], sliders[n, 2] = spot(boxes, HALF, TALL)
        if away(sliders[0], sliders[1, 0], sliders[1, 2]) >= APART:
            break
    return sliders


@njit
def away(s, x, z):
    return np.sqrt((x - s[0]) * (x - s[0]) + (z - s[2]) * (z - s[2]))


@njit
def caught(sliders):
    cat, mouse = sliders[0], sliders[1]
    near = 2 * HALF + TOUCH
    return abs(cat[0] - mouse[0]) < near and abs(cat[2] - mouse[2]) < near and abs(cat[1] - mouse[1]) < TALL + TOUCH


@njit
def weigh(action):
    """The physics never pushes harder than 1, so the cat is held to less than that."""
    size = max(1.0, np.sqrt(action[0] * action[0] + action[1] * action[1]))
    action[0], action[1] = action[0] / size * VIGOR, action[1] / size * VIGOR


@njit
def tire(cat):
    speed = np.sqrt(cat[3] * cat[3] + cat[5] * cat[5])
    if speed > FASTEST:
        cat[3], cat[5] = cat[3] * FASTEST / speed, cat[5] * FASTEST / speed


@njit
def shelter(sliders, boxes, goal):
    """The place that is far from the cat and close to the mouse: on the floor, or on a block that it can jump on."""
    cat, mouse = sliders[0], sliders[1]
    best = -1e9
    for n in range(len(GRID) * len(GRID) + FIXED - 5):
        if n < len(GRID) * len(GRID):
            x, y, z = GRID[n // len(GRID)], 0.0, GRID[n % len(GRID)]
        else:
            o = boxes[5 + n - len(GRID) * len(GRID)]
            x, y, z = (o[0] + o[3]) / 2, o[4], (o[2] + o[5]) / 2
            if y < 0 or y > mouse[1] + CLIMB or o[3] - o[0] < 1 or o[5] - o[2] < 1:
                continue
        if not free(boxes, int(mouse[7]), x - HALF, y, z - HALF, x + HALF, y + TALL, z + HALF):
            continue
        score = away(cat, x, z) - 0.5 * away(mouse, x, z)
        if score > best:
            best = score
            goal[0], goal[1], goal[2] = x, y, z


@njit
def observe(sliders, boxes, falling, player, goal, seen):
    """What a player sees. goal: the shelter of the mouse. Returns the direction of its checkpoint, as look() does."""
    s, other = sliders[player], sliders[1 - player]
    target, after = np.zeros(5), np.zeros(2)
    if player == 0:
        target[:3], target[3], target[4] = other[:3], other[3], other[5]
    else:
        target[:3] = goal
    # Its next checkpoint. The network learned that without one, the checkpoint is a place to grab or to drop a block.
    if player == 0:
        after[0], after[1] = target[0] + target[3], target[2] + target[4]  # where the mouse will be in a second
    else:
        after[0], after[1] = 2 * target[0] - other[0], 2 * target[2] - other[2]  # further from the cat
    dx, dz = look(s, boxes, FIXED, falling, target, after, seen[:HANDS])
    landings(s, boxes, dx, dz, seen[HANDS:SIGHT])
    ox, oz = other[0] - s[0], other[2] - s[2]
    far = away(s, other[0], other[2]) + 1e-9
    seen[SIGHT], seen[SIGHT + 1] = (ox * dx + oz * dz) / far, (oz * dx - ox * dz) / far
    seen[SIGHT + 2], seen[SIGHT + 3] = 1 - min(far, SIDE) / SIDE, max(-2.0, min(2.0, other[1] - s[1]))
    return dx, dz


@njit
def think(net, seen, hidden, out):
    """A layer of tanh, then one tanh per output: the network of Mover, with four more inputs."""
    at = 0
    for values, result in ((seen, hidden), (hidden, out)):
        for j in range(len(result)):
            total = net[at + len(values)]
            for i in range(len(values)):
                total += net[at + i] * values[i]
            result[j] = np.tanh(total)
            at += len(values) + 1


@njit
def play(boxes, sliders, cat, mouse, size):
    """A whole round between two networks with `size` hidden neurons. boxes and sliders are changed. Returns the decision of
    the catch, or 0 when the mouse survives, and the smallest distance between them."""
    falling, goal = np.zeros(CUBES), np.zeros(3)
    seen, hidden, out, actions = np.zeros(INPUTS), np.zeros(size), np.zeros(OUTPUTS), np.zeros((2, OUTPUTS))
    closest = SIDE * 2
    for clock in range(ROUND):
        if clock % RUN == 0:
            shelter(sliders, boxes, goal)
        for player in range(2):
            dx, dz = observe(sliders, boxes, falling, player, goal, seen)
            think(cat if player == 0 else mouse, seen, hidden, out)
            aim(out, dx, dz, actions[player])
        weigh(actions[0])
        advance(sliders, boxes, FIXED, falling, actions)
        tire(sliders[0])
        closest = min(closest, away(sliders[0], sliders[1, 0], sliders[1, 2]))
        if caught(sliders):
            return clock + 1, closest
    return 0, closest
