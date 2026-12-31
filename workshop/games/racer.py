"""Racer rules: a car on a random track seen from above. site/src/demos/racer/game.js is an exact copy for the website.

A track goes from a start to a finish over square tiles, each one a straight or a 90 degree bend. Lengths are in tiles, speeds in tiles per step.
There is no sine or cosine here: their last digits differ between Python and browsers. Square roots do not.
"""

from math import floor, sqrt

SIZE = 14  # the track fits in a square of SIZE x SIZE tiles
FEWEST = 5  # bends of a track
MOST = 30
BACKTRACK = 5  # bends given up at most when the way is blocked
ROAD = 0.38  # half the width of the road
ACCELERATION = 0.01
DRAG = 0.045  # top speed: ACCELERATION / DRAG
BRAKE = 0.02
MIN_SPEED = 0.045
GRIP = 0.5  # share of the sideways slide kept at each step
TURN = 0.24  # radians per step with the wheel fully turned
WHEEL = 0.34  # how much of its way the wheel turns per step
GRASS = 0.7  # share of the speed kept at each step on the grass
RESPITE = 30  # steps a forgiving run allows on the grass
PATIENCE = 120  # steps allowed without reaching a new tile
SURE = 1  # the AI only turns the wheel when its answer goes past this, on one side or the other
SHORTCUT = 6  # tiles reached at once by cutting across the grass, at most
# The AI sees inside an oval around the car, longer toward the front.
FRONT = 4.0
BACK = 0.7
SIDE = 1.2
# Possible numbers of rays, with the cosine and sine of the angle between two of them.
RAYS = {
    12: (0.8660254037844387, 0.4999999999999999),
    20: (0.9510565162951535, 0.3090169943749474),
    32: (0.9807852804032304, 0.1950903220161282),
}
CHECKPOINTS = [0, 10, 20, 30, 40, 60, 100, 150]  # generations
TRAINING = {"neurons": "0"}  # no hidden layer: what the AI sees goes straight to the wheel and to the pedal
EVOLUTION = {"pairs": 32, "games": 16, "spread": 0.3, "rate": 0.08, "blank": True}  # settings of evolve.py
# The networks of the website: neurons and options of Game.
NETWORKS = [("0", {"rays": 12}), ("0", {"rays": 20}), ("0", {"rays": 32})]
# The rivals on the website, slowest first: folder in models/racer and generations.
RIVALS = [
    ("12-0", 10), ("20-0", 20), ("12-0", 40), ("12-0", 30), ("12-0", 60),
    ("20-0", 60), ("32-0", 60), ("12-0", 150), ("32-0", 150), ("20-0", 150),
]  # fmt: skip


class Track:
    def __init__(self, rng):
        self.tiles = _draw(rng)
        # Directions in which the car leaves and enters each tile. Both ends of the track are straight.
        self.exits = [_minus(b, a) for a, b in zip(self.tiles, self.tiles[1:])]
        self.exits.append(self.exits[-1])
        self.entries = [self.exits[0]] + self.exits[:-1]
        self.index = {tile: i for i, tile in enumerate(self.tiles)}
        self.length = len(self.tiles) - 1  # tiles to reach before the finish

    def bend(self, i):
        """-1 if tile i bends left, 1 if it bends right, 0 if it is straight or past the finish."""
        if i > self.length:
            return 0
        (ax, ay), (bx, by) = self.entries[i], self.exits[i]
        return ax * by - ay * bx

    def on_road(self, x, y):
        i = self.index.get((floor(x), floor(y)))
        if i is None:
            return False
        (ax, ay), (bx, by) = self.entries[i], self.exits[i]
        x -= self.tiles[i][0] + 0.5
        y -= self.tiles[i][1] + 0.5
        if (ax, ay) == (bx, by):
            return abs(x * ay - y * ax) <= ROAD
        # A bend is a quarter of a ring around the corner between its entry and its exit.
        x -= (bx - ax) / 2
        y -= (by - ay) / 2
        return (0.5 - ROAD) * (0.5 - ROAD) <= x * x + y * y <= (0.5 + ROAD) * (0.5 + ROAD)


