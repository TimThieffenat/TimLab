"""The rules of Bullseye: a course to run in first person, with red targets to hit in the middle and green ones to spare.

site/src/demos/bullseye/game.js and courses.js are the same rules: change one and you must change the other. Lengths are in
meters, a step is 25 ms, and -z is ahead at the start.

A course is (boxes, legs, targets, greens, long, how many floors, how many walls):
  boxes    x, y, z of the low corner then of the high one: floors first, then walls, then crates
  legs     s, x, y, z, way, from, long, to, half of each straight piece, s being the meters since the start
  targets  from, x, y, z, way, size, swing, sorted by from
A game is two arrays, player and marks:
  player   see the names below
  marks    red, up, off, still, over of each target; off is -1 until it is hit
"""

import json
from pathlib import Path

import numpy as np
from numba import njit

STEP = 0.025  # seconds
HALF, TALL, EYE = 0.3, 1.8, 1.62  # of the player
SPEED, PUSH, AIR_PUSH = 7.0, 70.0, 24.0
GRAVITY, JUMP, LATE, STAIR, DEEP = 20.0, 7.2, 4, 0.35, 5.0
RELOAD, RISE, STAY = 9, 6, 130  # steps
SWING = 2 * np.pi / 120
MISSED, WRONG, WIDE = 3.0, 3.0, 1.0  # seconds: a red one that got away, a green one hit, the very edge of a red one
BULL = 0.2  # share of a target that counts as its middle
EPS = 1e-6
THICK, WALL, SIZE, RUN_OUT = 0.6, 0.3, 0.5, 3.0
AHEAD = np.array([[0.0, -1.0], [1.0, 0.0], [0.0, 1.0], [-1.0, 0.0]])  # north first, then clockwise. Its right hand is the next one
TURNS = np.array([0.0, -np.pi / 2, np.pi, np.pi / 2])
X, Y, Z, VX, VY, VZ, YAW, PITCH, AIR, RELOADING, LEG, S, SAFE, STEPS, BEGUN, DONE, FALLS, SHOTS = range(18)
RED, UP, OFF, STILL, OVER = range(5)


def dice(seed):
    """Random numbers from 0 to 1, the same in both languages."""
    state = seed & 0xFFFFFFFF
    while True:
        state = (state * 1664525 + 1013904223) & 0xFFFFFFFF
        mixed = ((state ^ (state >> 15)) * 0x2C1B3C6D) & 0xFFFFFFFF
        yield (mixed ^ (mixed >> 13)) / 2**32


def lay(pieces, greens):
    """Turns a list of straight pieces, described in courses.js, into a course."""
    floors, walls, crates, targets, legs = [], [], [], [], []
    x, y, z, way, s, skip = 0.0, 0.0, 0.0, 0, 0.0, 0.0
    for n, piece in enumerate(pieces):
        long, turn = piece["long"], piece.get("turn")
        wide, wall = piece.get("wide", 4), piece.get("wall", 3)
        y += piece.get("rise", 0)
        (ax, az), (rx, rz) = AHEAD[way], AHEAD[(way + 1) % 4]

        def spot(at, side, x=x, z=z, ax=ax, az=az, rx=rx, rz=rz):
            return x + ax * at + rx * side, z + az * at + rz * side

        def box(a, b, left, right, low, high, spot=spot):
            (x0, z0), (x1, z1) = spot(a, left), spot(b, right)
            return [min(x0, x1), low, min(z0, z1), max(x0, x1), high, max(z0, z1)]

        start = skip + piece.get("gap", 0)
        corner = pieces[n + 1].get("wide", 4) / 2 if turn else 0  # the corner is as wide as what comes next
        to, half = long + corner, wide / 2
        floors.append(box(start, to, -half, half, y - THICK, y))
        if wall:
            inner, low, high = long - corner, y - THICK, y + wall
            back = start - (0 if n else WALL)
            walls.append(box(back, inner if turn == "left" else to, -half - WALL, -half, low, high))
            walls.append(box(back, inner if turn == "right" else to, half, half + WALL, low, high))
            if turn or n == len(pieces) - 1:
                walls.append(box(to, to + WALL, -half - WALL, half + WALL, low, high))
            if not n:
                walls.append(box(-WALL, 0, -half, half, low, high))
        for at, side, deep, broad, high in piece.get("crates", []):
            crates.append(box(at - deep / 2, at + deep / 2, side - broad / 2, side + broad / 2, y, y + high))
        for rises, at, side, up, *more in piece.get("targets", []):
            more = more[0] if more else {}
            tx, tz = spot(at, side)
            targets.append([s + rises, tx, y + up, tz, way, more.get("size", SIZE), more.get("swing", 0)])
        legs.append([s, x, y, z, way, start, long, to, half])
        x, z = spot(long, 0)
        s += long
        skip = half if turn else 0.0
        way = (way + {"left": 3, "right": 1}.get(turn, 0)) % 4
    targets.sort(key=lambda target: target[0])
    return np.array(floors + walls + crates), np.array(legs, float), np.array(targets, float), greens, s - RUN_OUT, len(floors), len(walls)


