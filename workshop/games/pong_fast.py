"""The game of pong.py, compiled by Numba with both players inside: a whole game takes less than a millisecond.

Evolution needs hundreds of thousands of games. test_pong.py checks that both versions play exactly the same.
"""

import numpy as np
from numba import njit

from games.pong import MAX_SPEED, MAX_STEPS, PADDLE, PADDLE_SPEED, SERVE_SPEED, SIZE, SPEED_UP, WIN

CHASER = np.zeros(0)  # a player with no weights: its paddle follows the ball


@njit(cache=True)
def choose(weights, seen):
    """The move of a network without hidden layer. weights: 3 for each input, then the 3 biases."""
    if not len(weights):
        gap = seen[1] * (SIZE - 1) / 2 - seen[4] * (SIZE - PADDLE) / 2
        return 1 if gap < -0.4 else 2 if gap > 0.4 else 0
    answers = weights[18:].copy()
    for i in range(6):
        for move in range(3):
            answers[move] += seen[i] * weights[3 * i + move]
    return int(np.argmax(answers))


@njit(cache=True)
def play(left, right, seed):
    """Plays a whole game. Returns the points of each side and the number of steps."""
    np.random.seed(seed)
    middle, reach = (SIZE - 1) / 2, (SIZE - PADDLE) / 2
    paddles, points = np.full(2, reach), np.zeros(2, np.int64)
    x = y = middle
    vx = -SERVE_SPEED if np.random.random() < 0.5 else SERVE_SPEED
    vy = (np.random.random() - 0.5) * SERVE_SPEED
    steps = 0
    seen, moves = np.zeros(6), np.zeros(2, np.int64)
    while True:
        for player in range(2):
            side = 1 if player == 0 else -1
            seen[0], seen[1] = side * (x - middle) / middle, (y - middle) / middle
            seen[2], seen[3] = side * vx / MAX_SPEED, vy / MAX_SPEED
            seen[4], seen[5] = (paddles[player] - reach) / reach, (paddles[1 - player] - reach) / reach
            moves[player] = choose(left if player == 0 else right, seen)
        for player in range(2):
            moved = paddles[player] + (0.0, -PADDLE_SPEED, PADDLE_SPEED)[moves[player]]
            paddles[player] = min(max(moved, 0), SIZE - PADDLE)
        before = x
        x += vx
        y += vy
        if y < 0 or y > SIZE - 1:
            y = -y if y < 0 else 2 * (SIZE - 1) - y
            vy = -vy
        hit = 0 if before > 1 >= x else 1 if before < SIZE - 2 <= x else -1
        if hit >= 0:
            offset = (y - paddles[hit] - (PADDLE - 1) / 2) / ((PADDLE + 1) / 2)
            if abs(offset) < 1:
                speed = min(abs(vx) + SPEED_UP, MAX_SPEED)
                x = 1.0 if hit == 0 else SIZE - 2.0
                vx = speed if hit == 0 else -speed
                vy = offset * speed
        steps += 1
        if x < 0 or x > SIZE - 1:
            points[1 if x < 0 else 0] += 1
            x = y = middle
            vx = -SERVE_SPEED if np.random.random() < 0.5 else SERVE_SPEED
            vy = (np.random.random() - 0.5) * SERVE_SPEED
        if points.max() == WIN or steps == MAX_STEPS:
            return points[0], points[1], steps


@njit(cache=True)
def grade(weights, rivals, seeds):
    """The average lead at the end of some games, and 3 points more for a win."""
    total = 0.0
    for i in range(len(seeds)):
        mine, theirs, _ = play(weights, rivals[i], seeds[i])
        total += mine - theirs + 3 * np.sign(mine - theirs)
    return total / len(seeds)


def rate(genomes, neurons, options, games, past):
    """All the copies play the same games, against the network as it was before: often lately, sometimes long ago."""
    rng = np.random.default_rng(games.start)
    rivals = np.array([past[-1 - int(len(past) * rng.random() ** 2)] for _ in games])
    return [grade(weights, rivals, np.array(games)) for weights in genomes]


def measure(weights, neurons, options, seeds):
    """The % of games won against a paddle that follows the ball, and the seconds of a game against itself."""
    won = [play(weights, CHASER, seed)[:2] for seed in seeds]
    return {
        "wins": sum(100 * (mine > theirs) + 50 * (mine == theirs) for mine, theirs in won) / len(won),
        "seconds": sum(play(weights, weights, seed)[2] for seed in seeds) / len(won) / 20,
    }