def _draw(rng):
    """Walks at random from a random tile, turning after 1 to 3 tiles.

    When the way is blocked, it goes back a few bends and tries another one.
    """
    bends = FEWEST + floor(rng() * (MOST - FEWEST + 1))
    tiles = [(floor(rng() * SIZE), floor(rng() * SIZE))]
    ways = []  # the straight lines so far: direction, and number of tiles before each
    while len(ways) <= bends:
        dx, dy = ((0, -1), (1, 0), (0, 1), (-1, 0))[floor(rng() * 4)]
        if ways:
            dx, dy, _ = ways[-1]
            dx, dy = (-dy, dx) if rng() < 0.5 else (dy, -dx)
        ways.append((dx, dy, len(tiles)))
        for _ in range(1 + floor(rng() * 3)):
            x, y = tiles[-1][0] + dx, tiles[-1][1] + dy
            if not (0 <= x < SIZE and 0 <= y < SIZE) or (x, y) in tiles:
                kept = max(0, len(ways) - 1 - floor(rng() * BACKTRACK))
                del tiles[ways[kept][2]:]
                del ways[kept:]
                break
            tiles.append((x, y))
    return tiles


def oval(rays):
    """The end of each ray around a car heading toward +x: from behind it, by its left, its front, then its right."""
    cos, sin = RAYS[rays]
    x, y = -1.0, 0.0
    ends = []
    for _ in range(rays):
        # Points of a circle, stretched: this puts more rays toward the front, where the car needs them.
        ends.append((x * (FRONT + BACK) / 2 + (FRONT - BACK) / 2, y * SIDE))
        x, y = x * cos - y * sin, x * sin + y * cos
    return ends


def _minus(a, b):
    return a[0] - b[0], a[1] - b[1]


