"""Snake rules. site/src/demos/snake/game.js is an exact copy for the website."""

SIZE = 12
HUNGER = 2  # it starves after this many boards of moves without an apple. With 1, a long snake has no time to tidy up.
CHECKPOINTS = [0, 20, 40, 80, 200]  # generations
# Settings of evolve.py: pairs of copies at each generation, games each copy plays, size of its differences, learning
# rate, and the boards they play on in turn. Games on a small board are ten times faster, and what they teach works on the
# others, except with a short sight: 10 cells see all of a small board, and learn nothing about what is hidden.
EVOLUTION = {
    "pairs": 32, "games": 16, "spread": 0.2, "rate": 0.05, "boards": (8, 8, 8, 12), "short_sight_boards": (8, 12),
}  # fmt: skip
# The networks of the website: neurons and options of Game. They play on any board. Seeing the whole board, the snake
# needs no hidden layer: see genes() and shape() in snake_fast.py.
NETWORKS = [("32", {"vision": vision}) for vision in (1, 2, 3, 5, 10)] + [("0", {"vision": 0})]
# Other settings to check on the website: publish.py records a game with each.
RECORDED = [{"size": 8}, {"size": 16, "vision": 2}]
MOVES = [(0, -1), (1, 0), (0, 1), (-1, 0)]  # up, right, down, left


class Game:
    size = SIZE
    step_ms = 110
    actions = 3

    def __init__(self, rng, size=SIZE, vision=0):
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

    def _explore(self, start):
        """What moving to a cell leads to, within sight: steps to the apple if the snake can get out
        after eating it, steps to a way out, free cells within reach.

        A way out is the tail, which moves away as the snake follows it, or anywhere out of sight.
        Without one the snake is locked in. The steps are 0 when there is no way.
        """
        body = [start] + (self.body if start == self.food else self.body[:-1])
        steps, _, way_out = self._reach(body)
        if start == self.food:
            return 1 if way_out else 0, way_out, len(steps)
        early, before, _ = self._reach(body, moving=True)
        apple = early.get(self.food, 0) if way_out else 0
        if apple:  # the snake as it will be once the apple is eaten
            path = [self.food]
            while path[-1] != start:
                path.append(before[path[-1]])
            if not self._reach((path + body[1:])[: len(body) + 1])[2]:
                apple = 0
        return apple, way_out, len(steps)

    def _reach(self, body, moving=False):
        """Spreads from the head of a body to the free cells in sight. Returns the steps to each, the cell before each,
        and the steps to a way out. moving: also uses the cells that the body will have left by then."""
        size, sight = self.size, self.vision * self.vision
        head_x, head_y = self.body[0]
        start, tail = body[0], body[-1]
        leaves = {cell: i for i, cell in enumerate(reversed(body))}  # steps before each cell is free
        steps, before = {start: 1}, {}
        queue = [start]
        way_out = 1 if len(body) >= size * size else 0
        for cell in queue:  # the queue grows during the loop
            x, y = cell
            for near in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                nx, ny = near
                if near in steps or not (0 <= nx < size and 0 <= ny < size):
                    continue
                if leaves.get(near, 0) > (steps[cell] - 1 if moving else 0):
                    continue
                if sight and (nx - head_x) ** 2 + (ny - head_y) ** 2 > sight:
                    way_out = size * size + 1
                    continue
                steps[near] = steps[cell] + 1
                before[near] = cell
                queue.append(near)
                if near == tail:
                    way_out = max(way_out, steps[near])
        return steps, before, way_out

    def observe(self):
        """What the AI sees, 18 numbers from 0 to 1. The first 12 come in threes: straight on, right, left.

        Danger; apple path, 1 for the shortest, halved for each extra step, 0 if there is none or if eating it locks the snake in;
        way out, from 1 for the longest down to 0.5, 0 if there is none; share of the free cells within reach;
        apple ahead, right, behind, left; length; hunger.
        """
        cells = self.size * self.size
        turns = [self._next_head((self.direction + turn) % 4) for turn in (0, 1, 3)]
        danger = [self._is_deadly(cell) for cell in turns]
        apple, out, room = zip(*((0, 0, 0) if deadly else self._explore(cell) for cell, deadly in zip(turns, danger)))
        shortest = min((steps for steps in apple if steps), default=0)
        longest = max(out)
        x, y = self.body[0]
        fx, fy = self.food or (x, y)
        dx, dy = MOVES[self.direction]
        ahead = (fx - x) * dx + (fy - y) * dy
        right = (fy - y) * dx - (fx - x) * dy
        return (
            [float(deadly) for deadly in danger]
            + [2.0 ** (shortest - steps) if steps else 0.0 for steps in apple]
            + [0.5 + 0.5 * 2.0 ** max(steps - longest, -50) if steps else 0.0 for steps in out]
            + [min(count / (cells - len(self.body) + 1), 1.0) for count in room]
            + [float(ahead > 0), float(right > 0), float(ahead < 0), float(right < 0)]
            + [len(self.body) / cells, self.hunger / (HUNGER * cells)]
        )

    def step(self, action):
        """action: 0 straight on, 1 turn right, 2 turn left. Returns the reward."""
        self.direction = (self.direction + (0, 1, 3)[action]) % 4
        head = self._next_head(self.direction)
        self.hunger += 1
        if self._is_deadly(head) or self.hunger > HUNGER * self.size * self.size:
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
