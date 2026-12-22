"""Trains an AI on a game (DQN) and saves a snapshot of its network at each checkpoint.

    python train.py snake
    python train.py pong
    python train.py snake --board 8 --vision 3 --neurons 32x32   one network of the Snake page
    python train.py snake --all                                  all of them, several at once: about an hour

In a two-player game, one network plays both sides and learns from both.
"""

import argparse
import copy
import functools
import itertools
import multiprocessing
import os
import random
import time

import numpy as np

from brain import (
    ROOT,
    Tensor,
    average_score,
    best_action,
    is_duel,
    load_game,
    new_model,
    observe_all,
    save_checkpoint,
    step_all,
    win_rates,
)

from Core.loss import mse_loss  # from NeuroTrain, which brain makes importable
from Core.optimizer import Adam

BATCH = 128
SETTINGS = {
    "neurons": "32",
    "gamma": 0.99,  # weight of the future: 0.9 only gets Snake to 40 apples
    "rate": 0.0005,  # learning rate, falling to almost nothing at the last game
    "exploration": 80,  # games before it almost stops playing at random
    "chance": 0.002,  # share of random moves left after that
    "memory": 50_000,  # moves remembered
    "hold": 1,  # steps each decision lasts
    "every": 2,  # decisions between two lessons
}
GAME_SETTINGS = {
    # One step of Pong changes so little that the network cannot tell a good move from a bad one, hence hold.
    "pong": {
        "neurons": "12", "gamma": 0.97, "rate": 0.001, "exploration": 150, "chance": 0.02,
        "memory": 500_000, "hold": 4, "every": 1,
    },
}  # fmt: skip
# Networks of the Snake page. Sight 10 covers a board of 8 entirely, like 0.
BOARDS, VISIONS, NEURONS = (12, 8), (1, 2, 3, 5, 10, 0), ("8", "16", "32", "64", "16x16", "32x32")


def train(name, neurons=None, folder=None, **options):
    """options are passed to the game, for example vision=3."""
    module = load_game(name)
    Game = functools.partial(module.Game, **options)
    use = SETTINGS | GAME_SETTINGS.get(name, {})
    random.seed(0)
    np.random.seed(0)
    folder = folder or ROOT / "models" / name
    folder.mkdir(parents=True, exist_ok=True)

    model = new_model(Game(random.Random(0).random), neurons or use["neurons"])
    # A slow copy of the network, less erratic: it sets the goals, and it is the one saved.
    steady = copy.deepcopy(model)
    optimizer = Adam(model.parameters(), lr=use["rate"])
    memory = []
    saved = {}
    duel = is_duel(module.Game)
    last = max(module.CHECKPOINTS)
    decisions = 0
    start = time.time()

    def checkpoint(games):
        # A duel has no score of its own: checkpoints are compared with each other at the end.
        score = None if duel else average_score(Game, steady)
        saved[games] = (copy.deepcopy(steady), score)
        print(f"{folder.name}: {games:5d} games" + ("" if duel else f", average score {score:.1f}"), flush=True)

    checkpoint(0)
    for games in range(1, last + 1):
        explore = max(use["chance"], 1 - games / use["exploration"])
        optimizer.lr = use["rate"] * max(0.02, 1 - games / last)
        game = Game(random.random)
        players = [model, model] if duel else [model]
        if duel and random.random() < 0.5:  # half of the duels are against an earlier checkpoint
            players[random.randrange(2)] = random.choice(list(saved.values()))[0]
        states = observe_all(game)
        while not game.done:
            actions = [
                random.randrange(game.actions) if random.random() < explore else best_action(player, state)
                for player, state in zip(players, states)
            ]
            for _ in range(use["hold"]):
                rewards = step_all(game, actions)
                if game.done or any(rewards):
                    break
            next_states = observe_all(game)
            over = game.done or duel and any(rewards)  # in a duel, each point stands alone
            for turn in zip(states, actions, rewards, next_states):
                if len(memory) < use["memory"]:
                    memory.append((*turn, over))
                else:
                    memory[random.randrange(len(memory))] = (*turn, over)
            states = next_states
            decisions += 1
            if len(memory) < 1000 or decisions % use["every"]:
                continue

            seen, played, earned, nexts, overs = map(np.array, zip(*random.sample(memory, BATCH)))
            goal = earned + use["gamma"] * steady(Tensor(nexts)).numpy().max(axis=1) * ~overs
            predicted = model(Tensor(seen))
            wanted = predicted.numpy().copy()
            wanted[np.arange(BATCH), played] = goal
            optimizer.zero_grad()
            mse_loss(Tensor(wanted), predicted).backward()
            optimizer.step()
            for slow, fast in zip(steady.parameters(), model.parameters()):
                slow.data = slow.data + 0.005 * (fast.data - slow.data)
        if games in module.CHECKPOINTS:
            checkpoint(games)

    if duel:
        rates = win_rates(Game, [snapshot for snapshot, _ in saved.values()])
        for games, rate in zip(list(saved), rates):
            saved[games] = (saved[games][0], rate)
            print(f"{games:5d} games: wins {rate:.0f}% against the other checkpoints")

    # Previous checkpoints are only replaced once training has finished.
    for old in folder.glob("*.json"):
        old.unlink()
    for games, (snapshot, score) in saved.items():
        save_checkpoint(folder / f"{games:05d}.json", snapshot, games, score)
    print(f"Done in {time.time() - start:.0f} s, {decisions} decisions. Checkpoints in {folder}", flush=True)


def train_snake(board, vision, neurons):
    folder = ROOT / "models" / "snake" / f"{board}-{vision}-{neurons}"
    train("snake", neurons, folder, size=board, vision=vision)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("game")
    parser.add_argument("--neurons")
    parser.add_argument("--board", type=int, help="Snake only")
    parser.add_argument("--vision", type=int, help="Snake only, 0 for the whole board")
    parser.add_argument("--all", action="store_true", help="Snake only")
    options = parser.parse_args()
    variant = options.all or options.board is not None or options.vision is not None
    if variant and options.game != "snake":
        parser.error("--board, --vision and --all are for snake")

    if options.all:
        jobs = [(b, v, n) for b, v, n in itertools.product(BOARDS, VISIONS, NEURONS) if v < b]
        with multiprocessing.Pool(max(1, (os.cpu_count() or 2) - 1)) as pool:
            pool.starmap(train_snake, jobs, chunksize=1)
    elif variant:
        train_snake(options.board or 12, options.vision or 0, options.neurons or SETTINGS["neurons"])
    else:
        train(options.game, options.neurons)


if __name__ == "__main__":
    main()
