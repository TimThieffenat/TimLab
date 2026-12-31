"""The rules of Highway: Zoom drives as fast and as far as it can among slower cars and trucks. It passes them, jumps over
them, and flies for a moment with its thrusters. The first crash ends the run.

Lengths are in tiles, one for each lane, or 3.5 meters. x goes to the right, y up and s along the road. Times are in
seconds. site/src/demos/highway/game.js is an exact copy: change one and you must change the other. No sine nor cosine:
their last digits differ from JavaScript's.

car: its place x, y, s, its speed aside, up and ahead, its fuel from 0 to 1, and the time before it can jump again.
traffic: one row per vehicle: x, s, speed, length, height, the x it goes to, the speed it wants, and 0 when the row is free.
road: the last random number, where the next vehicles will come, how many Zoom has passed, and 1 after a crash.
"""

import numpy as np
from numba import njit

STEPS_PER_SECOND = 20
DT = 1 / STEPS_PER_SECOND
LANES = 4
EDGE = 1.7  # how far from the middle of the road the rails let the car go
VEHICLES = 24
LONG, WIDE, TALL = 1.2, 0.62, 0.4  # Zoom, and every car
TRUCK_LONG, TRUCK_TALL = 3.6, 1.1
TOP_SPEED, ENGINE, BRAKE = 24.0, 7.0, 14.0
ASIDE, TIRES, FLAPS = 2.2, 22.0, 2.0  # speed aside, and how fast the wheels change it on the road, and in the air, where they hardly do
GRAVITY, JUMP, AGAIN, THRUST = 5.0, 3.2, 0.4, 6.0
PUSH, FASTEST = 12.0, 32.0  # the thrusters behind, up to this speed
DODGE, KICK, STOP = 4.0, 45.0, 26.0  # those on the sides: more speed aside, and how fast it comes. Those in front brake
FUEL_FLY, FUEL_PUSH, FUEL_SIDE, FUEL_STOP = 0.6, 0.5, 0.35, 0.3  # shares of the tank per second, for each group of thrusters
FUEL_BACK, FUEL_JUMP = 0.25, 0.2  # what comes back per second on the road, and the price of a jump
SLOWEST, HASTE = 16.0, 4.0  # it never drives slower than anyone else, and that limit grows with the distance
AHEAD, BEHIND = 46.0, 10.0  # where vehicles come and go
KM_PER_TILE = 0.0035
HIGH, FIELD = 0.9, (0.7, 0.75)  # the camera: above the wheels, then how wide and how high its picture is, one tile away
HOLD = 3  # the driver decides once every three steps, 7 times a second
SEEN, ACTIONS = 17, 7  # steer, gas or brake, jump, then the thrusters: below, behind, sides, front


@njit
def chance(road):
    """A random number from 0 to 1, the same in both languages."""
    road[0] = (road[0] * 48271.0) % 2147483647.0
    return road[0] / 2147483647.0


@njit
def begin(car, traffic, road, seed, first):
    car[:] = 0
    traffic[:] = 0
    car[0], car[2], car[5], car[6] = 0.5, first, SLOWEST, 1.0
    road[0], road[1], road[2], road[3] = seed, first + 16, 0, 0
    for _ in range(5):
        chance(road)
    fill(car, traffic, road)


@njit
def crowd(s):
    """How busy the road is, from 0 at the start to 1 after 4,000 tiles, or 14 km."""
    return min(1.0, s / 4000)


@njit
def fill(car, traffic, road):
    """New vehicles far ahead, in rows. Now and then a row takes all the lanes: there is no way around that one."""
    while road[1] < car[2] + AHEAD:
        busy = crowd(road[1])
        wall = chance(road) < 0.05 + 0.1 * busy
        many = 4 if wall else 1 + int(chance(road) * (2 + 0.99 * busy))
        first = int(chance(road) * LANES)
        together = 7 + 2 * chance(road)
        for n in range(many):
            lane = (first + n * (1 if many > 2 else 1 + int(chance(road) * 2))) % LANES
            heavy = chance(road) < (0.12 if wall else 0.25)
            free = -1
            for i in range(VEHICLES):
                if traffic[i, 7] == 0:
                    free = i
                    break
            speed = together if wall else (6 + chance(road) if heavy else 6.5 + 4 * chance(road))
            place = road[1] + (0 if wall else 2 * chance(road))
            long = TRUCK_LONG if heavy else LONG
            for i in range(VEHICLES):
                if traffic[i, 7] and abs(traffic[i, 5] - (lane - 1.5)) < 0.9 and abs(traffic[i, 1] - place) < (long + traffic[i, 3]) / 2 + 0.8:
                    free = -1
            if free < 0:
                continue
            t = traffic[free]
            t[0] = t[5] = lane - 1.5
            t[1], t[2], t[6] = place, speed, speed
            t[3], t[4], t[7] = long, (TRUCK_TALL if heavy else TALL), 1
        road[1] += (13 - 5 * busy) * (0.7 + 0.6 * chance(road))


