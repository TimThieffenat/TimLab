"""The neural network: creating it, picking a move, saving it. NeuroTrain does the math."""

import importlib
import itertools
import json
import os
import random
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
NEUROTRAIN = Path(os.environ.get("NEUROTRAIN_PATH", "D:/NeuroT/NeuroTrain"))
if not (NEUROTRAIN / "Core").is_dir():
    sys.exit(f"NeuroTrain not found in {NEUROTRAIN}. Set NEUROTRAIN_PATH to its folder.")
sys.path.insert(0, str(NEUROTRAIN))

from Core.activation import relu  # noqa: E402
from Core.layer import Linear  # noqa: E402
from Core.model import NeuralNetwork  # noqa: E402
from Core.tensor import Tensor  # noqa: E402
from Export.model_io import load_model, model_from_dict, model_to_dict, save_model  # noqa: E402


def load_game(name):
    """Returns the games/<name>.py module."""
    if not (ROOT / "games" / f"{name}.py").is_file():
        known = ", ".join(sorted(p.stem for p in (ROOT / "games").glob("*.py")))
        sys.exit(f"Unknown game: {name}. Available games: {known}")
    if (ROOT / f"train_{name}.py").is_file():
        sys.exit(f"{name} is trained and published another way: see train_{name}.py")
    return importlib.import_module(f"games.{name}")


def is_duel(game):
    """True for a two-player game, where observe, step and score work per player."""
    return getattr(game, "players", 1) == 2


def observe_all(game):
    """What each player sees, as a list."""
    return [game.observe(player) for player in range(2)] if is_duel(game) else [game.observe()]


def step_all(game, actions):
    """Plays one move per player and returns their rewards, as a list."""
    return game.step(actions) if is_duel(game) else [game.step(actions[0])]


def new_model(game, neurons):
    """neurons: size of each hidden layer, for example "32" or "32x32", or "0" for none."""
    sizes = [len(observe_all(game)[0]), *(int(size) for size in neurons.split("x") if size != "0")]
    model = NeuralNetwork()
    for before, after in zip(sizes, sizes[1:]):
        model.add(Linear(before, after)).add(relu)
    return model.add(Linear(sizes[-1], getattr(game, "outputs", game.actions)))


def best_action(model, observation, game=None):
    """The action with the highest answer, unless the game reads the answers in its own way, with choose()."""
    answers = model(Tensor([observation])).numpy()[0]
    return game.choose(answers) if hasattr(game, "choose") else int(np.argmax(answers))


def average_score(Game, model, games=40):
    """Average score with no random moves, always on the same games."""
    total = 0
    for seed in range(games):
        game = Game(random.Random(seed).random)
        while not game.done:
            game.step(best_action(model, game.observe()))
        total += game.score
    return total / games


def quality(Game, model, games=100):
    """How good a model is, to compare trainings: games finished, then average score, then speed. Games no training uses."""
    finished = score = steps = 0
    for seed in range(1000, 1000 + games):
        game = Game(random.Random(seed).random)
        while not game.done:
            game.step(best_action(model, game.observe()))
            steps += 1
        finished += game.finished
        score += game.score
    return finished, score / games, -steps


def win_rates(Game, models, games=10):
    """Plays every model against every other, on both sides. Returns the % of wins of each, a draw being half a win."""
    wins = [0] * len(models)
    for a, b in itertools.permutations(range(len(models)), 2):
        for seed in range(games):
            game = Game(random.Random(seed).random)
            while not game.done:
                views = observe_all(game)
                game.step([best_action(models[a], views[0]), best_action(models[b], views[1])])
            left, right = game.score
            result = (left > right) + (left == right) / 2
            wins[a] += result
            wins[b] += 1 - result
    return [round(100 * won / (2 * games * (len(models) - 1)), 1) for won in wins]


def checkpoints(name):
    """Checkpoint files of a game, first to last."""
    files = sorted((ROOT / "models" / name).glob("*.json"))
    if not files:
        sys.exit(f"No trained AI for {name}. Run this first: python train.py {name}")
    return files


def rounded(model):
    """The model as the website reads it, with 4 decimals."""
    payload = model_to_dict(model)
    for layer in payload["layers"]:
        for part in [layer, *(value for value in layer.values() if isinstance(value, dict))]:  # a GRU is made of six layers
            for key in ("weight", "bias"):
                if part.get(key) is not None:
                    part[key] = np.round(np.array(part[key], dtype=float), 4).tolist()
    return payload


def save_checkpoint(path, model, **marks):
    """marks: what the website shows with it, at least games and score."""
    path.write_text(json.dumps({**marks, "model": rounded(model)}), encoding="utf-8")


def load_checkpoint(path):
    return model_from_dict(json.loads(path.read_text("utf-8"))["model"])
