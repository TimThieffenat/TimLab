"""Cat and Mouse: a chase between two sliding blocks in a closed square room. site/src/demos/chase/game.js is an exact copy.

The physics is in blocks.py: both slide without friction, jump, and carry loose blocks, to climb higher or to shut a door.
The cat wins when it touches the mouse, the mouse when it survives. Player 0 is the cat, player 1 the mouse.

The cat is slow and heavy, the mouse quick: with the same body for both, the mouse got caught nine times out of ten.
The rooms have nooks, too narrow for the cat to pass beside a loose block: a mouse that holds one behind it in there is safe.
Both start from a network that learned to go to a checkpoint and to carry blocks. The checkpoint of the cat is the mouse. The mouse has none:
it only knows where the cat is, and what is around it. Nothing tells it what a nook is for.
"""

import json
from pathlib import Path

import numpy as np
from numba import njit

from .blocks import ARM, HALF, LANDINGS, LOOSE, MIRROR, SEEN, SIGNS, TALL, advance, aim, free, landings, look, slide

SIDE, HIGH = 12.0, 9.0  # of the room, in meters. The walls look lower, but nobody can jump over them
WAIT = 40  # decisions during which the cat stays still: a head start for the mouse
ROUND = 400  # decisions the mouse has to survive: 20 seconds
TOUCH = 0.05  # the cat catches the mouse from this close
APART = 6.0  # they start at least this far from each other
SWING = 0.04  # meters per decision, for a block turning around the body: 0.8 m/s. At 2, a mouse always had its block between them, at 0.5 the block was of no use
VIGOR, FASTEST = 0.6, 5.0  # the cat is heavy: share of its push that it keeps, and its top speed. The mouse goes up to 6
HANDS = SEEN + 3  # what blocks.py shows to a slider with hands
SIGHT = HANDS + LANDINGS
INPUTS, OUTPUTS = SIGHT + 4, 7  # it also sees the other one: ahead, to the right, how close, how high
SHAPES = ((64, 0), (128, 0), (32, 32), (64, 64))  # neurons in the hidden layers of the networks compared
# Inputs and outputs in a mirror that swaps left and right, as in blocks.py: the place of each one, and its sign.
MIRRORED = np.r_[MIRROR, SEEN:HANDS, [HANDS + 2 * ((16 - ray) % 16) + part for ray in range(16) for part in range(2)], SIGHT:INPUTS]
FLIPPED, TURNED = np.r_[SIGNS, 1, -1, 1, np.ones(LANDINGS), 1, -1, 1, 1], np.array([1, -1, 1, 1, 1, -1, 1])
WALLS = np.array([[-1, -1, -1, 13, 0, 13], [-1, 0, -1, 13, HIGH, 0], [-1, 0, 12, 13, HIGH, 13], [-1, 0, 0, 0, HIGH, 12], [12, 0, 0, 13, HIGH, 12]])
# Each room: its blocks [x0, y0, z0, x1, y1, z1], then the middle of the bottom of each loose block.
ROOMS = json.loads((Path(__file__).parent / "chase_rooms.json").read_text(encoding="utf-8"))
NOOKS = 3  # at most, in a room
WIDE, DEEP, POST = 1.3, 1.5, 0.3  # of a nook: between its two walls, along them, and how thick they are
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


@njit
def nook(side, at):
    """The two walls of a nook against a wall of the room, and the space to leave free around it."""
    a, b, near = at - WIDE / 2, at + WIDE / 2, side % 2 == 0
    low, high = (0.0, DEEP) if near else (SIDE - DEEP, SIDE)
    parts = np.array([[a - POST, 0, low, a, 1.8, high], [b, 0, low, b + POST, 1.8, high], [a - POST - 0.7, 0, 0 if near else low - 1.2, b + POST + 0.7, 9, high + 1.2 if near else SIDE]])
    if side > 1:
        parts = parts[:, np.array([2, 1, 0, 5, 4, 3])]
    return parts


FIXED = len(WALLS) + MOST


@njit
def random_room():
    """One to three nooks, two to five blocks, each on the floor or floating, and four loose blocks, drawn with np.random."""
    boxes = np.full((FIXED + CUBES, 6), -99.0)
    boxes[:5] = WALLS
    kept, count = np.full((NOOKS, 6), -99.0), 5
    for n in range(1 + int(np.random.random() * NOOKS)):
        for _ in range(100):
            side, at = int(np.random.random() * 4), 1.0 + np.random.random() * (SIDE - 2)
            parts = nook(side, at)
            z = parts[2]
            if free(kept, -1, z[0], z[1], z[2], z[3], z[4], z[5]):
                kept[n] = z
                boxes[count], boxes[count + 1] = parts[0], parts[1]
                count += 2
                break
    for b in range(count, count + 2 + int(np.random.random() * 4)):
        for _ in range(100):
            wide, deep = 1.4 + np.random.random() * 2, 1.4 + np.random.random() * 2
            x, z = np.random.random() * (SIDE - wide), np.random.random() * (SIDE - deep)
            if free(kept, -1, x, 0.0, z, x + wide, 1.6, z + deep):
                top = 0.8 if np.random.random() < 0.5 else 1.6
                low = top - 0.3 if top > 1 and np.random.random() < 0.4 else 0.0
                boxes[b] = np.array([x, low, z, x + wide, top, z + deep])
                break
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
def swing(sliders, actions):
    """Blocks are heavy: the arms turn them slowly around the body."""
    for s, action in zip(sliders, actions):
        if s[7] < 0:
            continue
        size = max(1.0, np.sqrt(action[4] * action[4] + action[5] * action[5]))
        for n in range(2):
            at = s[8 + 2 * n]
            action[4 + n] = (at + max(-SWING, min(SWING, action[4 + n] / size * ARM - at))) / ARM