@njit
def flow(car, traffic, road):
    """The other drivers: they keep their distance, and sometimes change lanes."""
    for i in range(VEHICLES):
        t = traffic[i]
        if t[7] == 0:
            continue
        wanted = t[6]
        for j in range(VEHICLES + 1):
            if j == i or (j < VEHICLES and traffic[j, 7] == 0) or (j == VEHICLES and car[1] > 0.05):
                continue
            x, s, speed, long = (car[0], car[2], car[5], LONG) if j == VEHICLES else (traffic[j, 0], traffic[j, 1], traffic[j, 2], traffic[j, 3])
            to = x if j == VEHICLES else traffic[j, 5]
            if s > t[1] and (abs(x - t[0]) < 0.8 or abs(to - t[5]) < 0.5):
                gap = s - t[1] - (long + t[3]) / 2
                if gap < 2.5:
                    wanted = min(wanted, speed * (0.8 if gap < 1 else 1.0))
        t[2] += min(2 * DT, max(-12 * DT, wanted - t[2]))
        if t[5] == t[0]:
            if t[3] == LONG and chance(road) < 0.004 + 0.004 * crowd(car[2]) and t[1] > car[2]:
                to = t[0] + (1 if chance(road) < 0.5 else -1)
                free = abs(to) < 2 and not (abs(to - car[0]) < 1 and t[1] - car[2] < 5)
                for j in range(VEHICLES):
                    o = traffic[j]
                    if j != i and o[7] and (abs(o[0] - to) < 0.8 or abs(o[5] - to) < 0.8) and abs(o[1] - t[1]) < (o[3] + t[3]) / 2 + 1.5:
                        free = False
                if free:
                    t[5] = to
        else:
            step = 0.8 * DT
            t[0] = t[5] if abs(t[5] - t[0]) <= step else t[0] + (step if t[5] > t[0] else -step)
    for i in range(VEHICLES):
        t = traffic[i]
        if t[7] == 0:
            continue
        behind = t[1] < car[2]
        t[1] += t[2] * DT
        if behind and t[1] < car[2] - BEHIND:
            t[7] = 0


@njit
def advance(car, traffic, road, action):
    """One step of a twentieth of a second. action: seven numbers from -1 to 1: steer, gas or brake, jump, then the thrusters
    below, behind, on the sides and in front. A jump is on above 0. The thrusters push as hard as their number says, those on
    the sides to the left below 0, and each one uses energy in proportion."""
    grounded = car[1] <= 0 and car[4] <= 0
    slowest = SLOWEST + HASTE * crowd(car[2])
    works = car[6] > 0
    below, behind, front = [min(1.0, max(0.0, action[n])) if works else 0.0 for n in (3, 4, 6)]
    sides = min(1.0, max(-1.0, action[5])) if works else 0.0
    aside = ASIDE * min(1.0, max(-1.0, action[0])) + DODGE * sides - car[3]
    limit = ((TIRES if grounded else FLAPS) + KICK * abs(sides)) * DT
    car[3] += min(limit, max(-limit, aside))
    used = FUEL_SIDE * abs(sides) + FUEL_PUSH * behind + FUEL_STOP * front
    if grounded:
        gas = min(1.0, max(-1.0, action[1]))
        car[5] += DT * (ENGINE * gas * (1 - car[5] / TOP_SPEED) if gas > 0 else BRAKE * gas)
        car[7] = max(0.0, car[7] - DT)
        if action[2] > 0 and car[7] <= 0 and car[6] >= FUEL_JUMP:
            car[4] = JUMP
            car[7] = AGAIN
            car[6] -= FUEL_JUMP
            grounded = False
    else:
        car[5] -= DT * 0.05 * car[5]
    if not grounded:
        car[4] += (THRUST * below - GRAVITY) * DT
        used += FUEL_FLY * below
    car[5] += DT * (PUSH * behind * max(0.0, 1 - car[5] / FASTEST) - STOP * front)
    car[6] = min(1.0, max(0.0, car[6] + ((FUEL_BACK if grounded else 0.0) - used) * DT))
    car[5] = max(slowest, car[5])
    before = car[2]
    ahead = np.zeros(VEHICLES)
    for i in range(VEHICLES):
        ahead[i] = traffic[i, 7] * (traffic[i, 1] > before)
    car[0] += car[3] * DT
    car[1] += car[4] * DT
    car[2] += car[5] * DT
    if car[1] <= 0:
        car[1], car[4] = 0.0, 0.0
    if abs(car[0]) > EDGE:  # it scrapes along the rail
        car[0], car[3] = (EDGE if car[0] > 0 else -EDGE), 0.0
        car[5] = max(slowest, car[5] - 6 * DT)
    flow(car, traffic, road)
    for i in range(VEHICLES):
        t = traffic[i]
        if t[7] == 0:
            continue
        if ahead[i] and t[1] <= car[2]:
            road[2] += 1
        elif not ahead[i] and t[1] > car[2]:
            road[2] -= 1  # it has taken the lead back
        if abs(t[0] - car[0]) < WIDE and abs(t[1] - car[2]) < (LONG + t[3]) / 2 and car[1] < t[4]:
            road[3] = 1
    fill(car, traffic, road)


