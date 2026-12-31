"""Plays the start of each course of Bullseye with the two networks of the website, and writes what happens for
site/tests/bullseye.test.js: the page must play, see and shoot the same way.

    python3 test_bullseye.py
"""

import json
import tempfile

import numpy as np

from brain import ROOT, Tensor, load_model
from bullseye_together import look, move
from games.bullseye import BEGUN, DONE, FALLS, PITCH, S, STEPS, X, Y, YAW, Z, begin, known_courses
from games.bullseye_camera import COLUMNS, ROWS
from games.bullseye_senses import SEEN
from train_bullseye_eye import pack

SITE = ROOT.parent / "site"
DECISIONS, KEPT = 50, [X, Y, Z, YAW, PITCH, S, STEPS, FALLS, DONE]  # later, the page, less precise, may see one dot otherwise


def run(name):
    runner = json.loads((SITE / "src" / "data" / "bullseye" / f"{name}.json").read_text("utf-8"))
    eye = json.loads((SITE / "src" / "data" / "bullseye" / "eye.json").read_text("utf-8"))
    with tempfile.TemporaryDirectory() as folder:
        json.dump({"format": "neurotrain-model-v1", "model_type": "NeuralNetwork", "model_class": "NeuralNetwork", **eye}, open(f"{folder}/eye.json", "w"))
        eye = load_model(f"{folder}/eye.json")
    gates, out = np.ascontiguousarray(np.array(runner["gates"]).transpose(0, 2, 1)), np.array(runner["out"])
    known = known_courses()
    many, seed = len(known), 4
    courses = *pack(list(known.values())), np.zeros((1, 1, 1, 1))
    players, marks = np.zeros((many, 18)), np.zeros((many, courses[2].shape[1], 5))
    for n, course in enumerate(known.values()):
        players[n], colors = begin(course, seed)
        marks[n, : len(colors)] = colors
    players[:, BEGUN] = 1
    memories, pictures, rows = np.zeros((many, gates.shape[2])), np.zeros((many, 4, ROWS, COLUMNS)), []
    for step in range(DECISIONS):
        look(players, marks, courses, np.arange(many), pictures)
        told = eye.forward(Tensor(pictures)).numpy()
        move(gates, out, players, marks, courses, np.arange(many), memories, told, np.zeros((many, SEEN)))
        if step % 10 == 9:
            rows.append(players[:, KEPT].round(6).tolist())
    return {"stage": name, "seed": seed, "courses": {course: [row[n] for row in rows] for n, course in enumerate(known)}}


if __name__ == "__main__":
    last = sorted((SITE / "src" / "data" / "bullseye").glob("[0-9]*.json"))[-1].stem
    (SITE / "tests" / "bullseye-ai.json").write_text(json.dumps(run(last)), "utf-8")
    print("written")
