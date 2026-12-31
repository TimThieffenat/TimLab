"""Plays games of Highway and writes them for site/tests/highway.test.js: the page must play, see and drive the same way.

    python3 test_highway.py
"""

import json
import tempfile

import numpy as np

from brain import ROOT, Tensor, load_model
from games.highway import SEEN, VEHICLES, advance, begin, beside, feel
from games.highway_camera import COLUMNS, ROWS, picture
from highway_together import drive, look
from train_highway_eye import lanes

SITE = ROOT.parent / "site"
FIRST, STEPS = 800.0, 15  # further on, a last digit can move the edge of a car by one dot, and the two drives part


def games():
    """Random moves, on eight roads."""
    for seed in range(1, 9):
        rng = np.random.default_rng(seed)
        car, traffic, road, seen, gray = np.zeros(8), np.zeros((VEHICLES, 8)), np.zeros(4), np.zeros(SEEN), np.zeros((ROWS, COLUMNS))
        first, moves = 400.0 * (seed - 1), []
        begin(car, traffic, road, seed * 7919, first)
        while len(moves) < 400 and (road[3] == 0 or len(moves) < 150):
            moves.append([round(float(v), 2) for v in rng.uniform([-1, -0.4, -3, -1, -1, -0.7, -3], [1, 1.5, 1, 1, 1, 0.7, 1])] if len(moves) % 10 == 0 else moves[-1])
            advance(car, traffic, road, np.array(moves[-1], float))
        picture(car, traffic, gray, np.zeros((ROWS, COLUMNS), np.int64))
        feel(car, seen)
        beside(car, traffic, seen)
        yield {
            "seen": seen[8:].tolist(), "picture": [round(float(v), 9) for v in gray.ravel()[::7]], "seed": seed * 7919, "first": first, "changes": moves[::10],
            "steps": len(moves), "car": car.tolist(), "traffic": [row.tolist() for row in traffic if row[7]], "passed": int(road[2]), "crashed": bool(road[3]),
        }


def networks(name):
    """What the networks of the page see and do at the start of a game."""
    folder = SITE / "src" / "data" / "highway"
    model = json.loads((folder / f"{name}.json").read_text("utf-8"))["model"]
    layers = json.loads((folder / "eye.json").read_text("utf-8"))
    with tempfile.TemporaryDirectory() as folder:
        path = f"{folder}/eye.json"
        json.dump({"format": "neurotrain-model-v1", "model_type": "NeuralNetwork", "model_class": "NeuralNetwork", **layers}, open(path, "w"))
        eye = load_model(path)
    gates, out = np.ascontiguousarray(np.array(model["gates"]).transpose(0, 2, 1)), np.array(model["out"])
    cars, traffics, roads = np.zeros((1, 8)), np.zeros((1, VEHICLES, 8)), np.zeros((1, 4))
    memories, pictures, reads = np.zeros((1, len(gates[0, 0]))), np.zeros((1, 3, ROWS, COLUMNS)), []
    begin(cars[0], traffics[0], roads[0], 12345, FIRST)
    hold = model["hold"]
    for _ in range(STEPS // hold):
        look(cars, traffics, roads, pictures)
        told, seen = eye.forward(Tensor(pictures)).numpy(), np.zeros(SEEN)
        lanes(told[0], seen)
        reads.append(seen[:8].round(6).tolist())
        drive(gates, out, cars, traffics, roads, memories, told, np.zeros((1, 8)), hold)
    return {"seed": 12345, "first": FIRST, "reads": reads, "car": cars[0].round(8).tolist(), "crashed": bool(roads[0, 3])}


if __name__ == "__main__":
    last = sorted((SITE / "src" / "data" / "highway").glob("[0-9]" * 5 + ".json"))[-1].stem
    (SITE / "tests" / "highway-games.json").write_text(json.dumps(list(games())), "utf-8")
    (SITE / "tests" / "highway-ai.json").write_text(json.dumps({"stage": last, **networks(last)}), "utf-8")
    print("written")
