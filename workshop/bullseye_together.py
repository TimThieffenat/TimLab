"""The two networks of Bullseye, one behind the other as in the page: the CNN looks at the picture, the GRU runs with what
the CNN tells. Gives the real score.

    python3 bullseye_together.py <eye.json> <runner.npz>
"""

import sys

import numpy as np
from numba import njit, prange

from brain import load_model
from bullseye_fast import Fast
from games.bullseye import BEGUN, DONE, S, Z, begin, known_courses
from games.bullseye_camera import COLUMNS, ROWS, picture
from games.bullseye_senses import ACTIONS, SEEN, act, feel
from train_bullseye import result, truth, whole
from train_bullseye_eye import ACROSS, DOWN, pack, pool, read, ready
from train_highway import think

LIMIT = 1600


@njit(parallel=True)
def look(players, marks, courses, picks, pictures):
    boxes, _, targets, counts, _, _ = courses
    for n in prange(len(players)):
        k = picks[n]
        if not players[n, DONE]:
            picture(players[n], marks[n], boxes[k, : counts[k, 0]], targets[k, : counts[k, 2]], counts[k, 3], counts[k, 4], pictures[n], np.zeros((ROWS, COLUMNS), np.int64))
            ready(players[n], pictures[n])


@njit(parallel=True)
def move(gates, out, players, marks, courses, picks, memories, told, mistakes):
    boxes, legs, targets, counts, longs, _ = courses
    for n in prange(len(players)):
        if players[n, DONE]:
            continue
        k, seen, true, action = picks[n], np.zeros(SEEN), np.zeros(SEEN), np.zeros(ACTIONS)
        b, l, t = counts[k, 0], counts[k, 1], counts[k, 2]
        read(told[n], seen)
        feel(players[n], seen)
        truth(players[n], marks[n, :t], boxes[k, :b], targets[k, :t], true)
        mistakes[n] = seen - true
        think(gates, out, seen, memories[n], action)
        act(players[n], marks[n, :t], boxes[k, :b], legs[k, :l], targets[k, :t], longs[k], action)


def together(eye, genome, courses, picks, marks, limit=LIMIT):
    gates, outs = whole(genome)
    eye, many = Fast(eye), len(picks)
    players = np.zeros((many, 18))
    players[:, Z], players[:, S], players[:, S + 1], players[:, BEGUN] = -1, 1, 1, 1
    memories, pictures, kept = np.zeros((many, gates.shape[3])), np.zeros((many, 4, ROWS, COLUMNS)), []
    for _ in range(limit):
        going = players[:, DONE] == 0
        if not going.any():
            break
        look(players, marks, courses, picks, pictures)
        told = np.zeros((many, 7, DOWN, ACROSS))
        told[going] = eye.look(pictures[going])
        mistakes = np.zeros((many, SEEN))
        move(gates[0], outs[0], players, marks, courses, picks, memories, told, mistakes)
        kept.append(mistakes[going])
    counts, longs = courses[3], courses[4]
    return np.array([result(players[n], marks[n, : counts[picks[n], 2]], longs[picks[n]], limit) for n in range(many)]), np.concatenate(kept)


def show(name, marks):
    names = ("total", "time", "missed", "wrong", "wide", "way", "falls")
    print(name, *(f"{what} {value:.2f}" for what, value in zip(names, marks.mean(0))), f"finished {(marks[:, 5] == 1).mean():.2f}", flush=True)


if __name__ == "__main__":
    eye, genome = load_model(sys.argv[1]), np.load(sys.argv[2])["genome"]
    courses = pool(800_000, 24)
    marks, mistakes = together(eye, genome, courses, np.arange(24), courses[5][:, 0].copy())
    show("random", marks)
    print("mistakes", np.abs(mistakes).mean(0).round(2))
