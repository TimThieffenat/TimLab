"""Dogfight: two fighter planes over mountains and lakes. site/src/demos/dogfight/game.js is an exact copy.

No sine or cosine here, they differ between Python and JavaScript: a plane keeps its nose and its roof as two arrows,
turned a little at each step. Meters, seconds, y up, north is -z. A plane is a row of 20 numbers, named below.
Controls of a plane: pitch, roll, yaw, throttle, fire, each from -1 to 1.
"""

import numpy as np
from numba import njit

STEP = 0.025
X, Y, Z, VX, VY, VZ, FX, FY, FZ, UX, UY, UZ, ROLLING, PITCHING, YAWING, THROTTLE, HEAT, HEALTH, OUT, JAMMED = range(20)

# The land: CELLS squares of CELL meters on each side, the fight happens within ZONE meters of its middle, below CEILING.
CELL = 125
CELLS = 64
ZONE = 2500
CEILING = 3000
PEAK = 1100
SEA = 0.38  # share of the height range that lies under water

# The plane. Speeds in m/s, turns in radians per second, pushes in m/s2.
CRUISE = 130  # level flight, hands off, at this speed
GRAVITY = 9.81
THRUST = 14
DRAG = 6.67  # at cruise speed, wings level: half the thrust
TURN_DRAG = 0.33  # more for each g squared: a hard turn costs speed
LIFT_ANGLE = 0.0357  # nose this far above the path adds one g at cruise speed
STALL = 0.25  # beyond, the wings carry less and less
MOST_G = 9
SIDE_GRIP = 40
AGILITY = (3, 0.8, 0.25)  # roll, pitch, yaw at full stick
QUICK = (6, 4, 4)  # how fast each one answers the stick
LIMITER = 0.3  # the share of the stall angle over which the plane itself eases the stick, to stay just short of it
STEADY = (0, 1, 2)  # the nose comes back to the path, up and down then sideways
GRIP_SPEED = 100  # below, the controls get soft
ENGINE = 0.6  # throttle travel per second

# The gun: a round every 4 steps, straight ahead.
RANGE = 700
EVERY = 4
NEAR_MISS = 6  # meters around the target that count as a hit
SCATTER = 0.006  # plus this per meter of distance
HEALTH_FULL = 16  # with 8 and a wider gun, two networks ended most duels on their first pass, in ten seconds
HEAT_FULL = 25  # rounds in a row before the gun jams until it has cooled
COOLING = 0.1
OUT_LIMIT = 200  # steps allowed outside the zone: 5 seconds
ROUND = 3600  # 90 seconds
BELLY = 3

INPUTS, OUTPUTS = 24, 5
SHOT, CRASH, LEFT, TIME = 1, 2, 3, 4  # why a round ends


