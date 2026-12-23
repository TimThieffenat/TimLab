"""The physics of the sliding blocks, shared by all their games. site/src/demos/blocks/physics.js is its exact copy.

A slider is a cube that glides on the floor without friction: to brake or to turn, it has to push. It can also jump, always
to the same height, and carry a loose block, above its head or anywhere around it. Nothing ever rotates. Only + - * / and sqrt are used, so Python
and JavaScript give the same numbers.

    sliders   one row each: x, y, z, speed x, y, z, on the floor (0 or 1), loose block it carries (-1: none). y is its bottom.
              Three more to move what it holds: where the block is, from the slider: x, y, z. Without them, it stays above the head.
    boxes     one row each: x0, y0, z0, x1, y1, z1. The first `fixed` rows never move, the others are the loose blocks.
    falling   one number per loose block: how fast it falls, or -1 while it is carried.
    actions   one row per slider: push x, push z, jump, hold. Jump and hold are buttons, pressed above 0. A loose block is
              carried as long as hold is pressed. Three more with the hands: where the block should be, x, z, y, from -1 to 1.
              All at 0, it is above the head.
"""

import numpy as np
from numba import njit

DECISIONS_PER_SECOND = 20
STEPS = 3  # of physics per decision
H = 1 / 60
HALF, TALL = 0.3, 0.6  # of a slider
LOOSE = 0.8  # side of a loose block
PUSH, AIR_PUSH, TOP_SPEED = 12.0, 4.0, 6.0
GRAVITY, JUMP = 20.0, 6.0  # a jump of 0.9 m, that lasts 0.6 s
LOADED = 0.6  # share of the push left while carrying
REACH = 0.4  # to grab a loose block
ARM, HAND = 0.8, 4.0  # how far a carried block goes on each side, and how fast. Never higher than above the head.
EPS = 1e-6
FAR = 5.0  # how far a slider sees around it
SEEN, OUTPUTS = 42, 4
LANDINGS = 32  # what landings() adds, for the games that need it
DIAGONAL = 0.7071067811865476
AROUND = np.array([[1, 0], [DIAGONAL, DIAGONAL], [0, 1], [-DIAGONAL, DIAGONAL], [-1, 0], [-DIAGONAL, -DIAGONAL], [0, -1], [DIAGONAL, -DIAGONAL]])
A, B = 0.9238795325112867, 0.3826834323650898
FINE = np.array([[1, 0], [A, B], [DIAGONAL, DIAGONAL], [B, A], [0, 1], [-B, A], [-DIAGONAL, DIAGONAL], [-A, B], [-1, 0], [-A, -B], [-DIAGONAL, -DIAGONAL], [-B, -A], [0, -1], [B, -A], [DIAGONAL, -DIAGONAL], [A, -B]])
# What each input becomes in a mirror that swaps left and right: its place, and its sign.
MIRROR = np.r_[0:13, [13 + 3 * ((8 - ray) % 8) + part for ray in range(8) for part in range(3)], 37:42]
SIGNS = np.ones(SEEN)
SIGNS[[1, 8, 10, 38]] = -1


@njit
def free(boxes, skip, x0, y0, z0, x1, y1, z1):
    """If nothing is in this space, except the box number skip."""
    for b in range(len(boxes)):
        o = boxes[b]
        if b != skip and x1 > o[0] + EPS and x0 < o[3] - EPS and y1 > o[1] + EPS and y0 < o[4] - EPS and z1 > o[2] + EPS and z0 < o[5] - EPS:
            return False
    return True


@njit
def slide(s, boxes, skip, axis, by):
    """Moves a slider along one axis, up to the first box on the way. Returns if it was stopped."""
    stopped = False
    for part in range(2 if s[7] >= 0 else 1):  # the slider, then what it carries
        half, low, tall = (HALF, 0.0, TALL) if part == 0 else (LOOSE / 2, TALL, LOOSE)
        x, z = s[0], s[2]
        if part == 1 and len(s) > 8:
            x, low, z = x + s[8], s[9], z + s[10]
        before = (x - half, s[1] + low, z - half)
        after = (x + half, s[1] + low + tall, z + half)
        for b in range(len(boxes)):
            o = boxes[b]
            if b == skip:
                continue
            across = True
            for other in range(3):
                if other != axis and not (after[other] > o[other] + EPS and before[other] < o[other + 3] - EPS):
                    across = False
            if not across:
                continue
            if by > 0 and after[axis] <= o[axis] + EPS and after[axis] + by > o[axis]:
                by, stopped = max(0.0, o[axis] - after[axis]), True
            elif by < 0 and before[axis] >= o[axis + 3] - EPS and before[axis] + by < o[axis + 3]:
                by, stopped = min(0.0, o[axis + 3] - before[axis]), True
    s[axis] += by
    return stopped