def apart(course):
    """Whether two pieces that do not follow each other stay far enough from each other."""
    floors, room = course[0][: course[5]], 5
    return all(
        a[0] > b[3] + room or b[0] > a[3] + room or a[2] > b[5] + room or b[2] > a[5] + room
        for n, a in enumerate(floors) for b in floors[n + 2:]
    )


def random_course(seed, count=11):
    """A course nobody has ever seen, the same one as in the browser for the same seed."""
    roll = dice(seed)
    half_up = lambda value: int(np.floor(value + 0.5))
    pick = lambda options: options[int(next(roll) * len(options))]
    some = lambda low, high: low + half_up(next(roll) * (high - low) * 10) / 10
    while True:
        pieces = []
        for n in range(count):
            last = n == count - 1
            wide = pick([4, 5, 6])
            piece = {"long": some(12, 16) + (5 if last else 0), "wide": wide, "wall": pick([0, 1, 3]), "targets": []}
            if n and next(roll) < 0.5:
                piece |= {"gap": some(1.5, 3), "rise": some(-0.8, 0.8)}
            if not last and next(roll) < 0.6:
                piece["turn"] = pick(["left", "right"])
            what = next(roll) if n else 1
            side = pick([-1, 1])
            if what < 0.25:
                piece["crates"] = [[8, 0, 1, wide, some(0.7, 1)]]
            elif what < 0.55:
                piece["crates"] = [[8, side * wide / 4, 1.4, wide / 2, some(1.2, 2)]]
            end = piece["long"] + (1.2 if "turn" in piece else -1.5)
            many = 1 + int(next(roll) * 2.5)
            for k in range(many):
                across = some(-1, 1) if many == 1 else (k / (many - 1) - 0.5) * (wide - 1.4)
                rises = some(-2, 1) + 2 * k if n else 1
                up, size = pick([1.5, 1.7, 2.3]), pick([0.5, 0.5, 0.4])
                swing = wide / 2 - 0.8 if many == 1 and next(roll) < 0.5 else 0
                piece["targets"].append([rises, end, across, up, {"size": size, "swing": swing}])
            pieces.append(piece)
        course = lay(pieces, half_up(sum(len(piece["targets"]) for piece in pieces) * 0.35))
        if apart(course):
            return course


def known_courses():
    """The five courses of the website, by name."""
    text = (Path(__file__).parent / "bullseye.json").read_text()
    return {name: lay(**course) for name, course in json.loads(text).items()}


def begin(course, seed):
    """A new run: the player at the start, and the colors of the targets for this seed."""
    player = np.zeros(18)
    player[[Z, S, SAFE]] = -1, 1, 1
    roll = dice(seed)
    order = np.argsort([next(roll) for _ in course[2]], kind="stable")
    marks = np.zeros((len(order), 5))
    marks[:, RED], marks[:, UP], marks[:, OFF] = 1, -1, -1
    marks[order[: course[3]], RED] = 0
    return player, marks