class Game:
    size = SIZE
    step_ms = 50
    actions = 6
    outputs = 2  # the wheel, from left to right, and the pedal: accelerate above zero, brake below

    def __init__(self, rng, track=None, forgiving=False, rays=20):
        """rng() returns a number in [0, 1). Pass a track to drive it again.

        Leaving the road ends the run at once, unless forgiving: then the grass slows the car, and the run only ends if it
        stays there too long. rays is one of RAYS: how many lines leave the car.
        """
        self.oval = oval(rays)[1:]  # an AI drives as well or better without the one right behind it
        self.track = track or Track(rng)
        self.forgiving = forgiving
        self.reached = 0  # tiles passed
        (x, y), (dx, dy) = self.track.tiles[0], self.track.entries[0]
        self.x = x + 0.5
        self.y = y + 0.5
        self.heading = float(dx), float(dy)
        self.speed = 0.0 if forgiving else MIN_SPEED
        self.slide = 0.0  # sideways speed, to the right of the car
        self.wheel = 0.0  # from -1, fully left, to 1, fully right
        self.lost = 0  # steps in a row on the grass
        self.steps = 0
        self.waiting = 0
        self.finished = False
        self.done = False

    @property
    def score(self):
        """Percentage of the track driven."""
        return 100 * self.reached // self.track.length

    def _look(self, end):
        """Share of a ray, from 0 to 1, before it meets the edge of the road. 1: no edge that close."""
        hx, hy = self.heading
        dx, dy = hx * end[0] - hy * end[1], hx * end[1] + hy * end[0]
        near, step = 0.0, 1 / 32  # an eighth of a tile at most, to notice the grass between two roads
        while near < 1 and self.track.on_road(self.x + dx * (near + step), self.y + dy * (near + step)):
            near += step
        if near < 1:
            for _ in range(3):
                step /= 2
                if self.track.on_road(self.x + dx * (near + step), self.y + dy * (near + step)):
                    near += step
        return near

    def sight(self):
        return [self._look(end) for end in self.oval]

    def observe(self):
        """What the AI sees: the edge of the road along each ray, then its speed."""
        return [*self.sight(), self.speed * DRAG / ACCELERATION]

    def step(self, action):
        """action: 0 straight on, 1 left, 2 right while accelerating; 3, 4, 5 the same while braking.

        For people only: 6, 7, 8 with no pedal, and 9, 10, 11 while braking to a stop.
        """
        pedal = action // 3
        slowest = MIN_SPEED if pedal < 2 else 0.0
        hx, hy = self.heading
        vx, vy = hx * self.speed - hy * self.slide, hy * self.speed + hx * self.slide
        target = (0, -1, 1)[action % 3]
        self.wheel += min(max(target - self.wheel, -WHEEL), WHEEL)
        turn = self.wheel * TURN * min(self.speed / MIN_SPEED, 1)  # a stopped car does not turn
        hx, hy = hx - hy * turn, hy + hx * turn
        length = sqrt(hx * hx + hy * hy)
        hx, hy = hx / length, hy / length
        self.heading = hx, hy
        # The car turns first, then its tires bring its movement back in line.
        self.speed = vx * hx + vy * hy
        self.slide = (vy * hx - vx * hy) * GRIP
        self.speed += (ACCELERATION, -BRAKE, 0, -BRAKE)[pedal] - self.speed * DRAG
        self.speed = max(self.speed, slowest)
        self.x += hx * self.speed - hy * self.slide
        self.y += hy * self.speed + hx * self.slide
        self.steps += 1
        self.waiting += 1

        on_road = self.track.on_road(self.x, self.y)
        if self.forgiving:
            self.lost = 0 if on_road else self.lost + 1
            if self.lost:
                self.speed = max(self.speed * GRASS, slowest)
        if self.lost > RESPITE if self.forgiving else not on_road or self.waiting > PATIENCE:
            self.done = True
            return -1.0
        ahead = self.track.index.get((floor(self.x), floor(self.y)), 0) - self.reached
        if not 1 <= ahead <= SHORTCUT:
            return 0.0
        self.reached += ahead
        self.waiting = 0
        self.finished = self.done = self.reached == self.track.length
        return 1.0

    @staticmethod
    def choose(answers):
        """The action of a network that answers with a wheel and a pedal."""
        wheel, pedal = answers
        return (2 if wheel > SURE else 1 if wheel < -SURE else 0) + (0 if pedal > 0 else 3)

    def action_for_keys(self, held, player=0):
        """Up accelerates, down brakes, left and right steer."""
        steer = {(True, False): 1, (False, True): 2}.get(("left" in held, "right" in held), 0)
        return steer + (9 if "down" in held else 0 if "up" in held else 6)

    def lines(self):
        """Lines to draw, back to front: (points, width, color)."""
        track = self.track
        road = []
        for (x, y), (ax, ay), (bx, by) in zip(track.tiles, track.entries, track.exits):
            x, y = x + 0.5, y + 0.5
            for t in (0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1):  # a curve from the entry of the tile to its exit
                enter, leave = (1 - t) ** 2 / 2, t**2 / 2
                road.append((x - ax * enter + bx * leave, y - ay * enter + by * leave))
        yield road, 2 * ROAD + 0.1, "#c5cff5"
        yield road, 2 * ROAD, "#1b1748"
        (x, y), (dx, dy) = track.tiles[-1], track.exits[-1]
        x, y = x + 0.5 - dx / 2, y + 0.5 - dy / 2  # the run ends when the car enters the last tile
        yield [(x - dy * ROAD, y + dx * ROAD), (x + dy * ROAD, y - dx * ROAD)], 0.1, "#ffffff"
        hx, hy = self.heading
        yield [(self.x - hx * 0.17, self.y - hy * 0.17), (self.x + hx * 0.17, self.y + hy * 0.17)], 0.18, "#ffd02e"
        yield [(self.x + hx * 0.05, self.y + hy * 0.05), (self.x + hx * 0.1, self.y + hy * 0.1)], 0.14, "#ff5a6e"