@njit
def carry(s, boxes, held):
    o = boxes[held]
    x, low, z = s[0], TALL, s[2]
    if len(s) > 8:
        x, low, z = x + s[8], s[9], z + s[10]
    o[0], o[1], o[2] = x - LOOSE / 2, s[1] + low, z - LOOSE / 2
    o[3], o[4], o[5] = x + LOOSE / 2, s[1] + low + LOOSE, z + LOOSE / 2


@njit
def move_hands(s, boxes, held, action):
    """Moves what it holds around it, up to the first box on the way, or to its own body."""
    size = np.sqrt(action[4] * action[4] + action[5] * action[5])
    wide = ARM / max(1.0, size)
    wanted = (action[4] * wide, TALL + TALL * max(-1.0, min(0.0, action[6])), action[5] * wide)
    o = boxes[held]
    body = (s[0] - HALF, s[1], s[2] - HALF, s[0] + HALF, s[1] + TALL, s[2] + HALF)
    for axis in range(3):
        by = max(-HAND * H, min(HAND * H, wanted[axis] - s[8 + axis]))
        for b in range(len(boxes) + 1):
            if b == held:
                continue
            across = True
            for other in range(3):
                low, high = (body[other], body[other + 3]) if b == len(boxes) else (boxes[b, other], boxes[b, other + 3])
                if other != axis and not (o[other + 3] > low + EPS and o[other] < high - EPS):
                    across = False
            if not across:
                continue
            low, high = (body[axis], body[axis + 3]) if b == len(boxes) else (boxes[b, axis], boxes[b, axis + 3])
            if by > 0 and o[axis + 3] <= low + EPS and o[axis + 3] + by > low:
                by = max(0.0, low - o[axis + 3])
            elif by < 0 and o[axis] >= high - EPS and o[axis] + by < high:
                by = min(0.0, high - o[axis])
        s[8 + axis] += by
        carry(s, boxes, held)


@njit
def nearest(s, boxes, fixed, falling):
    """The closest loose block that nobody carries, and the distance between its side and the slider."""
    best, close = -1, 1e9
    for b in range(fixed, len(boxes)):
        if falling[b - fixed] < 0:
            continue
        o = boxes[b]
        gx = max(0.0, o[0] - s[0] - HALF, s[0] - HALF - o[3])
        gz = max(0.0, o[2] - s[2] - HALF, s[2] - HALF - o[5])
        gap = np.sqrt(gx * gx + gz * gz) + abs(o[1] - s[1])
        if gap < close:
            best, close = b, gap
    return best, close


@njit
def hands(s, boxes, fixed, falling, action):
    """Grabs a loose block, or lets it go: right where it is, or on the side of the push when it is above the body. It leaves
    from the height it was carried at, then falls: during a jump, it can land on something higher."""
    held = int(s[7])
    half = LOOSE / 2
    if held < 0 and action[3] > 0 and s[6] > 0:
        b, gap = nearest(s, boxes, fixed, falling)
        if b < 0 or gap > REACH or falling[b - fixed] > 0:
            return
        o = boxes[b]
        clear = free(boxes, b, o[0], o[4], o[2], o[3], o[4] + 0.1, o[5])  # nothing on it
        if clear and free(boxes, b, s[0] - half, s[1] + TALL, s[2] - half, s[0] + half, s[1] + TALL + LOOSE, s[2] + half):
            s[7], falling[b - fixed] = b, -1.0
            if len(s) > 8:
                s[8], s[9], s[10] = 0.0, TALL, 0.0
            carry(s, boxes, b)
    elif held >= 0 and action[3] <= 0:
        if len(s) > 8 and max(abs(s[8]), abs(s[10])) >= HALF + half - EPS:
            s[7], falling[held - fixed] = -1.0, 0.0
            return
        x, z, away = s[0], s[2], HALF + half + 0.02
        px, pz = action[0], action[1]
        if px == 0 and pz == 0:
            px, pz = s[3], s[5]
        if abs(px) >= abs(pz):
            x += away if px >= 0 else -away
        else:
            z += away if pz >= 0 else -away
        low, high = s[1] + TALL, s[1] + TALL + LOOSE
        if free(boxes, held, x - half, low, z - half, x + half, high, z + half):
            o = boxes[held]
            o[0], o[1], o[2], o[3], o[4], o[5] = x - half, low, z - half, x + half, high, z + half
            s[7], falling[held - fixed] = -1.0, 0.0