@njit
def tilt(car):
    """How high the top of the picture looks. The camera leans down as Zoom climbs, to show where it will land."""
    return 0.1 - 0.12 * car[1]


@njit
def hidden(car, traffic, me, x, s, y):
    """Is another vehicle between the camera and this dot of vehicle me? x and s from Zoom, y below the camera."""
    for i in range(VEHICLES):
        t = traffic[i]
        near, far, left = t[1] - t[3] / 2 - car[2], t[1] + t[3] / 2 - car[2], t[0] - WIDE / 2 - car[0]
        if i == me or t[7] == 0 or far <= 0 or near >= s or x == 0 or y == 0:
            continue
        # The part of the line of sight, from 0 to 1, that is inside the box: along s, x, then y.
        a, b, low, top = left / x, (left + WIDE) / x, (-car[1] - HIGH) / y, (t[4] - car[1] - HIGH) / y
        begins, ends = max(0.0, near / s, min(a, b), min(low, top)), min(0.98, far / s, max(a, b), max(low, top))
        if begins < ends:
            return True
    return False


@njit
def truth(car, traffic, seen):
    """The best the camera could tell: how close the next vehicle is on each lane, from 0 to 1, then if it is a truck. A
    vehicle counts when at least 2 of 12 dots on it are in the picture, with nothing in front."""
    seen[:8] = 0
    for i in range(VEHICLES):
        t = traffic[i]
        near, far = t[1] - t[3] / 2 - car[2], t[1] + t[3] / 2 - car[2]
        close = (1 / (1 + max(0.0, near - LONG / 2) / 6) - 0.2) / 0.8
        if t[7] == 0 or far < 1 or close <= 0:
            continue
        dots = 0
        for n in range(12):
            x = t[0] - car[0] + (n % 4 / 3 - 0.5) * 0.9 * WIDE
            s = max(0.6, near) if n < 8 else far - 0.1  # its back, then the end of its roof
            y = t[4] * (0.15 if n < 4 else 0.85 if n < 8 else 1.001) - car[1] - HIGH
            if abs(x) < FIELD[0] * s and tilt(car) - FIELD[1] < y / s < tilt(car) and not hidden(car, traffic, i, x, s, y):
                dots += 1
                if dots > 1:
                    break
        for lane in range(LANES):
            if dots > 1 and abs(t[0] - (lane - 1.5)) < 0.6 and close > seen[lane]:
                seen[lane], seen[4 + lane] = close, 1.0 if t[4] > TALL else 0.0


@njit
def feel(car, seen):
    """What the car knows about itself, after the eight numbers of the camera."""
    seen[8] = car[0] / EDGE
    seen[9] = car[3] / ASIDE
    seen[10] = car[5] / TOP_SPEED
    seen[11] = car[1]
    seen[12] = car[4] / JUMP
    seen[13] = car[6]
    seen[14] = 1.0 if car[7] <= 0 and car[1] <= 0 and car[6] >= FUEL_JUMP else 0.0


@njit
def beside(car, traffic, seen):
    """Two short sensors, one on each side, for what the camera cannot see: 1 when a vehicle is right there."""
    seen[15] = seen[16] = 0
    for i in range(VEHICLES):
        t = traffic[i]
        aside = t[0] - car[0]
        if t[7] and abs(t[1] - car[2]) < (LONG + t[3]) / 2 + 0.4 and WIDE <= abs(aside) < 1.5 and car[1] < t[4]:
            seen[15 if aside < 0 else 16] = 1


# In a mirror, left becomes right: the lanes trade places, and two numbers change sign. So does the first output.
MIRROR = np.array([3, 2, 1, 0, 7, 6, 5, 4, 8, 9, 10, 11, 12, 13, 14, 16, 15])
SIGNS = np.array([1.0] * 8 + [-1, -1, 1, 1, 1, 1, 1, 1, 1])
OUT_SIGNS = np.array([-1.0, 1, 1, 1, 1, -1, 1])