@njit
def land_of(seed):
    """Heights at the corners of the squares, a row after the other: layers of hills, the wide ones high."""
    state = seed % 4294967296
    side = CELLS + 1
    heights = np.zeros(side * side)
    for wide, tall in ((16, 1.0), (8, 0.42), (4, 0.16), (1, 0.03)):
        knots = CELLS // wide + 1
        layer = np.zeros(knots * knots)
        for n in range(knots * knots):
            state = (state * 69069 + 1) % 4294967296
            layer[n] = (state // 65536) / 65536
        for j in range(side):
            for i in range(side):
                a, b = i // wide, j // wide
                a1, b1 = min(a + 1, knots - 1), min(b + 1, knots - 1)
                s, t = i / wide - a, j / wide - b
                s = s * s * (3 - 2 * s)
                t = t * t * (3 - 2 * t)
                top = layer[b * knots + a] + (layer[b * knots + a1] - layer[b * knots + a]) * s
                low = layer[b1 * knots + a] + (layer[b1 * knots + a1] - layer[b1 * knots + a]) * s
                heights[j * side + i] += tall * (top + (low - top) * t)
    for n in range(len(heights)):
        high = max(0.0, (heights[n] / 1.61 - SEA) / (1 - SEA))
        heights[n] = high * np.sqrt(high) * PEAK * 1.5
    return heights


@njit
def ground_of(heights, x, z):
    side = CELLS + 1
    i = min(max(x / CELL + CELLS / 2, 0.0), CELLS - 0.001)
    j = min(max(z / CELL + CELLS / 2, 0.0), CELLS - 0.001)
    a, b = int(np.floor(i)), int(np.floor(j))
    s, t = i - a, j - b
    top = heights[b * side + a] + (heights[b * side + a + 1] - heights[b * side + a]) * s
    low = heights[(b + 1) * side + a] + (heights[(b + 1) * side + a + 1] - heights[(b + 1) * side + a]) * s
    return top + (low - top) * t


@njit
def start_of(seed):
    """The two planes fly toward each other, not at the same height, and too far aside to shoot on the first pass."""
    state = (seed + 7919) % 4294967296
    planes = np.zeros((2, 20))
    for n in range(2):
        side = 1 if n == 0 else -1
        draws = np.zeros(3)
        for k in range(3):
            state = (state * 69069 + 1) % 4294967296
            draws[k] = (state // 65536) / 65536
        p = planes[n]
        p[X] = side * (500 + draws[0] * 400)
        p[Y] = 1700 + draws[1] * 600
        p[Z] = side * (1500 + draws[2] * 300)
        p[VZ] = -side * CRUISE
        p[FZ] = -side
        p[UY] = 1
        p[THROTTLE] = 0.5
        p[HEALTH] = HEALTH_FULL
    return planes


@njit
def fly(p, controls):
    """Moves one plane by one step."""
    rx = p[FY] * p[UZ] - p[FZ] * p[UY]  # the right wing
    ry = p[FZ] * p[UX] - p[FX] * p[UZ]
    rz = p[FX] * p[UY] - p[FY] * p[UX]
    speed = np.sqrt(p[VX] * p[VX] + p[VY] * p[VY] + p[VZ] * p[VZ])
    wx, wy, wz = p[VX] / speed, p[VY] / speed, p[VZ] / speed  # the way it goes
    rise = -(wx * p[UX] + wy * p[UY] + wz * p[UZ])  # nose above the path
    slip = wx * rx + wy * ry + wz * rz  # path to the right of the nose
    air = (speed / CRUISE) * (speed / CRUISE)
    grip = min(1.0, speed / GRIP_SPEED)

    p[THROTTLE] = min(max(p[THROTTLE] + min(max((controls[3] + 1) / 2 - p[THROTTLE], -ENGINE * STEP), ENGINE * STEP), 0.0), 1.0)

    # The wings push across the path, toward the roof. Past the stall they let go.
    carried = 1 + rise / LIFT_ANGLE
    most = 1 + STALL / LIFT_ANGLE
    if abs(rise) > STALL:
        carried = (most if rise > 0 else 2 - most) * max(0.3, 1 - (abs(rise) - STALL) / STALL)
    lift = min(max(air * carried, -MOST_G / 2), MOST_G) * GRAVITY
    used = lift / GRAVITY / air
    lx, ly, lz = p[UX] + rise * wx, p[UY] + rise * wy, p[UZ] + rise * wz
    long = np.sqrt(lx * lx + ly * ly + lz * lz)
    lx, ly, lz = lx / long, ly / long, lz / long
    drag = air * (DRAG + TURN_DRAG * used * used + (40 * (abs(rise) - STALL) if abs(rise) > STALL else 0.0))
    push = THRUST * p[THROTTLE]
    aside = -SIDE_GRIP * air * slip
    p[VX] += (p[FX] * push - wx * drag + lx * lift + rx * aside) * STEP
    p[VY] += (p[FY] * push - wy * drag + ly * lift + ry * aside - GRAVITY) * STEP
    p[VZ] += (p[FZ] * push - wz * drag + lz * lift + rz * aside) * STEP
    p[X] += p[VX] * STEP
    p[Y] += p[VY] * STEP
    p[Z] += p[VZ] * STEP

    # The stick asks for a turn rate, the air brings the nose back to the path.
    p[ROLLING] += QUICK[0] * (controls[1] * AGILITY[0] * grip - p[ROLLING]) * STEP
    eased = min(max((STALL - (rise if controls[0] > 0 else -rise)) / (LIMITER * STALL), 0.0), 1.0)
    p[PITCHING] += QUICK[1] * (controls[0] * AGILITY[1] * grip * eased - STEADY[1] * rise * air - p[PITCHING]) * STEP
    p[YAWING] += QUICK[2] * (controls[2] * AGILITY[2] * grip + STEADY[2] * slip * air - p[YAWING]) * STEP
    roll, pitch, yaw = p[ROLLING] * STEP, p[PITCHING] * STEP, p[YAWING] * STEP
    fx, fy, fz = p[FX] + p[UX] * pitch + rx * yaw, p[FY] + p[UY] * pitch + ry * yaw, p[FZ] + p[UZ] * pitch + rz * yaw
    ux, uy, uz = p[UX] - p[FX] * pitch + rx * roll, p[UY] - p[FY] * pitch + ry * roll, p[UZ] - p[FZ] * pitch + rz * roll
    size = np.sqrt(fx * fx + fy * fy + fz * fz)
    fx, fy, fz = fx / size, fy / size, fz / size
    lean = ux * fx + uy * fy + uz * fz
    ux, uy, uz = ux - lean * fx, uy - lean * fy, uz - lean * fz
    size = np.sqrt(ux * ux + uy * uy + uz * uz)
    p[FX], p[FY], p[FZ], p[UX], p[UY], p[UZ] = fx, fy, fz, ux / size, uy / size, uz / size


@njit
def aimed(p, other):
    """Whether a round fired by `p` now touches `other`."""
    dx, dy, dz = other[X] - p[X], other[Y] - p[Y], other[Z] - p[Z]
    ahead = dx * p[FX] + dy * p[FY] + dz * p[FZ]
    far = dx * dx + dy * dy + dz * dz
    wide = NEAR_MISS + SCATTER * ahead
    return ahead > 0 and far < RANGE * RANGE and far - ahead * ahead < wide * wide


@njit
def squash(value):
    """Any number to -1..1, without tanh."""
    return value / (1 + abs(value))


@njit
def clear(heights, p, seconds):
    return squash((p[Y] + p[VY] * seconds - ground_of(heights, p[X] + p[VX] * seconds, p[Z] + p[VZ] * seconds)) / 300) * 2 - 1


@njit
def observe(heights, p, other, seen):
    """Fills `seen` with what the network of the plane `p` receives. The names are in game.js."""
    rx = p[FY] * p[UZ] - p[FZ] * p[UY]
    ry = p[FZ] * p[UX] - p[FX] * p[UZ]
    rz = p[FX] * p[UY] - p[FY] * p[UX]
    speed = np.sqrt(p[VX] * p[VX] + p[VY] * p[VY] + p[VZ] * p[VZ])
    edge = min(ZONE - abs(p[X]), ZONE - abs(p[Z]), CEILING - p[Y])
    middle = np.sqrt(p[X] * p[X] + p[Z] * p[Z]) + 1
    cx, cz = -p[X] / middle, -p[Z] / middle
    dx, dy, dz = other[X] - p[X], other[Y] - p[Y], other[Z] - p[Z]
    far = np.sqrt(dx * dx + dy * dy + dz * dz) + 1
    closing = -((other[VX] - p[VX]) * dx + (other[VY] - p[VY]) * dy + (other[VZ] - p[VZ]) * dz) / far
    dx, dy, dz = dx / far, dy / far, dz / far
    seen[0] = squash((p[Y] - ground_of(heights, p[X], p[Z])) / 500) * 2 - 1
    seen[1] = p[VY] / speed
    seen[2] = p[FY]
    seen[3] = ry
    seen[4] = p[UY]
    seen[5] = speed / CRUISE - 1
    seen[6] = -(p[VX] * p[UX] + p[VY] * p[UY] + p[VZ] * p[UZ]) / speed / STALL
    seen[7] = p[THROTTLE] * 2 - 1
    seen[8] = clear(heights, p, 2)
    seen[9] = clear(heights, p, 5)
    seen[10] = squash(edge / 500)
    seen[11] = cx * p[FX] + 0 * p[FY] + cz * p[FZ]
    seen[12] = cx * rx + 0 * ry + cz * rz
    seen[13] = 1.0 if p[JAMMED] else p[HEAT] / HEAT_FULL
    seen[14] = p[HEALTH] / HEALTH_FULL
    seen[15] = dx * p[FX] + dy * p[FY] + dz * p[FZ]
    seen[16] = dx * rx + dy * ry + dz * rz
    seen[17] = dx * p[UX] + dy * p[UY] + dz * p[UZ]
    seen[18] = squash(far / RANGE) * 2 - 1
    seen[19] = closing / CRUISE
    seen[20] = other[FX] * p[FX] + other[FY] * p[FY] + other[FZ] * p[FZ]
    seen[21] = other[FX] * rx + other[FY] * ry + other[FZ] * rz
    seen[22] = other[FX] * p[UX] + other[FY] * p[UY] + other[FZ] * p[UZ]
    seen[23] = other[HEALTH] / HEALTH_FULL


@njit
def step(heights, planes, controls, steps, fired, hit):
    """One step for both planes. Returns (winner, why): why is 0 while the round goes on, winner -1 for nobody."""
    lost0 = lost1 = False
    why = 0
    for n in range(2):
        p = planes[n]
        fly(p, controls[n])
    for n in range(2):
        p = planes[n]
        p[OUT] = p[OUT] + 1 if abs(p[X]) > ZONE or abs(p[Z]) > ZONE or p[Y] > CEILING else 0
        gone = False
        if p[OUT] > OUT_LIMIT:
            gone, why = True, LEFT
        if p[Y] < ground_of(heights, p[X], p[Z]) + BELLY:
            gone, why = True, CRASH
        if gone and n == 0:
            lost0 = True
        if gone and n == 1:
            lost1 = True
    for n in range(2):
        p = planes[n]
        firing = controls[n][4] > 0 and not p[JAMMED]
        fired[n] = firing and steps % EVERY == 0
        hit[n] = fired[n] and aimed(p, planes[1 - n])
        if fired[n]:
            p[HEAT] += 1
        if not firing:
            p[HEAT] = max(0.0, p[HEAT] - COOLING)
        if p[HEAT] >= HEAT_FULL:
            p[JAMMED] = 1
        elif p[HEAT] == 0:
            p[JAMMED] = 0
    for n in range(2):
        p = planes[n]
        if hit[1 - n]:
            p[HEALTH] -= 1
        if p[HEALTH] <= 0:
            if n == 0:
                lost0 = True
            else:
                lost1 = True
            if why == 0:
                why = SHOT
    if lost0 or lost1:
        return (-1 if lost0 and lost1 else 1 if lost0 else 0), why
    if steps + 1 >= ROUND:
        a, b = planes[0][HEALTH], planes[1][HEALTH]
        return (-1 if a == b else 0 if a > b else 1), TIME
    return -1, 0


@njit
def pilot(heights, p, other, out):
    """A scripted pilot: it turns toward its rival, shoots when it is in the sight, and pulls up before the ground."""
    rx = p[FY] * p[UZ] - p[FZ] * p[UY]
    ry = p[FZ] * p[UX] - p[FX] * p[UZ]
    rz = p[FX] * p[UY] - p[FY] * p[UX]
    dx, dy, dz = other[X] - p[X], other[Y] - p[Y], other[Z] - p[Z]
    low = False
    for s in (2, 4, 6):
        low = low or p[Y] + p[VY] * s - ground_of(heights, p[X] + p[VX] * s, p[Z] + p[VZ] * s) < 150
    if max(abs(p[X]), abs(p[Z])) > ZONE - 500:
        dx, dy, dz = -p[X], 0.0, -p[Z]
    if low or p[Y] > CEILING - 300:
        dx, dy, dz = p[FX], (1.0 if low else -1.0), p[FZ]
    long = np.sqrt(dx * dx + dy * dy + dz * dz)
    ahead = (dx * p[FX] + dy * p[FY] + dz * p[FZ]) / long
    right = (dx * rx + dy * ry + dz * rz) / long
    above = (dx * p[UX] + dy * p[UY] + dz * p[UZ]) / long
    out[0] = 1.0 if ahead < 0 else min(1.0, max(-1.0, 5 * above))
    out[1] = min(1.0, max(-1.0, 4 * right)) if above > 0 or abs(right) > 0.2 else 0.0
    out[2] = min(1.0, max(-1.0, 2 * right))
    out[3] = 1.0 if np.sqrt(p[VX] * p[VX] + p[VY] * p[VY] + p[VZ] * p[VZ]) < 1.3 * CRUISE else 0.0
    out[4] = 1.0 if aimed(p, other) else -1.0


DECIDE = 4  # steps between two decisions of a network: ten per second
HIDDEN = 16


@njit
def drone(heights, p, out):
    """A target plane: it circles above the middle of the zone and never shoots."""
    far = np.sqrt(p[X] * p[X] + p[Z] * p[Z]) + 1
    aim = np.zeros(20)
    aim[X], aim[Y], aim[Z] = (p[X] - p[Z]) / far * 1200, 1900.0, (p[Z] + p[X]) / far * 1200
    pilot(heights, p, aim, out)
    out[4] = -1.0


@njit
def skimmer(heights, p, other, out, high):
    """A scripted pilot that stays low, or high: it follows its rival from about 225 meters above the ground, or from 2650
    meters, and shoots when it can. A pilot that follows it without thinking ends in the ground, or above the ceiling."""
    aim = other.copy()
    aim[Y] = 2650.0 if high else ground_of(heights, p[X], p[Z]) + 225
    pilot(heights, p, aim, out)
    out[4] = 1.0 if aimed(p, other) else -1.0


@njit
def think(net, seen, out):
    """A network with one hidden layer, tanh everywhere. `net` is its genome in the order of NeuroTrain: the weights of a
    layer, a row per input, then its biases."""
    hidden = np.zeros(HIDDEN)
    at = INPUTS * HIDDEN
    for k in range(HIDDEN):
        total = net[at + k]
        for i in range(INPUTS):
            total += seen[i] * net[i * HIDDEN + k]
        hidden[k] = np.tanh(total)
    at += HIDDEN
    for k in range(OUTPUTS):
        total = net[at + HIDDEN * OUTPUTS + k]
        for i in range(HIDDEN):
            total += hidden[i] * net[at + i * OUTPUTS + k]
        out[k] = np.tanh(total)


NETWORK, DRONE, ACE, SKIMMER, CLIMBER = 0, 1, 2, 3, 4  # who flies a plane


@njit
def play(seed, kinds, nets):
    """A whole round. kinds: who flies each plane; nets: a genome for each (ignored for a scripted one).
    Returns winner, why, steps, then for the first plane: how well it kept its nose on the rival, from close, on average,
    and the rounds it fired that touched nothing. A step on a path that meets the ground within 3 seconds counts as one
    more: a dive that starts too low costs before it ends."""
    heights, planes = land_of(seed), start_of(seed)
    controls, seen, fired, hit = np.zeros((2, 5)), np.zeros(INPUTS), np.zeros(2, np.bool_), np.zeros(2, np.bool_)
    behind, missed = 0.0, 0
    for clock in range(ROUND):
        for n in range(2):
            p, other = planes[n], planes[1 - n]
            if kinds[n] == DRONE:
                drone(heights, p, controls[n])
            elif kinds[n] == ACE:
                pilot(heights, p, other, controls[n])
            elif kinds[n] == SKIMMER or kinds[n] == CLIMBER:
                skimmer(heights, p, other, controls[n], kinds[n] == CLIMBER)
            elif clock % DECIDE == 0:
                observe(heights, p, other, seen)
                think(nets[n], seen, controls[n])
        winner, why = step(heights, planes, controls, clock, fired, hit)
        p, other = planes[0], planes[1]
        dx, dy, dz = other[X] - p[X], other[Y] - p[Y], other[Z] - p[Z]
        far = np.sqrt(dx * dx + dy * dy + dz * dz) + 1
        ahead = (dx * p[FX] + dy * p[FY] + dz * p[FZ]) / far
        if ahead > 0:
            behind += ahead * ahead * ahead * ahead * min(1.0, RANGE / far)
        missed += fired[0] and not hit[0]
        missed += p[Y] + 3 * p[VY] < ground_of(heights, p[X] + 3 * p[VX], p[Z] + 3 * p[VZ])
        if why:
            return winner, why, clock + 1, behind / (clock + 1), missed, planes[0][HEALTH], planes[1][HEALTH]
    return -1, TIME, ROUND, behind / ROUND, missed, planes[0][HEALTH], planes[1][HEALTH]
