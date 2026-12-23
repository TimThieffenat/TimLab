"""Teaches the way out of nine mazes, with the Q-learning of NeuroTrain, and sends every move to the website.

    python train_maze.py        8 trainings for each maze, several at once: the best one is kept

There is no network here: a table holds one number per square and per direction. The website does not get the tables, but
every move of the training. Playing them again with the same rule gives the same table at any moment, to the last digit.
In site/src/data/: mazes/<size>-<n>.json for each maze, history/maze/<size>.json for the curves. In site/tests/: tables
that the website must find again.
"""

import json
import multiprocessing
import os
import random
import time

import numpy as np

from brain import ROOT
from games.maze import draw_maze

from Reinforcement.q_learning import QLearning  # from NeuroTrain, which brain makes importable

SITE = ROOT.parent / "site"
SIZES = [8, 12, 16]
MAZES = 3  # for each size
TRIES = 8  # trainings for each maze
GAMES = 200
LEARNING_RATE = 0.5
DISCOUNT = 0.98
EXPLORATION = 0.05  # share of random moves in the first game, none from CALM on
CALM = 160
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"  # each one holds three moves


def choose_mazes(size):
    """The first mazes that are neither too easy nor endless."""
    seed, found = 0, []
    while len(found) < MAZES:
        maze = draw_maze(size, random.Random(f"{size} {seed}"))
        if 2.5 * size <= maze.distances()[maze.start] <= 4.5 * size:
            found.append(maze)
        seed += 1
    return found


def train(maze, seed):
    agent = QLearning(maze.size**2, 4, LEARNING_RATE, DISCOUNT, seed)
    moves, history, tables = [], [], {}
    for game in range(1, GAMES + 1):
        exploration = EXPLORATION * max(0, 1 - (game - 1) / CALM)
        maze.reset()
        while not maze.done:
            square = maze.square
            move = agent.act(square, exploration)
            reward = maze.step(move)
            agent.learn(square, move, reward, maze.square, maze.done)
            moves.append(move)
        promising = int((agent.table.max(axis=1) > 0).sum())  # squares from where it knows a way out
        history.append({"games": game, "steps": maze.steps, "known": promising})
        if game in (1, 20, GAMES):
            tables[game] = agent.table.copy()
    return moves, history, tables


def pack(moves):
    padded = moves + [0] * (-len(moves) % 3)
    return "".join(LETTERS[a * 16 + b * 4 + c] for a, b, c in zip(*[iter(padded)] * 3))


def best_training(job):
    """The training that ends on the shortest way after the fewest steps in all."""
    size, number, maze = job
    shortest = maze.distances()[maze.start]
    results = [train(maze, seed) for seed in range(TRIES)]
    good = [result for result in results if result[1][-1]["steps"] == shortest]
    if not good:
        raise SystemExit(f"Maze {size}-{number}: no training found the shortest way")
    moves, history, tables = min(good, key=lambda result: len(result[0]))
    print(f"{size}-{number}: shortest way {shortest}, found by {len(good)} of {TRIES}, {len(moves)} moves, first game {history[0]['steps']}", flush=True)
    return {"size": size, "shortest": shortest, "open": ["".join(map(str, sorted(sides))) for sides in maze.open], "count": len(moves), "moves": pack(moves)}, history, tables


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content), encoding="utf-8")


if __name__ == "__main__":
    begun = time.time()
    jobs = [(size, number, maze) for size in SIZES for number, maze in enumerate(choose_mazes(size), 1)]
    with multiprocessing.Pool(os.cpu_count() or 1) as pool:
        results = pool.map(best_training, jobs, chunksize=1)
    data = SITE / "src" / "data"
    for (size, number, _), (training, _, _) in zip(jobs, results):
        write(data / "mazes" / f"{size}-{number}.json", training)
    for size in SIZES:
        curves = [history for (own, _, _), (_, history, _) in zip(jobs, results) if own == size]
        write(data / "history" / "maze" / f"{size}.json", [
            {"games": rows[0]["games"], "steps": round(float(np.mean([row["steps"] for row in rows])), 1),
             "known": round(100 * float(np.mean([row["known"] for row in rows])) / (size * size - 1), 1)}
            for rows in zip(*curves)
        ])  # fmt: skip
    write(SITE / "tests" / "maze-tables.json", {
        f"{size}-{number}": {str(game): table.tolist() for game, table in tables.items()}
        for (size, number, _), (_, _, tables) in zip(jobs, results) if number == 1
    })  # fmt: skip
    print(f"Done in {time.time() - begun:.0f} s")
