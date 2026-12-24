"""Writes one stage of the AI of Highway for the website: the eye, the driver, and how far they go together,
on average. The name is the generation of the driver.

    python3 publish_highway.py <generation> <eye.json> <driver.npz>
"""

import json
import sys

import numpy as np

from brain import ROOT, load_model
from highway_together import together
from train_highway import whole


def write(generation, eye, genome):
    km, seconds, _ = together(load_model(eye), genome)
    layers = json.load(open(eye))["layers"]
    for layer in layers:
        for key in ("weight", "bias"):
            if key in layer:
                layer[key] = np.round(layer[key], 4).tolist()
    gates, outs = whole(genome)
    model = {"eye": {"layers": layers}, "gates": np.round(gates[0].transpose(0, 2, 1), 4).tolist(), "out": np.round(outs[0], 4).tolist()}
    path = ROOT.parent / "site" / "src" / "data" / "highway" / f"{generation:04}.json"
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps({"generation": generation, "km": round(float(km.mean()), 2), "seconds": round(float(seconds.mean()), 1), "model": model}, separators=(",", ":")), "utf-8")
    print(path, path.stat().st_size // 1024, "KB,", round(float(km.mean()), 2), "km")


if __name__ == "__main__":
    write(int(sys.argv[1]), sys.argv[2], np.load(sys.argv[3])["genome"])
