"""Tests of the rules of Dogfight. record() also writes the rounds that the website must replay exactly."""

import json
import unittest

import numpy as np
from brain import ROOT

from games.dogfight import CRUISE, FY, HEALTH, INPUTS, VX, VY, VZ, Y, land_of, observe, pilot, start_of, step


def fight(seed, steps=1500, wild=False):
    """A round between two scripted pilots; with `wild`, the second one flies at random. Returns what record() keeps."""
    rng = np.random.default_rng(seed)
    heights, planes = land_of(seed), start_of(seed)
    controls, seen, fired, hit = np.zeros((2, 5)), np.zeros((2, INPUTS)), np.zeros(2, np.bool_), np.zeros(2, np.bool_)
    flown, looks, why, winner = [], [], 0, -1
    for clock in range(steps):
        for n in range(2):
            observe(heights, planes[n], planes[1 - n], seen[n])
            pilot(heights, planes[n], planes[1 - n], controls[n])
        if wild and clock % 20 == 0:
            held = np.round(rng.uniform(-1, 1, 5), 2)
        if wild:
            controls[1] = held
        if clock % 50 == 0:
            looks.append(seen.tolist())
        flown.append(controls.tolist())
        winner, why = step(heights, planes, controls, clock, fired, hit)
        if why:
            break
    return {"seed": seed, "controls": flown, "seen": looks, "end": planes.tolist(), "winner": int(winner), "why": int(why)}


def record():
    rounds = [fight(seed, wild=seed % 2 == 0) for seed in range(1, 4)]
    path = ROOT.parent / "site" / "tests" / "dogfight-games.json"
    path.write_text(json.dumps(rounds, separators=(",", ":")), encoding="utf-8")


class Dogfight(unittest.TestCase):
    def test_hands_off_a_plane_flies_level(self):
        heights, planes = land_of(1), start_of(1)
        high = planes[0][Y]
        for clock in range(800):
            step(heights, planes, np.zeros((2, 5)) - [0, 0, 0, 0, 1], clock, np.zeros(2, np.bool_), np.zeros(2, np.bool_))
        self.assertLess(abs(planes[0][Y] - high), 5)
        self.assertLess(abs(np.linalg.norm(planes[0][VX : VZ + 1]) - CRUISE), 2)
        self.assertLess(abs(planes[0][FY]), 0.01)

    def test_scripted_pilots_touch_each_other_in_many_rounds(self):
        touched = [min(plane[HEALTH] for plane in fight(seed, 4000)["end"]) < 16 for seed in range(1, 13)]
        self.assertGreaterEqual(sum(touched), 5)

    def test_nobody_starts_inside_a_mountain(self):
        for seed in range(1, 200):
            self.assertLess(land_of(seed).max(), 1650)
            self.assertEqual(start_of(seed)[0][HEALTH], 16)


if __name__ == "__main__":
    record()
    unittest.main()