@njit
def advance(sliders, boxes, fixed, falling, actions):
    """One decision of every slider."""
    for n in range(len(sliders)):
        hands(sliders[n], boxes, fixed, falling, actions[n])
    for step in range(STEPS):
        for n in range(len(sliders)):
            s, action = sliders[n], actions[n]
            held = int(s[7])
            px, pz = action[0], action[1]
            size = np.sqrt(px * px + pz * pz)
            push = (PUSH if s[6] > 0 else AIR_PUSH) * (LOADED if held >= 0 else 1.0) / max(1.0, size) * H
            s[3] += px * push
            s[5] += pz * push
            speed = np.sqrt(s[3] * s[3] + s[5] * s[5])
            if speed > TOP_SPEED:
                s[3] *= TOP_SPEED / speed
                s[5] *= TOP_SPEED / speed
            if s[6] > 0 and action[2] > 0:
                s[4] = JUMP
            if slide(s, boxes, held, 0, s[3] * H):
                s[3] = 0.0
            if slide(s, boxes, held, 2, s[5] * H):
                s[5] = 0.0
            fall = s[4] * H - GRAVITY * H * H / 2
            s[4] -= GRAVITY * H
            s[6] = 0.0
            if slide(s, boxes, held, 1, fall):
                s[6] = 1.0 if fall < 0 else 0.0
                s[4] = 0.0
            if held >= 0:
                carry(s, boxes, held)
                if len(s) > 8:
                    move_hands(s, boxes, held, action)
        for b in range(fixed, len(boxes)):  # loose blocks fall straight down
            if falling[b - fixed] < 0:
                continue
            o = boxes[b]
            falling[b - fixed] += GRAVITY * H
            low = o[1] - falling[b - fixed] * H
            for f in range(len(boxes)):
                p = boxes[f]
                if f != b and o[3] > p[0] + EPS and o[0] < p[3] - EPS and o[5] > p[2] + EPS and o[2] < p[5] - EPS and o[1] >= p[4] - EPS and low <= p[4]:
                    low, falling[b - fixed] = p[4], 0.0
            o[1], o[4] = low, low + LOOSE


@njit
def cross(o, x, z, dx, dz):
    """Where a slider that goes from x, z along dx, dz would enter and leave a box, seen from above. leave <= 0: never."""
    enter, leave = -1e9, 1e9
    for at, way, low, high in ((x, dx, o[0] - HALF, o[3] + HALF), (z, dz, o[2] - HALF, o[5] + HALF)):
        if abs(way) < 1e-9:
            if at <= low + EPS or at >= high - EPS:
                return 0.0, 0.0
            continue
        a, b = (low - at) / way, (high - at) / way
        enter, leave = max(enter, min(a, b)), min(leave, max(a, b))
    if enter >= leave - EPS or leave <= EPS:
        return 0.0, 0.0
    return max(0.0, enter), leave