@njit
def place(target, mark, later=0.0):
    """Where the middle of a target is, some steps after the last one."""
    by = target[6] * np.sin((mark[UP] + later if mark[OFF] < 0 else mark[STILL]) * SWING)
    right = AHEAD[(int(target[4]) + 1) % 4]
    return target[1] + right[0] * by, target[3] + right[1] * by


@njit
def slide(player, boxes, axis, by):
    """Moves along one axis up to what is in the way. True when something is."""
    low = np.array([player[X] - HALF, player[Y], player[Z] - HALF])
    high = np.array([player[X] + HALF, player[Y] + TALL, player[Z] + HALF])
    start = low[axis]
    low[axis] += by
    high[axis] += by
    stopped = False
    for box in boxes:
        if not (high[0] > box[0] + EPS and low[0] < box[3] - EPS and high[1] > box[1] + EPS and low[1] < box[4] - EPS and high[2] > box[2] + EPS and low[2] < box[5] - EPS):
            continue
        if axis != 1 and player[AIR] == 0 and box[4] - low[1] <= STAIR:
            player[Y] = box[4]
            continue
        wide = high[axis] - low[axis]
        low[axis] = box[axis] - wide if by > 0 else box[axis + 3]
        high[axis] = low[axis] + wide
        stopped = True
    player[axis] += low[axis] - start
    if stopped and axis != 1:
        player[VX + axis] = 0
    return stopped


@njit
def run(player, boxes, ahead, aside, jump):
    size = max(1.0, np.sqrt(ahead * ahead + aside * aside))
    c, s = np.cos(player[YAW]), np.sin(player[YAW])
    dx = (-s * ahead + c * aside) / size * SPEED - player[VX]
    dz = (-c * ahead - s * aside) / size * SPEED - player[VZ]
    push = min(1.0, (AIR_PUSH if player[AIR] else PUSH) * STEP / max(EPS, np.sqrt(dx * dx + dz * dz)))
    player[VX] += dx * push
    player[VZ] += dz * push
    if jump and player[AIR] <= LATE and player[VY] <= 0:
        player[VY], player[AIR] = JUMP, LATE + 1
    player[VY] -= GRAVITY * STEP
    slide(player, boxes, 0, player[VX] * STEP)
    slide(player, boxes, 2, player[VZ] * STEP)
    down = player[VY] < 0
    if not slide(player, boxes, 1, player[VY] * STEP):
        player[AIR] += 1
    else:
        player[VY] = 0
        if down:
            player[AIR] = 0


@njit
def follow(player, legs):
    """How far along the course the player is: only what comes next counts, so there is no shortcut."""
    for n in range(int(player[LEG]), min(len(legs), int(player[LEG]) + 2)):
        s, x, y, z, way, start, long, to, half = legs[n]
        ahead, right = AHEAD[int(way)], AHEAD[(int(way) + 1) % 4]
        dx, dz = player[X] - x, player[Z] - z
        at, side = dx * ahead[0] + dz * ahead[1], dx * right[0] + dz * right[1]
        if at < 0 or at > to + HALF or abs(side) > half + HALF or player[Y] < y - 1:
            continue
        player[LEG] = n
        player[S] = max(player[S], s + min(at, long))
        if player[AIR] == 0 and at >= start:
            player[SAFE] = s + max(start + 0.8, min(at, long) - 3)
    low = legs[int(player[LEG]), 2] - player[Y]
    if low > DEEP or (low > 1.2 and player[AIR] == 0):  # after a fall, it starts again a little before
        n = len(legs) - 1
        while player[SAFE] < legs[n, 0] + legs[n, 5]:
            n -= 1
        way, at = int(legs[n, 4]), player[SAFE] - legs[n, 0]
        player[X], player[Y], player[Z] = legs[n, 1] + AHEAD[way, 0] * at, legs[n, 2], legs[n, 3] + AHEAD[way, 1] * at
        player[VX:PITCH + 1] = 0
        player[YAW], player[AIR] = TURNS[way], 0
        player[FALLS] += 1


