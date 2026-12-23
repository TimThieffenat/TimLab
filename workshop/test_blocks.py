"""The sliding blocks with hands: what is held never enters a wall or a body.

    python test_blocks.py           # checks
    python test_blocks.py record    # also writes the games of site/tests/hands.test.js
"""

import json
import sys
from pathlib import Path

import numpy as np

from games.blocks import DECISIONS_PER_SECOND, HALF, TALL, advance, look

FIXED = 7
BOXES = np.array([
    [-4, -1, -4, 4, 0, 4], [-5, 0, -4, -4, 5, 4], [4, 0, -4, 5, 5, 4], [-4, 0, -5, 4, 5, -4], [-4, 0, 4, 4, 5, 5],
    [1, 0, -4, 4, 0.8, -1], [-4, 0, 2, -1, 1.6, 4],
    [-0.4, 0, -0.4, 0.4, 0.8, 0.4], [1.6, 0.8, -2.4, 2.4, 1.6, -1.6],
])  # fmt: skip


def inside(a, b):
    return all(a[k + 3] > b[k] + 1e-5 and a[k] < b[k + 3] - 1e-5 for k in range(3))


def game(seed, seconds):
    rng = np.random.default_rng(seed)
    boxes, falling = BOXES.copy(), np.zeros(2)
    sliders = np.array([[-1.5, 0, -1.5, 0, 0, 0, 1, -1, 0, 0, 0.0]])
    s, action, seen, goal = sliders[0], np.zeros((1, 7)), np.zeros(45), np.array([2, 0.8, -2, 0, 0.0])
    start, actions, views, held = sliders.tolist(), [], [], 0
    for t in range(seconds * DECISIONS_PER_SECOND):
        if t % 5 == 0:
            action[0] = np.round(rng.uniform(-1, 1, 7), 2)
            action[0, 3] = 1 if rng.random() < 0.93 else -1
            if s[7] < 0 and rng.random() < 0.7:  # toward a loose block
                b = boxes[FIXED + rng.integers(2)]
                way = np.array([(b[0] + b[3]) / 2 - s[0], (b[2] + b[5]) / 2 - s[2]])
                action[0, :2] = np.round(way / max(1, np.abs(way).max()), 2)
        actions.append(action[0].tolist())
        advance(sliders, boxes, FIXED, falling, action)
        held += s[7] >= 0
        body = [s[0] - HALF, s[1], s[2] - HALF, s[0] + HALF, s[1] + TALL, s[2] + HALF]
        # A loose block that falls can still cross a body that slides under it.
        for b, box in enumerate(boxes):
            assert b >= FIXED or not inside(body, box), (seed, t, "body in", b)
            assert s[7] < 0 or b == s[7] or not inside(boxes[int(s[7])], box), (seed, t, "held in", b)
        assert s[7] < 0 or not inside(boxes[int(s[7])], body), (seed, t, "held in its body")
        if t % 8 == 7:
            look(s, boxes, FIXED, falling, goal, goal[[0, 2]], seen)
            views.append(seen.tolist())
    return {"slider": start[0], "actions": actions, "seen": views, "end": s.tolist(), "boxes": boxes.tolist()}, held


if __name__ == "__main__":
    results = [game(seed, 30) for seed in range(150)]
    print("decisions with a block in the hands:", sum(held for _, held in results), "of", 150 * 600)
    if "record" in sys.argv:
        path = Path(__file__).resolve().parent.parent / "site" / "tests" / "hands-games.json"
        path.write_text(json.dumps({"boxes": BOXES.tolist(), "fixed": FIXED, "games": [game(seed, 15)[0] for seed in range(6)]}), encoding="utf-8")
    print("ok")