@njit
def look(s, boxes, fixed, falling, target, after, seen):
    """What the AI sees, all of it from the slider and in the direction of its target. Returns this direction.

    target: x, y, z, speed x, speed z. after: x and z of what comes after the target, or the target itself.
    The place of what it holds comes last, for a slider with hands.
    """
    dx, dz = target[0] - s[0], target[2] - s[2]
    far = np.sqrt(dx * dx + dz * dz)
    if far > 1e-6:
        dx, dz = dx / far, dz / far
    else:
        dx, dz = 1.0, 0.0
    held = int(s[7])
    seen[0], seen[1], seen[2] = (s[3] * dx + s[5] * dz) / 6, (s[5] * dx - s[3] * dz) / 6, s[4] / 6
    seen[3], seen[4] = s[6], 1.0 if held >= 0 else 0.0
    seen[5], seen[6] = min(far, 6.0) / 3, max(-2.0, min(2.0, target[1] - s[1]))
    seen[7], seen[8] = (target[3] * dx + target[4] * dz) / 6, (target[4] * dx - target[3] * dz) / 6
    ex, ez = after[0] - target[0], after[1] - target[2]
    size = np.sqrt(ex * ex + ez * ez) + 1e-9
    seen[9], seen[10] = (ex * dx + ez * dz) / size, (ez * dx - ex * dz) / size

    under = -1
    for b in range(len(boxes)):
        o = boxes[b]
        if b != held and s[0] + HALF > o[0] + EPS and s[0] - HALF < o[3] - EPS and s[2] + HALF > o[2] + EPS and s[2] - HALF < o[5] - EPS:
            if o[4] <= s[1] + EPS and (under < 0 or o[4] > boxes[under][4]):
                under = b
    # The next box on the way that a jump can reach.
    seen[11], seen[12], close = 0.0, 0.0, FAR
    for b in range(len(boxes)):
        o = boxes[b]
        if b == held or b == under or o[4] > s[1] + 1 or o[4] < s[1] - 3:
            continue
        enter, leave = cross(o, s[0], s[2], dx, dz)
        if leave > 0 and enter < close:
            close = enter
            seen[11], seen[12] = 1 - enter / FAR, max(-2.0, min(2.0, o[4] - s[1]))
    # All around: the first wall, how high it is, and the edge of what is below.
    for ray in range(8):
        a, c = AROUND[ray, 0], AROUND[ray, 1]
        rx, rz = dx * a - dz * c, dz * a + dx * c
        close, high = FAR, 0.0
        for b in range(len(boxes)):
            o = boxes[b]
            if b == held or o[4] <= s[1] + 0.05 or o[1] >= s[1] + TALL:
                continue
            enter, leave = cross(o, s[0], s[2], rx, rz)
            if leave > 0 and enter < close:
                close, high = enter, o[4] - s[1]
        seen[13 + 3 * ray], seen[14 + 3 * ray] = 1 - close / FAR, min(high, 2.0) / 2
        seen[15 + 3 * ray] = 1 - min(FAR, cross(boxes[under], s[0], s[2], rx, rz)[1]) / FAR if under >= 0 else 1.0

    b = -1 if held >= 0 else nearest(s, boxes, fixed, falling)[0]
    seen[37:42] = 0.0
    if b >= 0:
        o = boxes[b]
        bx, bz = (o[0] + o[3]) / 2 - s[0], (o[2] + o[5]) / 2 - s[2]
        far = np.sqrt(bx * bx + bz * bz) + 1e-9
        seen[37], seen[38] = (bx * dx + bz * dz) / far, (bz * dx - bx * dz) / far
        seen[39], seen[40], seen[41] = 1 - min(far, FAR) / FAR, max(-2.0, min(2.0, o[1] - s[1])), 1.0
    if len(s) > 8:
        hx, hz = (s[8] / ARM, s[10] / ARM) if held >= 0 else (0.0, 0.0)
        seen[42], seen[43] = hx * dx + hz * dz, hz * dx - hx * dz
        seen[44] = s[9] / TALL - 1 if held >= 0 else 0.0
    return dx, dz


@njit
def landings(s, boxes, dx, dz, seen):
    """In 16 directions, from dx, dz that look() returned: the next box that a jump can reach, and its height."""
    held = int(s[7])
    for ray in range(16):
        a, c = FINE[ray, 0], FINE[ray, 1]
        rx, rz = dx * a - dz * c, dz * a + dx * c
        seen[2 * ray], seen[2 * ray + 1], close = 0.0, 0.0, FAR
        for b in range(len(boxes)):
            o = boxes[b]
            if b == held or o[4] > s[1] + 1 or o[4] < s[1] - 3:
                continue
            enter, leave = cross(o, s[0], s[2], rx, rz)
            if enter > 0 and leave > 0 and enter < close:  # enter is 0 for what is right below
                close = enter
                seen[2 * ray], seen[2 * ray + 1] = 1 - enter / FAR, max(-2.0, min(2.0, o[4] - s[1]))


@njit
def aim(out, dx, dz, action):
    """The outputs of a network (push toward the target, push to its right, jump, hold) as an action. With hands, three more
    outputs: where to hold the block, toward the target, to its right, and up."""
    action[0], action[1] = out[0] * dx - out[1] * dz, out[0] * dz + out[1] * dx
    action[2], action[3] = out[2], out[3]
    if len(out) > 4:
        action[4], action[5], action[6] = out[4] * dx - out[5] * dz, out[4] * dz + out[5] * dx, out[6]
