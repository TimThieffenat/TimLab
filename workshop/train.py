"""Trains an AI on any game of games/ (DQN) and saves a snapshot of its network at each checkpoint.

    python train.py pong
    python train.py snake --neurons 32x32 size=8 vision=3   one network, with options of the game
    python train.py snake --all                             every network the website offers, several at once

The game file brings its rules, what the AI sees, and what suits its training: CHECKPOINTS, TRAINING and NETWORKS.
Snapshots go to models/, the loss and the scores along the way to history/.
In a two-player game, one network plays both sides and learns from both.
"""

import argparse
import copy
import functools
import json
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
DEFAULTS = {
    "neurons": "32",
    "gamma": 0.99,  # weight of the future
    "rate": 0.0005,  # learning rate, falling to almost nothing at the last game
    "exploration": 100,  # games before it almost stops playing at random
    "chance": 0.02,  # share of random moves left after that
    "memory": 50_000,  # moves remembered
    "hold": 1,  # steps each decision lasts
    "every": 1,  # decisions between two lessons
}


def train(name, neurons=None, options=None):
    """options are passed to the game, for example {"vision": 3}. A network with options gets its own folder."""
    module = load_game(name)
    options = options or {}
    Game = functools.partial(module.Game, **options)
    use = DEFAULTS | getattr(module, "TRAINING", {})
    neurons = neurons or use["neurons"]
    random.seed(0)
    np.random.seed(0)
    folder = ROOT / "models" / name
    if options:
        folder /= "-".join(map(str, [*options.values(), neurons]))
    folder.mkdir(parents=True, exist_ok=True)

    model = new_model(Game(random.Random(0).random), neurons)
    # A slow copy of the network, less erratic: it sets the goals, and it is the one saved.
    steady = copy.deepcopy(model)
    optimizer = Adam(model.parameters(), lr=use["rate"])
    memory = []
    saved = {}
    history = []  # one line for every 1% of the training
    losses, scores, lengths = [], [], []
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
        before = decisions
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
            loss = mse_loss(Tensor(wanted), predicted)
            loss.backward()
            losses.append(float(loss.numpy()))
            optimizer.step()
            for slow, fast in zip(steady.parameters(), model.parameters()):
                slow.data = slow.data + 0.005 * (fast.data - slow.data)
        lengths.append(decisions - before)
        if not duel:
            scores.append(game.score)
        if games % max(1, last // 100) == 0:
            history.append({
                "games": games,
                "loss": round(sum(losses) / len(losses), 6) if losses else None,
                "score": round(sum(scores) / len(scores), 2) if scores else None,  # none in a duel
                "decisions": round(sum(lengths) / len(lengths), 1),
            })  # fmt: skip
            losses, scores, lengths = [], [], []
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
    curves = ROOT / "history" / folder.relative_to(ROOT / "models").with_suffix(".json")
    curves.parent.mkdir(parents=True, exist_ok=True)
    curves.write_text(json.dumps(history), encoding="utf-8")
    print(f"Done in {time.time() - start:.0f} s, {decisions} decisions. Checkpoints in {folder}", flush=True)


def option(text):
    """Turns "vision=3" into ("vision", 3)."""
    key, value = text.split("=")
    return key, int(value)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("game")
    parser.add_argument("options", nargs="*", type=option, metavar="option=number", help="for example vision=3")
    parser.add_argument("--neurons", help="size of each hidden layer, for example 32x32")
    parser.add_argument("--all", action="store_true", help="train everything listed in NETWORKS")
    chosen = parser.parse_args()
    if not chosen.all:
        return train(chosen.game, chosen.neurons, dict(chosen.options))

    jobs = [(chosen.game, neurons, options) for neurons, options in getattr(load_game(chosen.game), "NETWORKS", [])]
    if not jobs:
        parser.error(f"games/{chosen.game}.py has no NETWORKS")
    with multiprocessing.Pool(max(1, (os.cpu_count() or 2) - 1)) as pool:
        pool.starmap(train, jobs, chunksize=1)


if __name__ == "__main__":
    main()
