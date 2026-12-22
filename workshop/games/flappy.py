"""Flappy rules, for a whole flock at once. site/src/demos/flappy/game.js is an exact copy for the website.

Every bird flies through the same gates, side by side, and they never touch each other. The gates get narrower, then
start to slide up and down. Only additions and products: Python and JavaScript must give the same numbers.
"""

import numpy as np

HEIGHT = 10  # from the ground to the ceiling, which stops birds without hurting them
BIRD = 0.3  # half the size of a bird, a square for the rules
GATE = 0.6  # half the width of a gate
SPACING = 4.5  # between two gates
FIRST = 8  # where the first gate stands
SPEED = 0.1  # per step, like all speeds
GRAVITY = 0.018
FLAP = 0.21  # upward speed given by a flap
MAX_FALL = 0.3
WIDE = 3.2  # opening of the first gate
NARROW = 2.6  # opening of the gates from number 20 on
STILL = 10  # gates that do not move, at the start
MAX_SLIDE = 0.02
EDGE = 0.8  # an opening never gets closer than this to the ground or the ceiling
AHEAD = 24  # gates exist this far in front of the birds
BEHIND = 12
STEP_MS = 30
INPUTS = 5
ACTIONS = 2  # wait, flap


class Flock:
    def __init__(self, rng, birds=1):
        """rng() returns a number in [0, 1)."""
        self.rng = rng
        self.x = 0.0  # the same for all birds
        self.y = np.full(birds, HEIGHT / 2)
        self.speed = np.zeros(birds)  # upwards
        self.alive = np.ones(birds, dtype=bool)
        self.score = np.zeros(birds, dtype=int)  # gates passed
        self.steps = 0
        self.passed = 0
        self.built = 0
        self.gates = []  # [x, middle of the opening, its speed, size of the opening]
        self._build()

    @property
    def done(self):
        return not self.alive.any()

    def _build(self):
        while FIRST + self.built * SPACING < self.x + AHEAD:
            n = self.built
            size = max(NARROW, WIDE - n * 0.03)
            low = EDGE + size / 2
            middle = low + self.rng() * (HEIGHT - 2 * low)
            slide = min(MAX_SLIDE, max(0, n - STILL + 1) * 0.0015)
            self.gates.append([FIRST + n * SPACING, middle, -slide if self.rng() < 0.5 else slide, size])
            self.built += 1
        while self.gates[0][0] < self.x - BEHIND:
            self.gates.pop(0)

    def next_gate(self):
        """The first gate that is not completely behind the birds."""
        return next(gate for gate in self.gates if gate[0] + GATE + BIRD > self.x)

    def observe(self):
        """What each bird sees, one row per bird: its own speed, then the next gate."""
        x, middle, slide, size = self.next_gate()
        seen = np.empty((len(self.y), INPUTS))
        seen[:, 0] = self.speed / MAX_FALL
        seen[:, 1] = (x - self.x) / SPACING
        seen[:, 2] = (middle - self.y) / (HEIGHT / 2)
        seen[:, 3] = size - 2.5
        seen[:, 4] = slide / MAX_SLIDE
        return seen

    def step(self, flaps):
        """flaps: one per bird, true to flap."""
        self.steps += 1
        self.x += SPEED
        for gate in self.gates:
            gate[1] += gate[2]
            low = EDGE + gate[3] / 2
            if gate[1] < low or gate[1] > HEIGHT - low:
                gate[1] = low if gate[1] < low else HEIGHT - low
                gate[2] = -gate[2]
        speed = np.where(flaps, FLAP, np.maximum(self.speed - GRAVITY, -MAX_FALL))
        y = self.y + speed
        roof = y > HEIGHT - BIRD
        self.speed = np.where(self.alive, np.where(roof, 0, speed), self.speed)
        self.y = np.where(self.alive, np.where(roof, HEIGHT - BIRD, y), self.y)

        x, middle, _, size = self.next_gate()
        self.alive &= self.y >= BIRD
        if x - GATE - BIRD < self.x:
            self.alive &= abs(self.y - middle) <= size / 2 - BIRD
        self.passed = 0 if self.x < FIRST + GATE + BIRD else int((self.x - FIRST - GATE - BIRD) / SPACING) + 1
        self.score[self.alive] = self.passed
        self._build()
