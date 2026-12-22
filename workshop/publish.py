"""Sends an AI's checkpoints to the website, with recorded games for its tests.

    python publish.py snake

The website replays the recorded games with its JavaScript version of the game (npm test):
if the rules of the two versions differ, the test fails.
"""

import json
import random
import shutil
import sys

from brain import ROOT, best_action, checkpoints, load_checkpoint, load_game

SITE = ROOT.parent / "site"


def record_game(Game, model, seed):
    rng = random.Random(seed)
    draws = []

    def draw():
        draws.append(rng.random())
        return draws[-1]

    game = Game(draw)
    turns = []
    while not game.done:
        action = best_action(model, game.observe()) if rng.random() > 0.02 else rng.randrange(game.actions)
        reward = game.step(action)
        turns.append([action, reward, game.observe()])
    return {"draws": draws, "turns": turns, "score": game.score}


def main(name):
    Game = load_game(name).Game
    files = checkpoints(name)
    best = load_checkpoint(files[-1])
    games = [record_game(Game, best, seed) for seed in range(20)]

    data = SITE / "src" / "data" / name
    data.mkdir(parents=True, exist_ok=True)
    for old in data.glob("*.json"):
        old.unlink()
    for path in files:
        shutil.copy(path, data)
    (SITE / "tests" / f"{name}-games.json").write_text(json.dumps(games), encoding="utf-8")
    print(f"{len(files)} checkpoints copied to {data}. Check with npm test in the site folder.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python publish.py <game>")
    main(sys.argv[1])