@njit
def shove(sliders, boxes):
    """A block in the hands of one pushes the other out of its way: the physics only knows how to stop those who move."""
    for n in range(2):
        s, held = sliders[n], int(sliders[1 - n, 7])
        if held < 0:
            continue
        o = boxes[held]
        if s[0] + HALF <= o[0] or s[0] - HALF >= o[3] or s[2] + HALF <= o[2] or s[2] - HALF >= o[5] or s[1] + TALL <= o[1] or s[1] >= o[4]:
            continue
        axis, by = 0, 9.0
        for way, out in ((0, o[0] - s[0] - HALF), (0, o[3] - s[0] + HALF), (2, o[2] - s[2] - HALF), (2, o[5] - s[2] + HALF)):
            if abs(out) < abs(by):
                axis, by = way, out
        slide(s, boxes, int(s[7]), axis, by)


@njit
def observe(sliders, boxes, falling, player, clock, seen):
    """What a player sees. Returns the direction that it calls ahead, as look() does: toward the mouse for the cat, away from the cat
    for the mouse. The mouse has no place to go to. Where the cat reads things about its target, it sees the middle of the room: how far, in
    which direction, and also how long the cat still waits."""
    s, other = sliders[player], sliders[1 - player]
    ox, oz = other[0] - s[0], other[2] - s[2]
    far = away(s, other[0], other[2]) + 1e-9
    target, after = np.zeros(5), np.zeros(2)
    target[3], target[4] = other[3], other[5]
    if player == 0:
        target[:3] = other[:3]
        after[0], after[1] = target[0] + target[3], target[2] + target[4]  # where the mouse will be in a second
    else:
        target[0], target[1], target[2] = s[0] - ox / far, s[1], s[2] - oz / far
    dx, dz = look(s, boxes, FIXED, falling, target, after, seen[:HANDS])
    if player == 1:
        x, z = SIDE / 2 - s[0], SIDE / 2 - s[2]
        way = np.sqrt(x * x + z * z) + 1e-9
        seen[5], seen[6] = way / SIDE, max(0, WAIT - clock) / WAIT
        seen[9], seen[10] = (x * dx + z * dz) / way, (z * dx - x * dz) / way
    landings(s, boxes, dx, dz, seen[HANDS:SIGHT])
    seen[SIGHT], seen[SIGHT + 1] = (ox * dx + oz * dz) / far, (oz * dx - ox * dz) / far
    seen[SIGHT + 2], seen[SIGHT + 3] = 1 - min(far, SIDE) / SIDE, max(-2.0, min(2.0, other[1] - s[1]))
    return dx, dz


@njit
def layers(net):
    """The hidden layers of a network, from the number of its weights. The second one is 0 when there is only one."""
    for first, second in SHAPES:
        if len(net) == (INPUTS + 1) * first + (first + 1) * second + ((second or first) + 1) * OUTPUTS:
            return first, second
    raise ValueError("Not one of SHAPES")


@njit
def think(net, seen, out):
    """One or two layers of tanh, then one tanh per output: the network of Mover, with four more inputs."""
    at, values = 0, seen
    for size in (*layers(net), OUTPUTS):
        if not size:
            continue
        result = np.zeros(size)
        for j in range(size):
            total = net[at + len(values)]
            for i in range(len(values)):
                total += net[at + i] * values[i]
            result[j] = np.tanh(total)
            at += len(values) + 1
        values = result
    out[:] = values


@njit
def play(boxes, sliders, cat, mouse):
    """A whole round between two networks. boxes and sliders are changed. Returns the decision of
    the catch, or 0 when the mouse survives, the smallest distance between them, and the share of the time that the mouse held a block."""
    falling = np.zeros(CUBES)
    seen, out, actions = np.zeros(INPUTS), np.zeros(OUTPUTS), np.zeros((2, OUTPUTS))
    closest, carried = SIDE * 2, 0
    for clock in range(ROUND):
        for player in range(2):
            dx, dz = observe(sliders, boxes, falling, player, clock, seen)
            think(cat if player == 0 else mouse, seen, out)
            aim(out, dx, dz, actions[player])
        if clock < WAIT:
            actions[0] = 0
        weigh(actions[0])
        swing(sliders, actions)
        advance(sliders, boxes, FIXED, falling, actions)
        tire(sliders[0])
        shove(sliders, boxes)
        carried += sliders[1, 7] >= 0
        closest = min(closest, away(sliders[0], sliders[1, 0], sliders[1, 2]))
        if caught(sliders):
            return clock + 1, closest, carried / (clock + 1)
    return 0, closest, carried / ROUND
