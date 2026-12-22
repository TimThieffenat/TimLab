"""The neural network: creating it, picking a move, saving it. NeuroTrain does the math."""

import importlib
import json
import os
import random
import sys
import tempfile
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
from Export.model_io import load_model, save_model  # noqa: E402


def load_game(name):
    """Returns the games/<name>.py module."""
    if not (ROOT / "games" / f"{name}.py").is_file():
        known = ", ".join(sorted(p.stem for p in (ROOT / "games").glob("*.py")))
        sys.exit(f"Unknown game: {name}. Available games: {known}")
    return importlib.import_module(f"games.{name}")


def new_model(game):
    return NeuralNetwork([Linear(len(game.observe()), 64)]).add(relu).add(Linear(64, game.actions))


def best_action(model, observation):
    return int(np.argmax(model(Tensor([observation])).numpy()[0]))


def average_score(Game, model, games=100):
    """Average score with no random moves, always on the same games."""
    total = 0
    for seed in range(games):
        game = Game(random.Random(seed).random)
        while not game.done:
            game.step(best_action(model, game.observe()))
        total += game.score
    return total / games


def checkpoints(name):
    """Checkpoint files of a game, first to last."""
    files = sorted((ROOT / "models" / name).glob("*.json"))
    if not files:
        sys.exit(f"No trained AI for {name}. Run this first: python train.py {name}")
    return files


def save_checkpoint(path, model, games, score):
    with tempfile.TemporaryDirectory() as folder:
        payload = json.loads(save_model(model, Path(folder) / "model.json").read_text("utf-8"))
    for layer in payload["layers"]:
        for key in ("weight", "bias"):
            if key in layer:
                layer[key] = np.round(layer[key], 4).tolist()
    path.write_text(json.dumps({"games": games, "score": score, "model": payload}), encoding="utf-8")


def load_checkpoint(path):
    with tempfile.TemporaryDirectory() as folder:
        model = Path(folder) / "model.json"
        model.write_text(json.dumps(json.loads(path.read_text("utf-8"))["model"]), encoding="utf-8")
        return load_model(model)
