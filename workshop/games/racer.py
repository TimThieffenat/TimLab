"""Racer rules: a car on a random track seen from above. site/src/demos/racer/game.js is an exact copy for the website.

A track goes from a start to a finish over square tiles, each one a straight or a 90 degree bend. Lengths are in tiles, speeds in tiles per step.
There is no sine or cosine here: their last digits differ between Python and browsers. Square roots do not.
"""

from math import floor, sqrt

SIZE = 10  # the track fits in a square of SIZE x SIZE tiles
BENDS = 15
ROAD = 0.38  # half the width of the road
ACCELERATION = 0.0042
DRAG = 0.03  # top speed: ACCELERATION / DRAG
BRAKE = 0.008
MIN_SPEED = 0.03
GRIP = 0.5  # share of the sideways slide kept at each step
TURN = 0.15  # radians per step with the wheel fully turned
WHEEL = 0.34  # how much of its way the wheel turns per step
GRASS = 0.7  # share of the speed kept at each step on the grass
RESCUE = 20  # steps on the grass before the car is put back on the road
PATIENCE = 120  # steps allowed without reaching a new tile
VIEW = 2.0  # how far the AI sees
# Cosine and sine of 0, 25, 50 and 90 degrees to each side.
RAYS = [
    (0.0, -1.0), (0.6427876096865394, -0.766044443118978), (0.9063077870366499, -0.42261826174069944),
    (1.0, 0.0),
    (0.9063077870366499, 0.42261826174069944), (0.6427876096865394, 0.766044443118978), (0.0, 1.0),
]
CHECKPOINTS = [0, 100, 200, 400, 800]  # runs driven; provisional, no AI has been trained yet


class Track:
    def __init__(self, rng):
        """Tries tracks until one fits without crossing itself."""
        self.tiles = None
        while self.tiles is None:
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
    """Walks at random from a random tile, turning after 1 to 3 tiles. None if the way is blocked."""
    x, y = floor(rng() * SIZE), floor(rng() * SIZE)
    dx, dy = ((0, -1), (1, 0), (0, 1), (-1, 0))[floor(rng() * 4)]
    tiles = [(x, y)]
    for _ in range(BENDS + 1):
        for _ in range(1 + floor(rng() * 3)):
            x, y = x + dx, y + dy
            if not (0 <= x < SIZE and 0 <= y < SIZE) or (x, y) in tiles:
                return None
            tiles.append((x, y))
        dx, dy = (-dy, dx) if rng() < 0.5 else (dy, -dx)
    return tiles


def _minus(a, b):
    return a[0] - b[0], a[1] - b[1]


class Game:
    size = SIZE
    step_ms = 50
    actions = 6

    def __init__(self, rng, track=None, forgiving=False):
        """rng() returns a number in [0, 1). Pass a track to drive it again.

        Leaving the road ends the run, unless forgiving: then the grass slows the car, which is soon put back on the road.
        """
        self.track = track or Track(rng)
        self.forgiving = forgiving
        self.reached = 0  # tiles passed
        self._place()
        self.steps = 0
        self.waiting = 0
        self.finished = False
        self.done = False

    def _place(self):
        """Puts the car where it entered the last tile it reached, almost stopped."""
        (x, y), (dx, dy) = self.track.tiles[self.reached], self.track.entries[self.reached]
        back = 0.4 if self.reached else 0
        self.x = x + 0.5 - dx * back
        self.y = y + 0.5 - dy * back
        self.heading = float(dx), float(dy)
        self.speed = MIN_SPEED
        self.slide = 0.0  # sideways speed, to the right of the car
        self.wheel = 0.0  # from -1, fully left, to 1, fully right
        self.lost = 0  # steps in a row on the grass

    @property
    def score(self):
        """Percentage of the track driven."""
        return 100 * self.reached // self.track.length

    def _look(self, cos, sin):
        """Distance to the edge of the road in a direction relative to the car."""
        hx, hy = self.heading
        dx, dy = hx * cos - hy * sin, hx * sin + hy * cos
        near, step = 0.0, 0.05  # small enough to notice the grass between two roads
        while near < VIEW and self.track.on_road(self.x + dx * (near + step), self.y + dy * (near + step)):
            near += step
        for _ in range(2):
            step /= 2
            if self.track.on_road(self.x + dx * (near + step), self.y + dy * (near + step)):
                near += step
        return min(near / VIEW, 1.0)

    def observe(self):
        """What the AI sees: the edge of the road in 7 directions, left to right, its speed, its slide, its wheel, the next 3 bends."""
        return (
            [self._look(cos, sin) for cos, sin in RAYS]
            + [self.speed * DRAG / ACCELERATION, self.slide * DRAG / ACCELERATION, self.wheel]
            + [float(self.track.bend(self.reached + i)) for i in (1, 2, 3)]
        )

    def step(self, action):
        """action: 0 straight on, 1 left, 2 right while accelerating; 3, 4, 5 the same while braking."""
        hx, hy = self.heading
        vx, vy = hx * self.speed - hy * self.slide, hy * self.speed + hx * self.slide
        target = (0, -1, 1)[action % 3]
        self.wheel += min(max(target - self.wheel, -WHEEL), WHEEL)
        turn = self.wheel * TURN
        hx, hy = hx - hy * turn, hy + hx * turn
        length = sqrt(hx * hx + hy * hy)
        hx, hy = hx / length, hy / length
        self.heading = hx, hy
        # The car turns first, then its tyres bring its movement back in line.
        self.speed = vx * hx + vy * hy
        self.slide = (vy * hx - vx * hy) * GRIP
        self.speed += (ACCELERATION if action < 3 else -BRAKE) - self.speed * DRAG
        self.speed = max(self.speed, MIN_SPEED)
        self.x += hx * self.speed - hy * self.slide
        self.y += hy * self.speed + hx * self.slide
        self.steps += 1
        self.waiting += 1

        on_road = self.track.on_road(self.x, self.y)
        if self.forgiving:
            self.lost = 0 if on_road else self.lost + 1
            if self.lost > RESCUE:
                self._place()
            elif self.lost:
                self.speed = max(self.speed * GRASS, MIN_SPEED)
        elif not on_road or self.waiting > PATIENCE:
            self.done = True
            return -1.0
        if not on_road or self.track.index[floor(self.x), floor(self.y)] != self.reached + 1:
            return 0.0
        self.reached += 1
        self.waiting = 0
        self.finished = self.done = self.reached == self.track.length
        return 1.0

    def action_for_keys(self, held, player=0):
        """The car accelerates by itself: left and right steer, down brakes."""
        steer = {(True, False): 1, (False, True): 2}.get(("left" in held, "right" in held), 0)
        return steer + 3 if "down" in held else steer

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
