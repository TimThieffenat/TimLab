"""Writes the AI of Bullseye for the website: the eye, one runner for each stage of the training, and how fast they finish 100
courses they never saw, penalties included, the two networks working together.

    python3 publish_bullseye.py <eye.json> <generation>=<runner.npz> ...
"""

import json
import sys

import numpy as np

from brain import ROOT, load_model
from bullseye_together import show, together
from train_bullseye import whole
from train_bullseye_eye import pool

SITE = ROOT.parent / "site" / "src" / "data" / "bullseye"


def write(name, data):
    (SITE / name).write_text(json.dumps(data, separators=(",", ":")), "utf-8")


if __name__ == "__main__":
    SITE.mkdir(parents=True, exist_ok=True)
    layers = json.load(open(sys.argv[1]))["layers"]
    for layer in layers:
        for key in ("weight", "bias"):
            if key in layer:
                layer[key] = np.round(layer[key], 4).tolist()
    write("eye.json", {"layers": layers})
    eye, courses, stages = load_model(sys.argv[1]), pool(800_000, 100), []
    for one in sys.argv[2:]:
        generation, path = one.split("=")
        genome = np.load(path)["genome"]
        marks, _ = together(eye, genome, courses, np.arange(100), courses[5][:, 0].copy())
        show(generation, marks)
        gates, outs = whole(genome)
        write(f"{int(generation):04}.json", {"gates": np.round(gates[0].transpose(0, 2, 1), 4).tolist(), "out": np.round(outs[0], 4).tolist()})
        stages.append({"generation": int(generation), "total": round(float(marks[:, 0].mean()), 1), "finished": round(float((marks[:, 5] == 1).mean()), 2)})
    write("stages.json", stages)
