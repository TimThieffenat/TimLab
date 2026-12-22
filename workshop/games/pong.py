"""Pong rules, for two players. site/src/demos/pong/game.js is an exact copy for the website."""

SIZE = 16  # side of the square field; the ball is a 1x1 square
PADDLE = 3  # paddle height; paddles are 1 wide and stand against the left and right edges
PADDLE_SPEED = 0.4  # per step, like all speeds
SERVE_SPEED = 0.5
SPEED_UP = 0.03  # added at each hit
MAX_SPEED = 0.9  # below 1, so the ball cannot jump over a paddle
WIN = 5
MAX_STEPS = 3000  # two and a half minutes: two perfect players would never stop
CHECKPOINTS = [0, 100, 150, 200, 250, 300, 350, 400, 500, 600]  # games played
# Settings of train.py that suit this game. One step changes so little that the network could not tell a good move from
# a bad one: hold makes each decision last.
TRAINING = {
    "neurons": "12", "gamma": 0.97, "rate": 0.001, "exploration": 150, "memory": 500_000, "hold": 4,
}  # fmt: skip


class Game:
    size = SIZE
    step_ms = 50
    players = 2
    actions = 3

    def __init__(self, rng):
        """rng() returns a number in [0, 1)."""
        self.rng = rng
        self.paddles = [(SIZE - PADDLE) / 2] * 2  # top of each paddle, left then right
        self.score = [0, 0]
        self.steps = 0
        self.done = False
        self._serve()

    def _serve(self):
        self.x = self.y = (SIZE - 1) / 2  # top left corner of the ball
        self.vx = -SERVE_SPEED if self.rng() < 0.5 else SERVE_SPEED
        self.vy = (self.rng() - 0.5) * SERVE_SPEED

    def observe(self, player=0):
        """What a player sees, from -1 to 1: ball position and speed, own paddle, other paddle.

        The right player sees the field mirrored, so the same AI can play on both sides.
        """
        side = 1 if player == 0 else -1
        middle = (SIZE - 1) / 2
        reach = (SIZE - PADDLE) / 2
        return [
            side * (self.x - middle) / middle,
            (self.y - middle) / middle,
            side * self.vx / MAX_SPEED,
            self.vy / MAX_SPEED,
            (self.paddles[player] - reach) / reach,
            (self.paddles[1 - player] - reach) / reach,
        ]

    def step(self, actions):
        """actions: one per player, 0 stay, 1 up, 2 down. Returns one reward per player."""
        for player, action in enumerate(actions):
            moved = self.paddles[player] + (0, -PADDLE_SPEED, PADDLE_SPEED)[action]
            self.paddles[player] = min(max(moved, 0), SIZE - PADDLE)

        before = self.x
        self.x += self.vx
        self.y += self.vy
        if self.y < 0 or self.y > SIZE - 1:
            self.y = -self.y if self.y < 0 else 2 * (SIZE - 1) - self.y
            self.vy = -self.vy

        if before > 1 >= self.x:
            self._hit(0, 1)
        elif before < SIZE - 2 <= self.x:
            self._hit(1, SIZE - 2)

        self.steps += 1
        rewards = [0.0, 0.0]
        if self.x < 0 or self.x > SIZE - 1:
            winner = 1 if self.x < 0 else 0
            self.score[winner] += 1
            rewards[winner] = 1.0
            rewards[1 - winner] = -1.0
            self._serve()
        self.done = max(self.score) == WIN or self.steps == MAX_STEPS
        return rewards

    def _hit(self, player, wall):
        """Sends the ball back if the paddle is there: the farther from its middle, the steeper."""
        offset = (self.y - self.paddles[player] - (PADDLE - 1) / 2) / ((PADDLE + 1) / 2)
        if abs(offset) >= 1:
            return
        speed = min(abs(self.vx) + SPEED_UP, MAX_SPEED)
        self.x = wall
        self.vx = speed if player == 0 else -speed
        self.vy = offset * speed  # 45 degrees at most

    def action_for_keys(self, held, player):
        """Turns the keys held down into an action: W/S (Z/S on AZERTY) on the left, arrows on the right."""
        up, down = (({"w", "z"}, {"s"}), ({"up"}, {"down"}))[player]
        return {(True, False): 1, (False, True): 2}.get((bool(held & up), bool(held & down)), 0)

    def cells(self):
        """Squares to draw: (x, y, color)."""
        for x, top, color in ((0, self.paddles[0], "#ffd02e"), (SIZE - 1, self.paddles[1], "#c5cff5")):
            for i in range(PADDLE):
                yield x, top + i, color
        yield self.x, self.y, "#ff5a6e"
