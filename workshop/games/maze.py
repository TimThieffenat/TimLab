"""Maze rules. site/src/demos/maze/game.js is an exact copy for the website.

The walker starts in a corner and looks for the exit, in the opposite one. It only knows which square it is on: it does not
see the walls, and walking into one costs a step. Several ways lead to the exit, so the first one found is rarely the
shortest.
"""

from collections import deque

MOVES = [(0, -1), (1, 0), (0, 1), (-1, 0)]  # up, right, down, left
OPENED = 0.35  # share of the dead ends that get a second way out
STEP_COST = 0.001  # tiny, but enough to get tired of squares that lead nowhere


class Maze:
    def __init__(self, size, open_sides):
        """open_sides: for each square, row after row, the set of moves that no wall stops."""
        self.size = size
        self.open = open_sides
        self.start = 0
        self.exit = size * size - 1
        self.reset()

    def reset(self):
        self.square = self.start
        self.steps = 0

    @property
    def done(self):
        return self.square == self.exit

    def step(self, move):
        """Plays one move and returns its reward: 1 at the exit, a tiny cost anywhere else."""
        self.steps += 1
        if move in self.open[self.square]:
            self.square = neighbor(self.size, self.square, move)
        return 1.0 if self.done else -STEP_COST

    def distances(self):
        """Steps from each square to the exit."""
        far = {self.exit: 0}
        queue = deque(far)
        while queue:
            square = queue.popleft()
            for move in self.open[square]:
                near = neighbor(self.size, square, move)
                if near not in far:
                    far[near] = far[square] + 1
                    queue.append(near)
        return [far[square] for square in range(self.size**2)]


def neighbor(size, square, move):
    """The square on that side, or None outside the maze."""
    x, y = square % size + MOVES[move][0], square // size + MOVES[move][1]
    return y * size + x if 0 <= x < size and 0 <= y < size else None


def draw_maze(size, rng):
    """Digs one way to every square, then opens some dead ends."""
    open_sides = [set() for _ in range(size**2)]

    def dig(square, move):
        open_sides[square].add(move)
        open_sides[neighbor(size, square, move)].add((move + 2) % 4)

    trail, seen = [0], {0}
    while trail:
        square = trail[-1]
        ways = [move for move in range(4) if neighbor(size, square, move) not in seen | {None}]
        if not ways:
            trail.pop()
            continue
        move = rng.choice(ways)
        dig(square, move)
        trail.append(neighbor(size, square, move))
        seen.add(trail[-1])
    for square in range(size**2):
        if len(open_sides[square]) == 1 and rng.random() < OPENED:
            closed = [move for move in range(4) if move not in open_sides[square] and neighbor(size, square, move) is not None]
            dig(square, rng.choice(closed))
    return Maze(size, open_sides)
