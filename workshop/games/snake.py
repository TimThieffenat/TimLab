"""Snake rules. site/src/demos/snake/game.js is an exact copy for the website."""

SIZE = 12
CHECKPOINTS = [0, 60, 70, 75, 100]  # games played; past 100 the score levels off around 20
MOVES = [(0, -1), (1, 0), (0, 1), (-1, 0)]  # up, right, down, left


class Game:
    size = SIZE
    step_ms = 110
    actions = 3

    def __init__(self, rng, size=SIZE, vision=1):
        """rng() returns a number in [0, 1). size: cells per side, 6 or more.
        vision: how many cells around its head the AI sees, 0 for the whole board."""
        self.rng = rng
        self.size = size
        self.vision = vision
        x, y = size // 2 - 1, size // 2
        self.body = [(x, y), (x - 1, y), (x - 2, y)]  # head first
        self.direction = 1
        self.score = 0
        self.hunger = 0
        self.done = False
        self._place_food()

    def _place_food(self):
        taken = set(self.body)
        free = [(x, y) for y in range(self.size) for x in range(self.size) if (x, y) not in taken]
        self.food = free[int(self.rng() * len(free))] if free else None

    def _next_head(self, direction):
        dx, dy = MOVES[direction]
        return self.body[0][0] + dx, self.body[0][1] + dy

    def _is_deadly(self, cell):
        x, y = cell
        # The tail moves at the same time as the head, so its cell is free.
        return not (0 <= x < self.size and 0 <= y < self.size) or cell in self.body[:-1]

    def observe(self):
        """What the AI sees: 3 dangers, 4 directions, 4 apple positions."""
        d = self.direction
        x, y = self.body[0]
        fx, fy = self.food or (x, y)
        flags = [self._is_deadly(self._next_head((d + turn) % 4)) for turn in (0, 1, 3)]
        flags += [d == i for i in range(4)]
        flags += [fx < x, fx > x, fy < y, fy > y]
        return [float(f) for f in flags]

    def step(self, action):
        """action: 0 straight on, 1 turn right, 2 turn left. Returns the reward."""
        self.direction = (self.direction + (0, 1, 3)[action]) % 4
        head = self._next_head(self.direction)
        self.hunger += 1
        if self._is_deadly(head) or self.hunger > self.size * self.size:
            self.done = True
            return -1.0
        self.body.insert(0, head)
        if head != self.food:
            self.body.pop()
            return 0.0
        self.score += 1
        self.hunger = 0
        self._place_food()
        self.done = self.food is None  # full grid: the game is won
        return 1.0

    def action_for_key(self, key):
        """Turns an arrow key into an action. key is None when nothing is pressed."""
        if key not in ("Up", "Right", "Down", "Left"):
            return 0
        turn = (("Up", "Right", "Down", "Left").index(key) - self.direction) % 4
        return {1: 1, 3: 2}.get(turn, 0)  # reversing is impossible

    def cells(self):
        """Cells to draw: (x, y, color)."""
        if self.food:
            yield *self.food, "#ff5a6e"
        for cell in self.body[1:]:
            yield *cell, "#ffd02e"
        yield *self.body[0], "#ffffff"
