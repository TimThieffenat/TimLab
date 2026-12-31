"""The game of snake.py, compiled by Numba with the network inside: a whole game takes a few milliseconds.

Evolution needs hundreds of thousands of games. test_snake.py checks that both versions play exactly the same.
"""

import numpy as np
from numba import njit

from games.snake import EVOLUTION, HUNGER, SIZE

# In the order of snake.py: it decides between two paths of the same length.
AROUND_X, AROUND_Y = np.array([1, -1, 0, 0]), np.array([0, 0, 1, -1])
MOVES_X, MOVES_Y = np.array([0, 1, 0, -1]), np.array([-1, 0, 1, 0])  # up, right, down, left
TURNS = np.array([0, 1, 3])  # straight on, right, left


@njit(cache=True)
def reach(body, length, size, sight, head_x, head_y, moving, steps, before, queue, leaves):
    """Game._reach. Cells are numbers, y * size + x. Returns the steps to a way out and the cells within reach."""
    cells = size * size
    steps[:] = 0
    leaves[:] = 0
    for i in range(length):
        leaves[body[length - 1 - i]] = i
    tail = body[length - 1]
    steps[body[0]] = 1
    queue[0] = body[0]
    count, done = 1, 0
    way_out = 1 if length >= cells else 0
    while done < count:
        cell = queue[done]
        done += 1
        x, y = cell % size, cell // size
        for side in range(4):
            nx, ny = x + AROUND_X[side], y + AROUND_Y[side]
            if nx < 0 or ny < 0 or nx >= size or ny >= size:
                continue
            near = ny * size + nx
            if steps[near] or leaves[near] > (steps[cell] - 1 if moving else 0):
                continue
            if sight and (nx - head_x) ** 2 + (ny - head_y) ** 2 > sight:
                way_out = cells + 1
                continue
            steps[near] = steps[cell] + 1
            before[near] = cell
            queue[count] = near
            count += 1
            if near == tail:
                way_out = max(way_out, steps[near])
    return way_out, count


@njit(cache=True)
def explore(snake, length, start, food, size, vision):
    """Game._explore: steps to the apple, steps to a way out, free cells within reach. food is -1 on a full board."""
    cells = size * size
    head_x, head_y, sight = snake[0] % size, snake[0] // size, vision * vision
    steps, before, queue, leaves = np.zeros((4, cells), np.int64)
    kept = length if start == food else length - 1
    body = np.empty(cells + 2, np.int64)
    body[0] = start
    body[1 : kept + 1] = snake[:kept]
    way_out, count = reach(body, kept + 1, size, sight, head_x, head_y, False, steps, before, queue, leaves)
    if start == food:
        return (1 if way_out else 0), way_out, count
    if not way_out or food < 0:
        return 0, way_out, count
    reach(body, kept + 1, size, sight, head_x, head_y, True, steps, before, queue, leaves)
    apple = steps[food]
    if apple:  # the snake as it will be once the apple is eaten
        path = np.empty(2 * cells + 2, np.int64)
        path[0] = food
        long = 1
        while path[long - 1] != start:
            path[long] = before[path[long - 1]]
            long += 1
        path[long : long + kept] = body[1 : kept + 1]
        long = min(long + kept, kept + 2)
        if not reach(path, long, size, sight, head_x, head_y, False, steps, before, queue, leaves)[0]:
            apple = 0
    return apple, way_out, count


@njit(cache=True)
def place_food(snake, length, taken, draw):
    """Game._place_food. draw: a number in [0, 1)."""
    taken[:] = False
    for i in range(length):
        taken[snake[i]] = True
    rank = int(draw * (len(taken) - length))
    for cell in range(len(taken)):
        if not taken[cell]:
            if rank == 0:
                return cell
            rank -= 1
    return -1


