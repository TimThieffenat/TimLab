"""Trains an AI on any game of games/ and saves a snapshot of its network at each checkpoint.

    python train.py pong
    python train.py snake --neurons 32x32 vision=3   one network, with options of the game
    python train.py snake --all                      every network the website offers, several at once
    python train.py snake --tries 5                  five trainings that only differ by their random numbers

Each network is trained several times, and the best one is kept. They are compared on games no training has seen.

The game file brings its rules, what the AI sees, and what suits its training: CHECKPOINTS, TRAINING and NETWORKS.
Snapshots go to models/, the loss and the scores along the way to history/.
In a two-player game, one network plays both sides and learns from both.

The AIs learn by deep Q-learning (DQN), below, or by evolution, in evolve.py, if the game file has an EVOLUTION.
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
    quality,
    save_checkpoint,
    step_all,
    win_rates,
)

from evolve import evolve
from evolve import quality as evolved_quality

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


def train(name, neurons, options, seed):
    """Trains a network once. Returns its checkpoints, as {games: (weights, marks)}, and the history of its training."""
    module = load_game(name)
    if hasattr(module, "EVOLUTION"):
        return evolve(name, neurons, options, seed)
    Game = functools.partial(module.Game, **options)
    use = DEFAULTS | getattr(module, "TRAINING", {})
    label = "-".join(map(str, [name, *options.values(), neurons, f"try {seed + 1}"]))
    random.seed(seed)
    np.random.seed(seed)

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
        print(f"{label}: {games:5d} games" + ("" if duel else f", average score {score:.1f}"), flush=True)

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

    print(f"{label}: done in {time.time() - start:.0f} s, {decisions} decisions", flush=True)
    # A network does not travel between processes, but its weights do.
    weights = {
        games: ([part.data for part in model.parameters()], {"score": score}) for games, (model, score) in saved.items()
    }
    return weights, history


def keep_best(name, neurons, options, tries):
    """Compares the trainings of a network and writes the best one."""
    module = load_game(name)
    Game = functools.partial(module.Game, **options)

    def rebuild(weights):
        model = new_model(Game(random.Random(0).random), neurons)
        for part, values in zip(model.parameters(), weights):
            part.data = values
        return model

    lasts = [saved[max(saved)][0] for saved, _ in tries]
    duel = is_duel(module.Game)
    if hasattr(module, "EVOLUTION"):
        grades = [evolved_quality(name, last, neurons, options) for last in lasts]
    elif duel:
        grades = win_rates(Game, [rebuild(last) for last in lasts]) if len(lasts) > 1 else [0]
    else:
        grades = [quality(Game, rebuild(last)) for last in lasts]
    best = grades.index(max(grades))
    saved, history = tries[best]
    saved = {games: (rebuild(weights), marks) for games, (weights, marks) in saved.items()}
    if duel:
        rates = win_rates(Game, [model for model, _ in saved.values()])
        saved = {games: (model, {"score": rate}) for (games, (model, _)), rate in zip(saved.items(), rates)}

    folder = ROOT / "models" / name
    if options:
        folder /= "-".join(map(str, [*options.values(), neurons]))
    folder.mkdir(parents=True, exist_ok=True)
    # Previous checkpoints are only replaced once training has finished.
    for old in folder.glob("*.json"):
        old.unlink()
    for games, (model, marks) in saved.items():
        save_checkpoint(folder / f"{games:05d}.json", model, games=games, **marks)
    curves = ROOT / "history" / folder.relative_to(ROOT / "models").with_suffix(".json")
    curves.parent.mkdir(parents=True, exist_ok=True)
    curves.write_text(json.dumps(history), encoding="utf-8")
    print(f"Kept try {best + 1} of {grades}. Checkpoints in {folder}", flush=True)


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
    parser.add_argument("--tries", type=int, default=3, help="trainings of each network, to keep the best (3)")
    chosen = parser.parse_args()
    module = load_game(chosen.game)
    usual = (DEFAULTS | getattr(module, "TRAINING", {}))["neurons"]
    networks = getattr(module, "NETWORKS", []) if chosen.all else [(chosen.neurons or usual, dict(chosen.options))]
    if not networks:
        parser.error(f"games/{chosen.game}.py has no NETWORKS")
    if chosen.tries < 1:
        parser.error("--tries must be 1 or more")

    with multiprocessing.Pool(max(1, (os.cpu_count() or 2) - 1)) as pool:
        running = [
            [pool.apply_async(train, (chosen.game, neurons, options, seed)) for seed in range(chosen.tries)]
            for neurons, options in networks
        ]
        for (neurons, options), tries in zip(networks, running):
            keep_best(chosen.game, neurons, options, [one.get() for one in tries])


if __name__ == "__main__":
    main()