@njit
def advance(player, marks, boxes, legs, targets, long, ahead, aside, jump):
    if player[DONE]:
        return
    if ahead or aside or jump:
        player[BEGUN] = 1
    if not player[BEGUN]:
        return
    player[STEPS] += 1
    player[RELOADING] = max(0.0, player[RELOADING] - 1)
    run(player, boxes, ahead, aside, jump)
    follow(player, legs)
    for target, mark in zip(targets, marks):
        if mark[UP] < 0:
            mark[UP] = 0 if player[S] >= target[0] else -1
        else:
            mark[UP] += 1
        if mark[UP] > RISE + STAY and mark[OFF] < 0:
            mark[OVER] = 1
    if player[S] >= long and player[AIR] == 0:
        player[DONE] = 1
        for mark in marks:
            mark[OVER] = mark[OFF] < 0


@njit
def sight(player, marks, boxes, targets, wx, wy, wz):
    """What a line from the eyes meets first: how far, the axis its face looks along (-1 for the sky), the target (-1 for none), how far from its middle."""
    eye, way = (player[X], player[Y] + EYE, player[Z]), (wx, wy, wz)
    found, side, which, wide = 200.0, -1, -1, 1.0
    for box in boxes:
        near, far, face = 0.0, found, -1
        for axis in range(3):
            if near >= far:
                break
            if abs(way[axis]) < 1e-9:
                if eye[axis] < box[axis] or eye[axis] > box[axis + 3]:
                    near = far
                continue
            a, b = (box[axis] - eye[axis]) / way[axis], (box[axis + 3] - eye[axis]) / way[axis]
            if min(a, b) > near:
                near, face = min(a, b), axis
            far = min(far, max(a, b))
        if near < far and face >= 0:
            found, side = near, face
    for n in range(len(targets)):
        target, mark = targets[n], marks[n]
        if mark[UP] < RISE or mark[OVER] or mark[OFF] >= 0:
            continue
        x, z = place(target, mark)
        ahead = AHEAD[int(target[4])]
        facing = wx * ahead[0] + wz * ahead[1]
        if abs(facing) < 1e-3:
            continue
        far = ((x - eye[0]) * ahead[0] + (z - eye[2]) * ahead[1]) / facing
        if far <= 0 or far >= found:
            continue
        dx, dy, dz = eye[0] + wx * far - x, eye[1] + wy * far - target[2], eye[2] + wz * far - z
        off = np.sqrt(dx * dx + dy * dy + dz * dz) / target[5]
        if off <= 1:
            found, side, which, wide = far, (0 if int(target[4]) % 2 else 2), n, off
    return found, side, which, wide


@njit
def shoot(player, marks, boxes, targets):
    """The target it hit, -1 for none, -2 when it was too early."""
    if player[RELOADING] or player[DONE]:
        return -2
    player[BEGUN], player[RELOADING] = 1, RELOAD
    player[SHOTS] += 1
    c = np.cos(player[PITCH])
    _, _, n, off = sight(player, marks, boxes, targets, -np.sin(player[YAW]) * c, np.sin(player[PITCH]), -np.cos(player[YAW]) * c)
    if n >= 0:
        marks[n, OFF], marks[n, STILL], marks[n, UP] = off, marks[n, UP], 0
    return n


@njit
def penalties(marks):
    """Red targets missed, green ones hit, and the seconds lost by the shots that were off the middle."""
    missed, wrong, wide = 0, 0, 0.0
    for red, _, off, _, over in marks:
        missed += red == 1 and over == 1
        wrong += red == 0 and off >= 0
        if red == 1 and off >= 0:
            wide += max(0.0, off - BULL) / (1 - BULL) * WIDE
    return missed, wrong, wide


def total(player, marks):
    missed, wrong, wide = penalties(marks)
    return player[STEPS] * STEP + MISSED * missed + WRONG * wrong + wide