@njit(cache=True)
def observe(snake, length, direction, food, hunger, size, vision):
    """Game.observe."""
    cells = size * size
    x, y = snake[0] % size, snake[0] // size
    views = np.zeros(18)
    apple, out, room = np.zeros((3, 3), np.int64)
    for i in range(3):
        turn = (direction + TURNS[i]) % 4
        nx, ny = x + MOVES_X[turn], y + MOVES_Y[turn]
        deadly = nx < 0 or ny < 0 or nx >= size or ny >= size
        if not deadly:
            for k in range(length - 1):
                if snake[k] == ny * size + nx:
                    deadly = True
                    break
        if deadly:
            views[i] = 1.0
        else:
            apple[i], out[i], room[i] = explore(snake, length, ny * size + nx, food, size, vision)
    shortest = 0
    for steps in apple:
        if steps and (shortest == 0 or steps < shortest):
            shortest = steps
    longest = out.max()
    for i in range(3):
        views[3 + i] = 2.0 ** (shortest - apple[i]) if apple[i] else 0.0
        views[6 + i] = 0.5 + 0.5 * 2.0 ** max(out[i] - longest, -50) if out[i] else 0.0
        views[9 + i] = min(room[i] / (cells - length + 1), 1.0)
    fx, fy = (food % size, food // size) if food >= 0 else (x, y)
    ahead = (fx - x) * MOVES_X[direction] + (fy - y) * MOVES_Y[direction]
    right = (fy - y) * MOVES_X[direction] - (fx - x) * MOVES_Y[direction]
    views[12:16] = np.array([ahead > 0, right > 0, ahead < 0, right < 0])
    views[16] = length / cells
    views[17] = hunger / (HUNGER * cells)
    return views


@njit(cache=True)
def choose(weights, layers, views):
    """The move the network prefers. weights: those of each layer, then its biases, one after the other."""
    start, values = 0, views
    for depth, size in enumerate(layers):
        entries = len(values)
        after = weights[start + entries * size : start + (entries + 1) * size].copy()
        for i in range(entries):
            if values[i]:
                for j in range(size):
                    after[j] += values[i] * weights[start + i * size + j]
        start += (entries + 1) * size
        values = after if depth == len(layers) - 1 else np.maximum(after, 0.0)
    return int(np.argmax(values))


@njit(cache=True)
def play(weights, layers, size, vision, seed):
    """Plays a whole game. Returns the apples, whether the board is full, and the number of moves."""
    np.random.seed(seed)
    cells = size * size
    taken = np.zeros(cells, np.bool_)
    snake = np.zeros(cells + 2, np.int64)
    snake[:3] = (size // 2) * size + size // 2 - 1 - np.arange(3)
    length, direction, hunger, score, moves = 3, 1, 0, 0, 0
    food = place_food(snake, length, taken, np.random.random())
    while True:
        views = observe(snake, length, direction, food, hunger, size, vision)
        action = choose(weights, layers, views)
        direction = (direction + TURNS[action]) % 4
        hunger += 1
        moves += 1
        if views[action] or hunger > HUNGER * cells:
            return score, False, moves
        head = snake[0] + MOVES_Y[direction] * size + MOVES_X[direction]
        for i in range(length, 0, -1):
            snake[i] = snake[i - 1]
        snake[0] = head
        if head == food:
            length += 1
            score += 1
            hunger = 0
            food = place_food(snake, length, taken, np.random.random())
            if food < 0:
                return score, True, moves


# Where each input of Game.observe goes when right and left are swapped.
MIRROR = np.array([0, 2, 1, 3, 5, 4, 6, 8, 7, 9, 11, 10, 12, 15, 14, 13, 16, 17])


def genes(options):
    """How many numbers evolution tunes. With a short sight, the network has a hidden layer, and every weight is free."""
    return None if options.get("vision") else len(MIRROR) + 1


def shape(numbers):
    """The weights of a network without a hidden layer: turning left is the mirror image of turning right.

    There is one number for each input, then how much it likes to turn. Going straight on always scores 0.
    """
    if len(numbers) != len(MIRROR) + 1:
        return numbers
    right, turn = numbers[:-1], numbers[-1]
    return np.concatenate([np.column_stack([np.zeros(len(right)), right, right[MIRROR]]).ravel(), [0, turn, turn]])


def layers_of(neurons):
    return np.array([*(int(size) for size in neurons.split("x") if size != "0"), len(TURNS)])


def rate(genomes, neurons, options, games, past):
    """The average grade of each copy: the share of the board filled, then a big bonus for filling it all.

    Winning is worth more than all the apples together, and a little more when it is fast.
    """
    layers, vision = layers_of(neurons), options.get("vision", 0)
    boards = EVOLUTION["short_sight_boards" if vision else "boards"]

    def grade(weights):
        total = 0
        for i, seed in enumerate(games):
            size = boards[i % len(boards)]
            score, finished, moves = play(weights, layers, size, vision, seed)
            total += score / (size * size - 3) + finished * (1.5 - 0.5 * moves / size**4)
        return total / len(games)

    return [grade(weights) for weights in genomes]


def measure(weights, neurons, options, seeds):
    """On the usual board: the % of boards filled, and the average score."""
    played = [play(weights, layers_of(neurons), SIZE, options.get("vision", 0), seed) for seed in seeds]
    return {
        "full": 100 * sum(finished for _, finished, _ in played) / len(played),
        "score": sum(score for score, _, _ in played) / len(played),
    }
