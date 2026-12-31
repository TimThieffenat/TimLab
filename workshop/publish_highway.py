"""Writes the AI of Highway for the website: the eye, then each stage of the driver, with how far the two go together, on
average over 384 runs. A stage is named after its training, in hours of driving.

    python3 publish_highway.py <eye.json> <hours> <driver.npz> [<hours> <driver.npz> ...]
"""

import json
import sys

import numpy as np

from brain import ROOT, load_model
from games.highway import HOLD
from highway_together import load, together

FOLDER = ROOT.parent / "site" / "src" / "data" / "highway"


def write(name, data):
    (FOLDER / f"{name}.json").write_text(json.dumps(data, separators=(",", ":")), "utf-8")


def measure(eye, driver):
    """The mean km, seconds and km/h of 384 runs."""
    km, seconds, _ = (np.concatenate(runs) for runs in zip(*(together(eye, driver, seed) for seed in (7000, 8000, 9000, 21000, 22000, 23000))))
    return round(float(km.mean()), 2), round(float(seconds.mean()), 1), round(float(km.sum() / seconds.sum() * 3600))


if __name__ == "__main__":
    path, *stages = sys.argv[1:]
    layers = json.load(open(path))["layers"]
    for layer in layers:
        for key in ("weight", "bias"):
            if key in layer:
                layer[key] = np.round(layer[key], 4).tolist()
    write("eye", {"layers": layers})
    for hours, file in zip(stages[::2], stages[1::2]):
        driver = load(file)
        km, seconds, _ = measure(load_model(path), driver)
        write(f"{int(hours):05}", {"hours": int(hours), "km": km, "seconds": seconds, "model": {
            "gates": np.round(driver[0][0].transpose(0, 2, 1), 4).tolist(), "out": np.round(driver[1][0], 4).tolist(), "hold": HOLD}})
        print(hours, "hours:", km, "km", seconds, "seconds", flush=True)
