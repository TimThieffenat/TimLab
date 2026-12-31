"""The two networks of Highway, one behind the other as in the page: the CNN looks at the picture, the GRU drives with what
the CNN tells. Gives the real score, and keeps the mistakes of the CNN: train_highway.py replays them, so that the GRU
learns to live with them.

    python3 highway_together.py <eye.json> <driver.npz> [mistakes.npy]
"""

import sys

import numpy as np
from numba import njit, prange

from brain import Tensor, load_model
from games.highway import ACTIONS, HOLD, KM_PER_TILE, SEEN, VEHICLES, advance, begin, beside, feel, truth
from games.highway_camera import COLUMNS, ROWS, picture, sheets
from train_highway import think, whole
from train_highway_eye import lanes

RUNS, LIMIT = 64, 2400


def load(path):
    """The weights of a driver: from train_highway_ppo.py, or from the older train_highway.py."""
    file = np.load(path)
    return (file["gates"][None].astype(float), file["out"][None].astype(float)) if "gates" in file else whole(file["genome"])


@njit(parallel=True)
def look(cars, traffics, roads, pictures):
    for n in prange(len(cars)):
        if not roads[n, 3]:
            picture(cars[n], traffics[n], pictures[n, 0], np.zeros((ROWS, COLUMNS), np.int64))
            pictures[n, 0] = (pictures[n, 0] - 0.45) * 4
            sheets(cars[n], pictures[n, 1:])


@njit(parallel=True)
def drive(gates, out, cars, traffics, roads, memories, told, mistakes, hold):
    for n in prange(len(cars)):
        if roads[n, 3]:
            continue
        seen, true, action = np.zeros(SEEN), np.zeros(SEEN), np.zeros(ACTIONS)
        lanes(told[n], seen)
        truth(cars[n], traffics[n], true)
        mistakes[n] = seen[:8] - true[:8]
        feel(cars[n], seen)
        beside(cars[n], traffics[n], seen)
        think(gates, out, seen, memories[n], action)
        for _ in range(hold):
            if not roads[n, 3]:
                advance(cars[n], traffics[n], roads[n], action)


def together(eye, driver, seed=7000, limit=LIMIT, hold=HOLD):
    """The km of each run, the seconds, and the mistakes of the CNN one run after the other."""
    gates, outs = driver
    cars, traffics, roads = np.zeros((RUNS, 8)), np.zeros((RUNS, VEHICLES, 8)), np.zeros((RUNS, 4))
    for n in range(RUNS):
        begin(cars[n], traffics[n], roads[n], seed + n, 0.0)
    memories, pictures = np.zeros((RUNS, gates.shape[3])), np.zeros((RUNS, 3, ROWS, COLUMNS))
    kept, steps = [], np.zeros(RUNS)
    for _ in range(limit // hold):
        going = roads[:, 3] == 0
        if not going.any():
            break
        look(cars, traffics, roads, pictures)
        told = np.zeros((RUNS, 4, ROWS // 4, COLUMNS // 4))
        told[going] = eye.forward(Tensor(pictures[going])).numpy()
        mistakes = np.zeros((RUNS, 8))
        drive(gates[0], outs[0], cars, traffics, roads, memories, told, mistakes, hold)
        kept.append(np.where(going[:, None], mistakes, np.nan))
        steps += going * hold
    kept = np.array(kept).transpose(1, 0, 2).reshape(-1, 8)
    return cars[:, 2] * KM_PER_TILE, steps / 20, kept[~np.isnan(kept[:, 0])]


if __name__ == "__main__":
    km, seconds, mistakes = together(load_model(sys.argv[1]), load(sys.argv[2]))
    print(f"km {km.mean():.2f} median {np.median(km):.2f} seconds {seconds.mean():.1f} km/h {km.sum() / seconds.sum() * 3600:.0f} | mistakes {np.abs(mistakes[:, :4]).mean():.3f}, {len(mistakes)} moments")
    if len(sys.argv) > 3:
        np.save(sys.argv[3], np.repeat(mistakes, HOLD, 0))  # one per step
